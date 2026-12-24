---
name: recruit-sourcing
description: >
  按岗位做主动寻源：开始时先生成寻源计划草案，让用户选择/修改本批岗位（最多 5 个）、每岗关键词（1–3 个）和本轮平台（默认全选），确认后才执行；
  BOSS 推荐页一次性滚完整个推荐列表（以平台末页为准，不设 300 人上限），搜索页按顺序翻页（不设固定最少页数或每词人数上限），目标未满时对去重新卡按顺序做卡片层评估；
  用 data/seen.csv 去重（写入 seen 的每张卡必须是终态：card_skip+原因码 / card_qualified / detail_done；pass_to_detail 不得写入 seen），先做卡片层评估：卡片证据充分可直接 card_qualified，信息不足再开详情；按岗位×平台达到目标即停止后续处理，未处理不写 seen；合格后按平台自动动作（BOSS 推荐页打招呼、BOSS 搜索页收藏、猎聘/智联/前程搜索页打招呼→下载简历→推北森），
  最后写台账、追加冷日志并回填搜索词卡。
  当用户说"寻源下一批"、"寻源 XX 岗"、"帮我找找 X 岗的人"时使用；按目标公司定向挖人走 market-talent-mapping。
---

# recruit-sourcing —— 分批主动寻源

## 使用前

1. 先读 `CONTEXT.md` 的岗位表、初筛硬规则和写操作授权。
2. 只处理 `在招` 且已经有完整对内档案的岗位。
3. 每次寻源开始前必须先生成计划草案，把岗位、提取出的关键词和本轮平台交给用户确认/编辑；**用户确认前不得搜索、不得写日志**。用户点名岗位时也走同一确认流程，并在摘要里说明这是点名跑法。

## 1. 生成草案并等待用户确认（必须执行）

```bash
node tools/sourcing-plan.mjs draft --workspace "<workspace>"
```

脚本返回可选平台 `platforms`（默认 `["boss","liepin","zhaopin","51job"]`）和 `platformOptions`（平台 id/中文名），以及所有可选在招岗位：`roleId`、`name`、`priority`、`suggested`（默认建议本批前 5 个）、`defaultKeywords`（按热卡和冷日志提取的 3 个词）、`keywords`（热卡全部有效词）、`workCity`、`filters`（从岗位档案「硬约束」解析出的城市/学历/经验/年龄/性别/活跃度默认值；薪资只作参考，不进入 filters）、`greetTarget`（每岗每平台目标成功打招呼数，默认各 10）、`bossFavoriteTarget`（每岗 BOSS 搜索页目标成功收藏数，默认 10）、`warnings`（如今日已寻、低优先级 7 天内已寻）。Agent 在对话中展示草案并**暂停等待用户确认**，示例：

```text
寻源计划草案（YYYY-MM-DD）
可选平台（默认全选）：BOSS、猎聘、智联、前程
建议岗位（默认选中，最多 5 个）：
1. ROLE-01 后端工程师 — 默认关键词：Java后端、高并发、Go
   默认筛选：城市=深圳；学历=本科及以上；经验=3-5年；年龄=未设；性别=未设；活跃度=未设（薪资仅记录参考）
   目标：BOSS/猎聘/智联/前程 各 10 个成功打招呼；BOSS 搜索页 10 个成功收藏（可改）
2. ROLE-02 前端工程师 — 默认关键词：React、TypeScript、Node.js

其他可选岗位：
- ROLE-03 测试工程师 — 关键词：...（今日已寻过，重新跑会重复）

请回复：保留/增删哪些岗位（最多 5 个）、每岗要用的关键词（1–3 个）、本轮要跑哪些平台（不指定则默认全选）；如需本次临时调整筛选，请写「岗位：城市=广州；活跃度=近30日活跃」。一套筛选配置会应用到所有选中平台，各平台只使用自己支持的参数。
```

确认规则：

- 默认选中 `suggested=true` 的岗位；用户可增删任何 `roles` 中的岗位，但最多 **5 个**。
- **本轮平台选择**：`platforms` 在计划顶层，默认 `["boss","liepin","zhaopin","51job"]`；用户可只选部分平台（如只跑 BOSS、智联）。平台选择不进入 `filters`，仍是一套 `filters` 对所有选中平台生效。未选平台不调用、不写日志；选中平台按固定顺序 BOSS → 猎聘 → 智联 → 51job 串行执行。
- 每岗默认使用 `defaultKeywords`；用户可改写、增删，最终每岗 **1–3 个关键词**。允许用户输入热卡以外的自定义词，但只对本次计划生效，不自动修改岗位搜索词卡。
- **本次筛选覆盖**：用户可以对某岗本次搜索覆盖 `filters` 里的 `city`、`degree`、`experience`、`age`、`gender`、`active`（薪资不在 filters 中，不得作为硬筛），例如池子浅了改 `city=广州`，或切换 `active`（如岗位平台实际提供的「近30日活跃」文案）。实际搜索中最常调整的是 `city` 和 `active`；其他字段默认取自岗位档案。覆盖只对本次计划生效，**不改岗位档案默认值**；未写的字段用岗位档案默认值。`city` 不允许为空，明确全国不限写 `不限`。
- **本轮目标**：每岗 `greetTarget` 是每岗每平台的目标成功打招呼数（默认各 10），`bossFavoriteTarget` 是每岗 BOSS 搜索页目标成功收藏数（默认 10）。目标可在确认计划时逐平台修改；只对选中平台生效；两个目标按「岗位 × 平台」独立计数；`greetTarget` 只统计平台确认成功的打招呼（BOSS 推荐页计入 `greetTarget.boss`；猎聘/智联/前程搜索页分别计入对应平台），`bossFavoriteTarget` 只统计 BOSS 搜索页确认成功的收藏（不计入 `greetTarget.boss`）；达到目标后立即停止该岗位该平台后续的卡片评估、详情打开和平台动作，未处理的不写 `seen`；未达标如实报告缺口，不降低标准凑数；目标是本轮执行目标，不是平台限额。
- **一套统一筛选，不做平台级配置**：`filters` 对整个计划的所有选中平台生效；不同平台只按自身能力使用其中支持的字段（见第 3 节），不按平台分别配置。确实需要不同城市分别跑时，拆成两次计划。
- 带 `warnings` 的岗位（今日已寻过、低优先级 7 天内已寻过）要明确标出；用户坚持选择时可以加入计划，但必须提醒。
- 用户回复“按草案开始”= 使用 `suggested` 岗位 + 各自的 `defaultKeywords` + 默认 `filters`；用户取消则结束，不调用 confirm、不搜索、不写日志。

确认后，把最终选择通过 stdin JSON 提交给脚本：

```bash
node tools/sourcing-plan.mjs confirm --workspace "<workspace>" <<'JSON'
{"date":"YYYY-MM-DD","platforms":["boss","zhaopin"],"roles":[{"roleId":"ROLE-01","keywords":["Java后端","Go"],"filters":{"city":"深圳","active":"近30日活跃"},"greetTarget":{"boss":10,"zhaopin":10},"bossFavoriteTarget":10},{"roleId":"ROLE-02"}]}
JSON
```

- `platforms` 省略时默认全平台；必须是数组且至少 1 个，支持 `boss/liepin/zhaopin/51job` 及中文名 `BOSS/猎聘/智联/前程`（`前程无忧` 也可）；脚本会去重并按固定顺序归一化，不支持的平台名会报错。
- `keywords` 省略时使用该岗 `defaultKeywords`；顺序即执行顺序。
- `greetTarget` 省略时每岗每平台默认 10；`bossFavoriteTarget` 省略时每岗默认 10；必须是正整数；只对选中平台生效，按「岗位 × 平台」独立计数。
- `filters` 省略时使用岗位档案默认值；只覆盖写了且非空的键，写 `""` 或 `null` 表示本次不设该筛选（`city` 不能清空）；不允许未知键（包括 `platforms`）。一套 `filters` 应用到所有选中平台，各平台只传自己支持的参数。
- 脚本校验岗位状态、档案、关键词数量、工作城市、筛选字段和平台选择等，并保存 `runtime/plans/sourcing-*.json`，返回本批最终 `platforms` 和 `roles`（含 `roleId`、`keywords`、`workCity`、`filters`、`filtersEdited`、`warnings` 等）。
- **之后本批严格按计划返回的 `platforms`、`roles` 顺序、`roles[].keywords`、`roles[].filters`、`roles[].greetTarget` 和 `roles[].bossFavoriteTarget` 执行**；仅执行 `platforms` 中选中的平台，`workCity` 取 `filters.city`，所有选中平台实际城市都取 `filters.city`。不要再调用 `sourcing-queue.mjs` 自动挑岗位，也不要用 `role-context.mjs` 的 `roundKeywords` 覆盖计划关键词或筛选。
- 执行某岗的详情/硬约束时可继续用 `role-context.mjs --workspace "<workspace>" --role "<role_id>"` 读取档案，但关键词和本次筛选以计划为准。

## 2. 每岗规则（所有岗位一致）

- **本批每岗关键词 = 确认计划里的 `roles[].keywords`**：默认由脚本从岗位搜索词卡按冷日志提取 3 个——优先从未在日志出现过的词，其次最久没用过的词，同时间按词卡顺序；热卡不足 3 个按实际数量。用户确认时可改为 1–3 个。**Agent 不自作主张加词、换词、扩词；人工改词只对本次计划生效，不自动改热卡。**
- **工作城市强制进入平台筛选**：每岗 `workCity` 取自确认计划的 `roles[].filters.city`（默认来自 `roles/<slug>.md` 的「硬约束」行 `- 工作城市：深圳` 或 `- 必须坐班深圳`），确认计划时必填；明确全国不限才写 `不限`。除 `workCity` 为 `不限/全国` 外：BOSS 搜索、猎聘搜索、智联搜索、51job 搜索都必须显式传 `--city "<workCity>"`，**每次调用/每一页都传，不得省略**；特别是 51job 不传 `--city` 会搜全国，视为错误。平台/入口没有城市参数时（如 BOSS 推荐页），必须在卡片/详情层按 `workCity` 硬筛，不能把外地卡片判合格；无法确认城市的卡片进详情；详情仍无法确认城市按证据不足判 `初筛不合适`。
- **本次筛选以计划 `roles[].filters` 为准**：岗位档案只提供默认值；计划确认时可临时覆盖 `city / degree / experience / age / gender / active`（薪资不进入 filters）（日常主要调整 `city` 和 `active`）；一套 `filters` 对所有选中平台生效，各平台按自身能力只使用支持的字段（见第 3 节）；覆盖只对本次计划生效，不改岗位档案；执行时不得用档案默认值覆盖计划里的本次覆盖值。
- **BOSS 推荐页（计划选中 `boss` 时每岗必做）**：用 `boss recommend "<BOSS岗位名>" --all [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d` 配置推荐页平台筛选器并一次性滚到平台末页，读取整份推荐列表；**不能只传 `--hide-viewed-14d` 而漏掉学历、经验、年龄、性别、活跃度**。CLI 会打开推荐页「筛选」面板，清除旧筛选后设置并点击「确定」；`--hide-viewed-14d` 设置平台「近期没有看过=近14天没有」并保留客户端未看过过滤。`boss-cli` 的 `recommend --all` 不再设 300 人上限，按平台实际可加载人数滚到末页；若因超时或平台异常未到末页，日志及摘要写明实际读取人数和原因。滚完后把全部卡片整理为 `cards` 交给 `filter.mjs` 去重；对去重后的新卡按顺序处理，目标未满时按硬约束（含工作城市；薪资仅参考，不淘汰）做卡片层评估（分批处理）：明确不符合写 `card_skip`；证据充分且符合卡片快速判定条件写 `card_qualified` 并直接执行 BOSS 推荐页打招呼；其余进详情。每处理完一个候选人检查当前岗位的 `greetTarget.boss`（平台确认成功才计数）；达到目标后按第 1 节「本轮目标」停止后续处理，剩余未处理卡片不写 `seen`。
- **搜索页（每词每平台）**：每个关键词在每个选中平台从第 1 页开始顺序翻页（BOSS / 猎聘用 `--page`，智联用 `search` 后 `next`，51job 用 `job51 search --page`），**不设固定最少页数**（达到该岗该平台目标、平台无更多结果或本轮新卡处理完即停，并在日志备注实际页数/人数）。每页结果交给 `filter.mjs` 去重并按 `seen_key` 合并到「该关键词 × 该平台」的本轮新候选人子池。按岗位 × 平台分别处理：按固定平台顺序 BOSS→猎聘→智联→51job（只取计划 `platforms` 中选中的平台）、同平台按计划 `roles[].keywords` 顺序、同一子池内按页码顺序依次处理（每批约 100 张）；目标未满时按卡片快速判定逐张处理，**不设每词人数上限、不按前 30 截断**；达到该岗该平台目标（BOSS 搜索页为 `bossFavoriteTarget`，其他搜索页为对应 `greetTarget`）或平台无更多结果即停；目标停止按第 1 节「本轮目标」执行。
- **搜索必须过滤已看/已沟通**：BOSS 搜索固定带 `--hide-viewed-14d`（平台「过滤近14天查看」）；猎聘搜索固定带 `--hide-viewed --hide-communicated team`（隐藏已查看 + 隐藏我和同事已沟通）；智联搜索固定带 `--hide-communicated`（勾选页面「未聊过」，过滤已聊；智联没有已看参数）；前程 CLI 没有对应筛选能力（官方 51job-cli 无已看/已聊参数），不编造参数，依赖 `seen.csv` 去重并在日志备注。
- **平台顺序**：只执行计划 `platforms` 中选中的平台，按固定顺序 BOSS（先推荐页，再搜索页）→ 猎聘 → 智联 → 51job 串行执行；未选平台不调用，选中平台缺少 CLI 时跳过并注明。
- **搜索间隔 3–4 秒**，避免空结果；翻页调用之间同样间隔。
- **硬门槛只交给平台筛选器**（城市、学历、经验、年龄线、性别；岗位档案明确写死才传；薪资不参与平台筛选），按下文「3. 平台筛选器固定配置」执行；**过滤已看/已沟通是固定必带项**；本表已固化参数，不得临场省略或改写法。每次带关键词搜索、每次翻页都显式带齐筛选参数。
- **卡片快筛与详情统一判断**（按岗位 × 平台分别计数）：目标未满时，卡片层每张新卡都必须按岗位硬约束、`硬性技能` 和 `命脉技能` 做判断，只能给三类去向：`card_skip` + 原因码（`city`/`degree`/`exp`/`age`/`gender`/`active`/`excluded_signal`）、`card_qualified`、或进入详情（未实际打开详情前不得写 `seen`）。卡片明确不符合或命中排除信号 → `card_skip`；卡片证据充分且满足下方“卡片快速判定” → `card_qualified` 并直接执行平台动作；其余信息不足/需要核实 → 打开详情，判完写 `detail_done`；详情/简历打不开、不公开、技术故障 → 记 `待人工核实`，不判初筛结论、不写 `seen`、不打招呼。每处理完一个候选人按第 1 节「本轮目标」检查并停止；目标未满继续下一位，未处理卡片不写 `seen`，在报告中计“本轮未处理”。
  - **不再出现 `pending` / `待确认` 初筛结论**：卡片层证据不足或无法核实 → 进入详情；详情后按 `CONTEXT.md` 第二节判定（仍无法核实或证据不足 → `初筛不合适` 并备注缺哪项证据）。
  - **卡片快速判定（card_qualified）统一规则**：所有岗位使用同一流程，岗位差异只来自岗位 md。必须同时满足：① 岗位硬约束中卡片可见的城市/年龄/经验/学历层次/硬性技能等均满足；② 岗位要求统招全日制本科时，卡片必须同时显示本科段且满足：本科 4 年制、按年龄推算毕业年龄 21–25 岁、工作与在读时间不重叠、无 `专升本/非全日制/自考/成考/网络教育/开放大学` 字样；硕士还必须能看到本科段且本科段按此规则通过，只有硕士段的无本科信息一律进详情；学历不限的岗位跳过学历性质检查；③ 卡片明确体现岗位 `硬性技能` 或 `命脉技能` 的证据（`hardSkills` 为空/不限时不启用卡片快筛）；④ 不命中 `排除信号`。不确定或证据不足一律进详情，不得凭岗位名猜合格。
- **对外动作（授权见 `CONTEXT.md` 第六节；初筛合格后自动执行，无需逐条确认；以下只写执行命令与成功判定）**：
  - BOSS 推荐页：筛合格后只自动打招呼、不收藏 —— `boss greet <姓名> --job "<BOSS岗位名>"`（在当前已加载的推荐列表快照内定位，快照过期按流程重新加载）；以会话出现沟通记录为成功。
  - BOSS 搜索页：只自动 `boss favorite` 收藏，不打招呼。搜索页读详情统一用 `boss preview <姓名或 --index> --keep-open`（预览后详情弹层保持打开并记录详情标记）；初筛合格后直接 `boss favorite <姓名或 --index>`（复用已打开的详情弹层完成收藏并关层，不再依赖搜索快照，避免查看后被 `--hide-viewed-14d` 过滤导致找不到人）；初筛不合格/放弃则 `boss preview --close` 关层（下一条 search / preview / favorite 也会先关净弹层）。未带 `--keep-open` 的预览仍按原快照流程。
  - 猎聘 / 智联 / 前程 搜索页：合格即自动 ① 打招呼 → ② 下载简历 → ③ 推北森；**寻源不索要简历**（索要简历只在收件段、对方未投递时使用，见 `skills/recruit-inbox/SKILL.md`），不要调用 `liepin request-resume` 等索要动作。
    - 猎聘：`liepin greet "<resume_id>" --ejobId "<jobId>" --json`（jobId 用 `liepin joblist --json` 按岗位名匹配，找不到/歧义就停并列出可选职位）→ `liepin resume-download "<resume_id>" --out "<简历路径>.pdf" --source search --json` → 推北森。CLI 已在搜索页时不再跳转（greet/joblist 都留在 `/search`），resume-download 用临时标签页导出，不打断搜索页。
    - 智联：先读详情 `zhaopin detail --index <N> --confirm`（N 为同一次 search/scan 结果里的序号）；初筛合格后在同一次详情里完成：`zhaopin detail --index <N> --name "<姓名片段>" --confirm --greet --save-resume --out "<简历路径>.pdf"`（`--name` 必须能匹配详情返回的姓名，不匹配直接停止；详情里点「打招呼」→「存至本地」，不跳聊天页、不调用 `zhaopin im open`/`zhaopin resume`）→ 推北森。
    - 前程：先用 `51job inspect --resume-id "<简历ID>" --json` 只读核对详情；初筛合格后用 `job51 detail-action --resume-id "<简历ID>" --job-id "<前程岗位ID>" --name "<姓名片段>" --confirm --greet --out "<简历路径>.pdf" --json`，在同一次搜索详情页内完成打招呼 + PDF 导出（`--job-id` 用 `51job search --position "<前程岗位名>" --json` 按岗位名定位；`--name` 必须匹配详情姓名，不匹配直接停止；以 `greet.verified:true` / 按钮离开「立即Hi聊」变为「继续聊」为成功；不调用官方 `51job greet`、不调用 `openChat`、不切聊天页）→ 推北森。打招呼未确认/触发风控熔断时记 `待人工核实`，不下载、不推北森、不重复打招呼；如 `partial:true`（打招呼已确认但导出失败）不得重复打招呼，只重跑导出；寻源不再调用 `job51 resume`/`attach-chat`/`attach-detail`。
  - **推北森**：用工作区配置 `--config "<workspace>/config/beisen.json"`；`--job` 传岗位档案「北森岗位名」里的编码（如 `10306`）；`--channel` 按来源平台：BOSS→`BOSS直聘`、猎聘→`猎聘网`、智联→`智联招聘`、前程→`前程无忧`。先 `dedup --name "<姓名>" --job "<编码>" --platform-id "<平台>:<ID>" --json` 查重；再 `push --name "<姓名>" --file "<简历文件>" --job "<编码>" --channel "<渠道>" --platform-id "<平台>:<ID>" --confirm --no-poll --json`。岗位档案没有北森编码、找不到职位/渠道或缺凭据 → 记 `待人工核实`，不猜。
  - 成功判定：猎聘 `liepin greet` 返回 `success:true` 且 `opened_new_chat:true`（默认预设招呼正文的 `confirmed:false` 无法核验，按接口成功记已发起沟通，备注人工核对、不自动重发；`confirmed:true` 仅用于自定义 `--message` 的正文核验）、智联 `zhaopin detail --greet` 返回 `greet.verified:true`、前程 `job51 detail-action --greet --confirm` 返回 `greet.verified:true`（详情页按钮离开「立即Hi聊」变为「继续聊」）、BOSS 以会话出现沟通记录为准；失败/未确认按第 5 节和 `CONTEXT.md` 第六节处理。
- **连续无新**：同一关键词连续 2 轮过滤后零新候选，在冷日志写明，下次更新热卡时移到「已证无效词」。

## 3. 平台筛选器与读取参考

平台筛选器固定配置、参数映射和降级规则见 `references/platform-filters.md`；各平台固定命令和读取细节按计划选中平台只读对应文件：

- BOSS：`references/boss.md`
- 猎聘：`references/liepin.md`
- 智联：`references/zhaopin.md`
- 51job：`references/51job.md`

只读 `platforms` 中选中平台对应的 reference，不要一次加载全部平台文件。统一筛选配置、`workCity` 和岗位名取值仍按 `references/platform-filters.md`；每页/每批结果交给 `filter.mjs` 去重。

## 4. 平台读取、去重、筛选

按第 3 节读取对应平台 reference 执行读取。每页候选人卡片整理成 `cards` 数组（每项保留 `platform`、`platformCandidateId` 或 `resume_id`/`id`、`name`、`job`、`company` 等原始字段），通过 stdin 交给去重脚本：

```bash
node tools/filter.mjs --workspace "<workspace>" --days 90 < cards.json
```

脚本按 `platform + 稳定ID` 与 `data/seen.csv` 去重，只把未看过的 `cards` 给 Agent。翻页过程中按 `seen_key` 合并每页新卡片到该岗位本轮搜索候选人池；按岗位 × 平台分别处理：每个岗位在每个平台，目标未满时按顺序翻页（不设固定最少页数）并逐批做卡片评估，达到该岗该平台目标或平台无更多结果即停；目标停止与未处理规则见第 1 节「本轮目标」，不按前 30 截断（每批约 100 张）。

对进入评估的新卡片（目标未满时处理）：

1. 按第 2 节「卡片快筛与详情统一判断」判断：明确不符合写 `card_skip` 和原因码；满足卡片快速判定写 `card_qualified` 并直接执行平台动作；其余进详情。
2. 详情按 `CONTEXT.md` 第二节判定；打开详情后核对工作经历、公司、学历性质、时间、排除信号、命脉证据。
3. 详情打不开/不公开/技术故障 → 记 `待人工核实`，不判初筛、不写 `seen`。

## 5. 合格动作

按第 2 节「对外动作」自动执行；不再把合格候选人交给用户逐条确认：

1. 先记 `初筛通过`，`qualified_at` 写当天日期。
2. 执行后按结果更新台账：打招呼成功 → `已打招呼`；BOSS 搜索页收藏成功 → `已收藏`；下载简历成功 → 记 `--resume "<简历路径>"`；推北森成功 → 补 `--beisen-sync-id "<syncId>" --beisen-pushed-at "<YYYY-MM-DD>"`，备注写「已推北森」。
3. 任何一步失败/未确认：按 `CONTEXT.md` 第六节处理，保持原状态，备注追加 `待人工核实：YYYY-MM-DD|动作|原因`。

## 6. 写台账、seen、冷日志

1. **写台账**：有结论的候选人都先查重再写（卡片直接跳过的可不入台账）：

```bash
node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id>"
node tools/ledger.mjs upsert --workspace "<workspace>" --role "<role_id>" --name "<姓名>" --status "<标准状态>" --bg "<现职/背景>" --round "<YYYYMMDD>寻源" --source-detail "keyword=<关键词>" --platform-candidate-id "<平台>:<ID>" --qualified-at "<YYYY-MM-DD>" --note "<判断/原因>"
```

   - 来自搜索页的 `source_detail` 写 `keyword=<关键词>`；来自 BOSS 推荐页的写 `recommend`。

2. **登记 seen**：把有终态结论的卡片（`card_skip`、`card_qualified`、`detail_done`）记录去重，防止下轮重看：

```bash
node tools/record.mjs --workspace "<workspace>" --role "<role_id>" --source-detail "keyword=<关键词>" < evaluated-cards.json
```

   - 写入的每张卡必须是终态：`card_skip`（必须带 `reason`，只能是 `city`/`degree`/`exp`/`age`/`gender`/`active`/`excluded_signal`，仅限“明确不符合”）、`card_qualified`（按卡片快速判定通过，不需要 reason）或 `detail_done`（实际打开详情并判完，不需要 reason）。`pass_to_detail` 不得写入 `seen`；缺任何一条，脚本整批拒绝、一条不写；不得把没看过卡片或未实际打开详情（对 `detail_done`）的候选人写进 `seen`。
   - **本轮未处理的卡不写 `seen`**，在报告计“本轮未处理”；不再要求全部新卡写入 `seen` 对平。
   - BOSS 推荐页的卡片 `source_detail` 用 `recommend`。

3. **追加冷日志**：向 `roles/<slug>-sourcing-log.md` 追加本轮每个平台的记录，表格列保持：

```text
| 日期 | 轮次 | 平台 | 本轮关键词 | 新卡片 | 详情 | 合格 | 写链结果 | 备注 |
```

   - 日期写 `YYYY-MM-DD`（计划和队列靠这一列判断今天是否寻过）
   - 轮次：按该岗位日志已有轮次递增（R1、R2…）
   - 备注写：实际搜索页数、读取新卡数、过卡数（按原因码汇总）、开详情数、BOSS 推荐页实际读取人数（不设 300 上限）、跳过原因摘要、待人工项、以及「无新关键词：xxx（连续2轮零新）」等

4. **回填搜索词卡**：只有当有效词、无效词、积极信号、拒绝模式发生实质变化时，才原地更新 `roles/<slug>.md` 的 `## 当前搜索词卡片`（保持 15 行以内），并把 `最近更新` 写为今天。不要每轮都改。

5. **输出摘要**并写入 `runtime/reports/sourcing-<YYYY-MM-DD>.md`：开头写本次 `runtime/plans/sourcing-*.json` 计划路径；每个岗位的平台、关键词、实际页数、推荐页读取人数、读取新卡数、过卡数（含原因码汇总）、卡片快速判定数（`card_qualified`）、详情数、合格数、收藏/打招呼/下载简历/推北森结果、跳过原因、待人工核实项，以及各岗位各平台目标/实际/缺口。每个岗位必须写一行对账：`读取 N = 卡片淘汰 a + 卡片快速判定 q + 已开详情 b（= 不合格 c + 合格 e）+ 详情不可用 h + 本轮未处理 u`；`最终合格 = q + e = 已打招呼 f + 已收藏 k + 待人工核实 g`；`card_qualified` 数按平台计入对应实际动作，未处理 u 不写 seen；两边对不上不得交摘要。

## 边界

- 用户确认计划前不搜索、不写日志；不临时扩词、不动态补量、不新增岗位级配置文件。
- 没做过卡片层结论的卡不得写进 `seen`；没实际打开详情不得写 `detail_done`；不得为了少做卡片评估自行截断人数（每词 30 人上限已取消）；按第 1 节「本轮目标」达到目标停止不算截断，剩余卡片计本轮未处理、不写 `seen`。
- 关键词、目标公司、正负信号只维护在 `roles/<slug>.md`；寻源执行细节以本文件为准，初筛口径以 `CONTEXT.md` 第二节为准。
- 不自动在平台点「不合适」；除第 2 节授权的自动动作外，不自动发普通聊天消息。
