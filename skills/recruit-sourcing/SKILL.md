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
    - 猎聘：`liepin greet "<resume_id>" --ejobId "<jobId>" --json`（jobId 用 `liepin joblist --json` 按岗位名匹配，找不到/歧义就停并列出可选职位）→ `liepin resume-download "<resume_id>" --out "<简历路径>.pdf" --source search --json` → 推北森。
    - 智联：`zhaopin greet --index <N> --name "<姓名片段>" --confirm`（N 为同一次 search/scan 结果里的序号，先不带 `--confirm` 核对姓名）→ `zhaopin im open --name "<姓名>"` → `zhaopin resume --out "<简历路径>.pdf" --name "<姓名>"` → 推北森。
    - 前程：`51job greet --name "<姓名>" --job "<前程岗位名>"` → `job51 resume --out "<简历路径>.pdf"`（或 `job51 attach-chat --out "<简历路径>"` / `job51 attach-detail --out "<简历路径>"`）→ 推北森。
  - **推北森**：用工作区配置 `--config "<workspace>/config/beisen.json"`；`--job` 传岗位档案「北森岗位名」里的编码（如 `10306`）；`--channel` 按来源平台：BOSS→`BOSS直聘`、猎聘→`猎聘网`、智联→`智联招聘`、前程→`前程无忧`。先 `dedup --name "<姓名>" --job "<编码>" --platform-id "<平台>:<ID>" --json` 查重；再 `push --name "<姓名>" --file "<简历文件>" --job "<编码>" --channel "<渠道>" --platform-id "<平台>:<ID>" --confirm --no-poll --json`。岗位档案没有北森编码、找不到职位/渠道或缺凭据 → 记 `待人工核实`，不猜。
  - 成功判定：猎聘 `confirmed:true`、智联 `verified:true`、BOSS 以会话出现沟通记录为准；失败/未确认按第 5 节和 `CONTEXT.md` 第六节处理。
- **连续无新**：同一关键词连续 2 轮过滤后零新候选，在冷日志写明，下次更新热卡时移到「已证无效词」。

## 3. 平台筛选器固定配置

> 本节是寻源筛选器配置的唯一事实源。Agent 不得凭记忆、页面残留或“上次配过”决定传不传；每次调用、每个关键词、每一页（包括第 1 页）都按本节完整传参。具体筛选值以确认计划的 `roles[].filters` 为准（默认来自岗位档案，本次可覆盖）。禁止依赖环境变量 `BOSS_SEARCH_CITY` 或页面上次的城市。CLI 升级导致参数变化时，先停下更新本节，再继续执行。

### 3.1 固定必带项（无例外）

| 入口 | 固定命令模板 | 岗位 | 城市 | 已看/已沟通 | 不传 |
|---|---|---|---|---|---|
| BOSS 推荐页 | `boss recommend "<BOSS岗位名>" --all [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d` | 位置参数必带，用 `BOSS岗位名`（没有则用 CONTEXT 岗位名） | 无 `--city`；读回后按 `workCity` 卡片层硬筛 | `--hide-viewed-14d`（平台「近期没有看过=近14天没有」+客户端未看过） | 薪资仅参考，不传不筛；专业等软条件 |
| BOSS 搜索页 | `boss search "<关键词>" --job "<BOSS岗位名>" --city "<workCity>" [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d --page <N> --json` | `--job` 必带，禁止省略（省了会切不限职位） | `--city` 必带；仅 `workCity` 为 `不限/全国` 才省 | `--hide-viewed-14d`（平台过滤近14天查看） | 院校、专业、行业、公司等软条件 |
| 猎聘搜索页 | `liepin search "<关键词>" --city "<workCity>" [--job "<猎聘岗位名>"] [--degree "<filters.degree>"] [--experience "<filters.experience>"] [--active "<filters.active>"] [--age "<filters.age>"] --hide-viewed --hide-communicated team --page <N> --json` | `--job` 可选：有猎聘岗位名时传，运行时解析 `jobId`；不传则不限职位 | `--city` 必带（按现居住地过滤）；仅 `不限/全国` 才省 | `--hide-viewed --hide-communicated team` | 行业、公司等软条件；性别、期望城市等无筛选参数 |
| 智联搜索页 | `zhaopin search "<关键词>" --job "<智联岗位名>" --city "<workCity>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] --active "<filters.active 或 近3天>" --hide-communicated --json` | `--job` 工作流必带（岗位档案优先）；CLI 现在省略=不限职位，仅明确需要不限职位时省略 | `--city` 平台**期望工作地**筛选（非本地筛选），支持省/市/区、最多10项可逗号多选；仅 `不限/全国` 才省 | `--hide-communicated`（页面「未聊过」）；另有 `--hide-viewed` 等新参数可显式传 | 薪资仅参考，不传不筛；行业/职位/语言/院校/状态/性别等可按计划传平台参数；不存在的 flag |
| 智联翻页 | `zhaopin next --city "<workCity>" --hide-communicated --json` | 沿用上一页岗位和平台筛选，不重设 | 每页都传 `--city`；CLI 按传入城市重设平台期望工作地（不传则沿用当前平台条件） | `--hide-communicated` 只校验「未聊过」仍勾选；未勾选则停 | 不传已看/已聊假参数 |
| 51job 搜索页 | `job51 search "<关键词>" --city "<workCity>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --page <N> --json` | 固定用关键词搜索；`job51 search` 不支持 `--position`（需锁定职位直接用官方 `51job search --position`，无分页） | `--city` 是**期望工作地**，**必带**；仅 `不限/全国` 才省；支持逗号多城市，如 `广州,深圳` | 51job 无已看/已聊参数，靠 `seen.csv` | 不存在的 flag；无法精确映射字段本地筛 |

- **统一筛选配置**：执行任何平台都只看 `roles[].filters`，平台能力差异只体现在“哪些字段能传给该平台”（见 3.2/3.3），不按平台配置不同城市/活跃度。本轮跑哪些平台由计划顶层 `platforms` 决定；`platforms` 不是筛选字段，不能写进 `filters`。
- `<workCity>` 统一取 `roles[].filters.city`；缺城市时计划确认本身会报错，不得继续搜索。
- `<filters.active>` 统一取 `roles[].filters.active`；各平台 CLI 已兼容计划写法（如 `30天内活跃` → 猎聘 `04`、BOSS `近一个月活跃`/本月活跃、智联 `近1个月`、51job `近1个月`）：BOSS 搜索仅在非空时传 `--active "<filters.active>"`；猎聘搜索仅在非空时传 `--active "<filters.active>"`；智联搜索传 `--active "<filters.active 或 近3天>"`（为空用平台默认 `近3天`）；51job 仅在非空时传 `--active "<filters.active>"`。无法识别的 active 值由 CLI 报错并列出可选值，不猜近似。
- `<BOSS岗位名>` 优先取岗位档案硬约束里的 `- BOSS岗位名：<完整名称>`（如 `高级软件工程师(J10375)`），没有就取 CONTEXT 岗位名。CLI 报岗位歧义/找不到时停下，把可选岗位交给用户确认，把确认后的完整名称写回岗位档案，不能省略 `--job` 切「不限职位」。
- `<智联岗位名>` 优先取岗位档案硬约束里的 `- 智联岗位名：<完整名称>`，没有就取 CONTEXT 岗位名。智联 `--job` 报错或找不到时按同上处理，不能省略 `--job`。
- 上述固定参数每页重复传齐；智联首轮用 `search` 传齐所有参数（学历、经验、年龄、活跃度、过滤已聊），后续页用 `next` 沿用平台筛选并每页带 `--city` 和 `--hide-communicated`。

### 3.2 岗位硬门槛值固定映射

只传确认计划 `roles[].filters` 里当前平台支持且非空的项；`filters` 默认值来自岗位档案硬约束，用户本次覆盖的以覆盖值为准；没写或平台不支持就一律不传，不能执行中途临时加软条件。岗位档案模板推荐写 `- 工作城市：深圳`、`- BOSS岗位名：...`、`- 智联岗位名：...`、`- 51job岗位名：...`（可选）、`- 学历要求：...`、`- 经验要求：...`、`- 年龄要求：...`、`- 性别要求：...`、`- 薪资带宽：...`（仅参考，不进入 filters）；其余字段若写明，按下表翻译：

**筛选值由各平台 CLI 统一归一化**：Agent 直接把确认计划 `roles[].filters` 的原值传给平台 CLI（`--degree`/`--exp`/`--age`/`--active`/`--edu`/`--experience` 等），不要手工为平台改写计划值。智联会自动把 `3年及以上` 转 `--exp-custom "3-不限"`、`40岁及以下` 转 `--age-custom "不限,40"`、`30天内活跃` 转 `近1个月`；猎聘/51job 自动映射固定档位，无法精确表达的开放/自定义区间自动跳过并在 stderr/meta 提示本地硬筛，不猜近似；无法识别的值报错并列出平台可选值。**智联搜索必须按计划 `filters` 配置全部支持的硬条件**：学历（`--edu`）、经验（`--exp`）、年龄（`--age`）、活跃度（`--active`），并固定附加过滤已聊（`--hide-communicated`，页面「未聊过」）；`--job`、`--city` 仍为必带搜索条件。薪资仅作参考，不传平台、不本地硬筛；`--gender`/`--status`/`--job-type`/`--industry`/`--language` 等平台参数可按计划或需要追加。

**BOSS 推荐页同样必须按确认计划 `filters` 的硬条件配置平台筛选器**：传 `--degree "<filters.degree>"`、`--exp "<filters.experience>"`、`--age "<filters.age>"`、`--active "<filters.active>"`、`--gender "<filters.gender>"` 和固定 `--hide-viewed-14d`（只传非空项）。CLI 会打开推荐页「筛选」面板、清除旧筛选、设置后点击确定；支持映射：`本科及以上` → 本科+硕士+博士，`3年及以上` → 3-5年+5-10年+10年以上，`40岁及以下` → 年龄滑块 16-40，`近30日活跃` → 本月活跃，`性别要求：女` → 性别选「女」。薪资仅作参考，不传平台、不本地硬筛；不得只传 `--hide-viewed-14d` 漏配学历/经验/年龄/活跃度。

| 岗位档案写死项 | BOSS 搜索 | 猎聘搜索 | 智联搜索 | 51job 搜索 |
|---|---|---|---|---|
| `工作城市：深圳` | `--city 深圳` | `--city 深圳`（现居地；输出 `want_city` 另看） | `--city 深圳`（平台期望工作地；支持省/市/区、逗号多城市） | `--city 深圳`（期望工作地，必填；支持逗号多城市） |
| `学历要求：本科及以上` | `--degree 本科及以上` | `--degree 本科及以上`（CLI→本科） | `--edu 本科及以上` | `--edu 本科及以上` |
| `学历要求：硕士及以上` | `--degree 硕士及以上` | `--degree 硕士及以上`（CLI→硕士） | `--edu 硕士及以上` | `--edu 硕士及以上` |
| `学历要求：博士` | `--degree 博士` | `--degree 博士` | `--edu 博士` | `--edu 博士` |
| `学历要求：大专及以上` | `--degree 大专及以上`（CLI→`--degree-range 大专-博士`） | `--degree 大专及以上`（CLI→大专） | `--edu 大专及以上` | `--edu 大专及以上` |
| `经验要求：1-3年 / 3-5年 / 5-10年` | 原值 `--exp` | 原值 `--experience` | 原值 `--exp`（预设） | 原值 `--exp`（预设） |
| `经验要求：3年及以上` | 原值 `--exp`（CLI→`--exp-range "3-10+"`） | 原值 `--experience`（无精确档位，CLI 自动跳过并提示本地筛） | 原值 `--exp`（CLI→`--exp-custom "3-不限"`） | 原值 `--exp`（无精确档位，CLI 自动跳过并提示本地筛） |
| `经验要求：10年以上` | 原值 `--exp`（CLI→`--exp-range "10-10+"`） | 原值 `--experience`（→10年以上） | 原值 `--exp`（CLI→`--exp-custom "10-不限"`） | 原值 `--exp`（CLI→10年及以上） |
| `经验要求：3-8年` 这类自定义区间 | 原值 `--exp`（CLI→`--exp-range "3-8"`） | 原值 `--experience`（无精确档位，自动跳过并本地筛） | 原值 `--exp`（CLI→`--exp-custom "3-8"`） | 原值 `--exp`（无精确档位，自动跳过并本地筛） |
| `年龄要求：20-35` | 原值 `--age`（CLI→`--age-range "20-35"`） | 原值 `--age`（CLI→`20,35`） | 原值 `--age`（CLI→`--age-custom "20,35"`） | 原值 `--age`（无精确档位，自动跳过并本地筛） |
| `年龄要求：40岁及以下` | 原值 `--age`（CLI→`--age-range "16-40"`） | 原值 `--age`（CLI→`16,40`） | 原值 `--age`（CLI→`--age-custom "不限,40"`） | 原值 `--age`（无精确档位，自动跳过并本地筛） |
| `性别要求：女` | 原值 `--gender`（不限/男/女） | 无筛选参数，本地筛 | 无筛选参数，本地筛 | 原值 `--gender`（不限/男/女） |
| `薪资带宽：...` | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 |
| `filters.active`（仅本次计划覆盖） | 原值 `--active`（`30天内活跃`→近一个月活跃；为空不传） | 原值 `--active`（`30天内活跃`/`近30日活跃`/`近一个月活跃`→`04`；为空不传） | 原值 `--active`（或空时默认近3天；`30天内活跃`→近1个月） | 原值 `--active`（`30天内活跃`→近1个月；为空不传） |

**各平台搜索 CLI 都支持计划写法自动归一化**：BOSS 搜索识别学历/经验/年龄/性别/活跃度并转成平台预设、滑块区间或下拉选项（`女` → 性别下拉 `女`、`3年及以上` → `3-10+`、`40岁及以下` → `16-40`、`30天内活跃` → `近一个月活跃`）；智联把开放/非预设区间自动转自定义区间（`3年及以上` → `--exp-custom "3-不限"`、`40岁及以下` → `--age-custom "不限,40"`、`3-8年` → `--exp-custom "3-8"`）；猎聘自动把学历计划写法转平台学历、把 `20-35`/`40岁及以下` 转年龄区间；51job 自动把学历/经验/年龄/性别/活跃度/学校性质计划写法转官方枚举。Agent 直接传计划 `filters` 原值即可，不必手工翻译成区间（仍兼容显式 `--exp-range`/`--age-range`/`--exp-custom`/`--age-custom` 高级用法）。

- **无法精确表达时的处理**：智联的开放区间总有自定义区间可用，必须传；猎聘/51job 只有固定档位，如果计划值无法精确表达（如 `3年及以上`、`3-8年`、`40岁及以下`），CLI 会自动不传该平台参数并输出提示（猎聘 `meta.ignored`），由本地硬筛并在日志/摘要写明；不要传近似档位。无法识别的值由 CLI 报错并列出可选值，不猜近似。


### 3.3 固定降级规则

1. 计划 `filters` 没写学历/经验/年龄/性别/活跃度 → 该参数不传；不要因为“可能更准”临时补。计划里显式覆盖的值必须生效，不能退回岗位档案默认值。
2. 平台没有对应筛选能力（猎聘/智联无性别筛选、猎聘无期望城市筛选、智联无已看筛选（学历/经验/年龄/活跃度/过滤已聊均支持，开放区间用自定义区间）、51job 无已看/已聊筛选、51job/猎聘无法精确对应的自定义区间/档位）→ 不编造参数、不报错退出整轮；继续用卡片可见字段和详情硬筛，无法确认就进详情，详情仍无法确认按证据不足判 `初筛不合适` 并在日志/摘要写明。
3. 计划/岗位档案写的是平台枚举不支持的写法（如自定义区间遇到猎聘固定档，或 `active` 文案不在 BOSS / 智联 / 51job 下拉里）→ 平台参数不传，转本地核对/记录；如果是本次必改的 `active` 覆盖，CLI 报错列出可选值后停下把可选值给用户确认，不猜近似值。
4. 某平台城市联想不接受计划里的写法（如省级「广东」）→ 只停止该平台本轮，把可选城市/选项给用户，让用户改为具体城市或拆分多城市搜索；其他平台仍用同一个 `filters.city` 继续或重试，不得静默退回全国或默认值。
5. 平台/入口无城市参数（BOSS 推荐页）→ 读回后按 `roles[].filters.city` 强制筛卡片；无法确认城市进详情，详情仍无法确认按证据不足判 `初筛不合适`。
6. 城市、岗位下拉、过滤已看/已沟通/智联过滤已聊这些必带项若 CLI 报错 → 停止该平台本轮，不跳过必带参数静默降级；在日志写失败原因并转人工。

## 4. 平台读取、去重、筛选

### BOSS 推荐页

```bash
boss recommend "<BOSS岗位名>" --all [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d
```

- 按 3.1/3.2 固定配置：`--degree` / `--exp` / `--age` / `--active` / `--gender` 会配置推荐页「筛选」面板（清除旧筛选后设置并确定）；`--hide-viewed-14d` 设置平台「近期没有看过=近14天没有」并保留客户端未看过过滤。
- 常见计划值由 CLI 映射：`本科及以上` 展开为 本科+硕士+博士；`3年及以上` 展开为 3-5年+5-10年+10年以上；`40岁及以下` 设为年龄滑块 16-40；`近30日活跃` 映射为 `本月活跃`（也支持平台原生选项：在校/应届、1-3年、3-5年、5-10年、10年以上、今日活跃、3日内活跃、本周活跃、本月活跃等）。
- 推荐页筛选面板支持性别（不限/男/女，`--gender`），没有城市和薪资筛选字段；`--city` 不传，去重后按 `workCity` 卡片层硬筛；薪资仅作参考，不传不筛。
- 一次性滚完推荐列表（以平台末页为准，不设 300 人上限）；不要只读首屏、不要按页分批。
- 把返回文本整理成 `cards` 数组（每项保留 `platform: "boss"`、姓名、序号/稳定 ID、岗位、公司等可见字段），交给 `filter.mjs` 去重；去重后的新卡片按硬约束筛。

### BOSS 搜索页

```bash
boss search "<关键词>" --job "<BOSS岗位名>" --city "<工作城市>" [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d --page 1 --json
# 继续 --page 2 ... 直到该岗目标打满或平台无更多结果；每页都带相同参数，输出后做去重合并
```

- `--job` 和 `--city` 是必带项，不省略；计划 `filters.city` 为 `不限/全国` 时才省 `--city`。
- `--degree` / `--exp` / `--age` / `--active` 直接传计划 `roles[].filters` 的生效值：有值就传，为空不传；CLI 自动识别计划写法（`3年及以上` → `3-10+`、`40岁及以下` → `16-40`、`30天内活跃` → `近一个月活跃`），也可显式传 `--exp-range` / `--age-range`；平台无法识别的写法 CLI 会报错并列出可选值，不猜近似。
- `--gender` 直接传计划 `filters.gender` 原值（`不限`/`男`/`女`/`男性`/`女性`；为空不传）。
- 薪资仅作参考，不传 `--salary`、不本地硬筛。
- `--hide-viewed-14d` 对应平台「过滤近14天查看」筛选；页面没有该控件时 CLI 会报错，按失败处理，不静默忽略。

### 猎聘搜索页

```bash
liepin search "<关键词>" --city "<工作城市>" [--job "<猎聘岗位名>"] [--degree "<filters.degree>"] [--experience "<filters.experience>"] [--active "<filters.active>"] [--age "<filters.age>"] --hide-viewed --hide-communicated team --page 1 --json
# 继续 --page 2 ... 直到该岗目标打满或平台无更多结果；每页都带相同参数
```

- `--city` 取自本岗计划的 `filters.city`，按候选人**现居住地**过滤（不等于期望城市；输出另含 `want_city`）；为 `不限/全国` 才省略并写明原因。
- `--hide-viewed`：隐藏已查看；`--hide-communicated team`：隐藏我和同事已沟通（过滤已沟通；若只需隐藏本人已沟通才用 `me`，默认用 `team`）。
- CLI 会自动处理 `/search` 跳转到 `/ai-search` 的情况，并点击页面「普通搜索」页签切回 `/search`；找不到入口或切换失败会报错停止，不会停留在 AI 搜索页继续搜。
- `--degree` / `--experience` / `--active` / `--age` 直接传计划原值：CLI 自动归一化（`本科及以上`→`本科`、`30天内活跃`→`04`、`20-35`/`40岁及以下`→平台年龄区间、固定经验档位原样透传）；猎聘只有固定档位，`3年及以上`、`3-8年` 等无法精确表达的经验区间会自动跳过并在 stderr/`meta.ignored` 提示，由本地硬筛；计划没写就不传。薪资仅作参考，不传不筛。
- 计划里的 `filters.active` 猎聘搜索传 `--active "<filters.active>"`（非空时），不再本地硬筛活跃度；平台设置失败/报错时停下并记录。
- `--job` 可选：传猎聘已发布职位名时运行时解析 `jobId`/`pubJobTitle`；不传则保持不限职位。
- `--school-kind` / `--edu-tz` 可选：岗位明确院校/统招要求时显式传入（`985`/`211`/`双一流`/`海外留学`；`统招本科`/`统招硕士`/`统招博士`/`统招大专`）；未传则不筛。
- 参数固定按 3.1/3.2；如 CLI 升级导致参数变化，先更新 3.1 再执行。

### 智联搜索页

```bash
zhaopin search "<关键词>" --job "<智联岗位名>" --city "<工作城市>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] --active "<filters.active 或 近3天>" --hide-communicated --json
# 例：计划 filters 为「本科及以上、3年及以上、40岁及以下、30天内活跃」时直接传原值：
# --edu "本科及以上" --exp "3年及以上" --age "40岁及以下" --active "30天内活跃" --hide-communicated
# CLI 自动归一化为 --exp-custom "3-不限"、--age-custom "不限,40"、--active "近1个月"
# 后续页：zhaopin next --city "<工作城市>" --hide-communicated --json（沿用平台筛选，按传入城市重设平台期望工作地并校验未聊过仍勾选；直到该岗目标打满或平台无更多结果）
# 可选平台参数：--gender / --status / --job-type / --current-job-type / --industry / --current-industry / --language / --hide-viewed / --recent-work-related / --no-phone / --sort / --page-size / --pages
```

- 智联平台筛选器按确认计划配置全部支持的硬条件：学历 `--edu`、经验 `--exp`、年龄 `--age`、活跃度 `--active`，并固定附加过滤已聊 `--hide-communicated`（通过 Vuex 设置「未聊过」并校验请求回显）；平台另有 `--hide-viewed`（未看过）、`--gender`、`--status`、`--job-type`/`--current-job-type`、`--industry`/`--current-industry`、`--language`、`--sort`、`--page`/`--page-size`/`--pages` 等参数，可按需传。**不得只配学历/活跃/过滤已聊而漏掉经验、年龄。**
- `--job` 和 `--city` 为工作流必带搜索条件；`--job` 用智联岗位下拉完整名称（岗位档案 `- 智联岗位名` 或 CONTEXT 岗位名），找不到时停下确认，不省略（CLI 省略 `--job` 等于平台「不限职位」，仅明确需要不限职位时省略）。
- `--city` 取自计划 `filters.city`，是平台**期望工作地**筛选（非本地筛选，支持省/市/区、逗号多城市）；优先写具体城市（如 深圳），`不限/全国` 才省。
- `--edu` 直接传计划 `filters.degree`（CLI 自动把 `本科`/`硕士`/`大专` 转成 `本科及以上` 等平台下拉文案）；计划没写学历就不传，不能临场补；页面找不到对应选项时 CLI 报错并列出页面可选值。
- `--exp` / `--age` 直接传计划原值：CLI 自动分流预设档位与自定义区间（`3年及以上`→`--exp-custom "3-不限"`、`3-8年`→`--exp-custom "3-8"`、`40岁及以下`→`--age-custom "不限,40"`、`20-35岁`→`--age-custom "20,35"`）；计划有值时必须传，不能以“无精确档位”跳过。仍兼容显式 `--exp-custom`/`--age-custom`（与 `--exp`/`--age` 互斥）。
- `--active` 为空默认 `近3天`；计划 `filters.active` 非空时直接传原值，CLI 自动归一化（`30天内活跃`→`近1个月`、`今日活跃`→`近1天`、`3天内活跃`→`近3天`、`7天内活跃`→`近1周`）；无法识别的值 CLI 报错并列出页面可选值，不猜近似。
- `--hide-communicated` 每次 `search` 必带；CLI 通过 Vuex 设置「未聊过」并校验 `/api/talent/search/list` 请求回显，未生效就停止本轮；`next` 带 `--hide-communicated` 只校验该筛选仍保持勾选，不重新点选。
- 薪资仅作参考，不传 `--salary`、不本地硬筛。
- 每次 `search` 通过 Vuex 完整重建搜索状态并校验请求回显（不再依赖页面残留的期望工作地/旧筛选）；后续 `next` 沿用平台筛选，需每次带 `--city` 重设平台期望工作地。

### 51job 搜索页（官方 51job-cli + job51 包装）

- 搜索命令：`job51 search "<关键词>" --city "<工作城市>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --page <N> --json`。每次调用会先重置页面筛选与职位范围，再写入本次筛选并触发搜索；从页面 Vue 数据读取完整一页（50 条；最后一页按实际）。page 1 与 page N 输出同一结构，均含 `platform`/`platformCandidateId`（稳定简历 ID `userid`）/`resumeId`/`education`/`work` 等字段。
- **按目标翻页**：从 `--page 1` 开始逐页调用，直到该岗该平台目标打满或平台无更多结果；每页结果可直接交付 `filter.mjs` 去重（`job51 search ... --json` 的 `hits` 已被 `filter.mjs` 接受，卡带有 `platform` 与 `platformCandidateId`，走强主键）。
- `--city` 取自确认计划的 `filters.city`，是**期望工作地**，**必传**（为 `不限/全国` 才省略并写明原因）；支持逗号多城市（如 `--city "广州,深圳"`）。`--residence` 是居住地，默认不传。
- `job51 search` 不支持 `--position`；确需按已发布职位锁定，直接用官方 `51job search --position "<51job岗位名>" --json`（无分页）。
- 当前官方 CLI 的 13 维筛选里**没有我已看/我已聊参数**；不传已看/已聊假参数，靠 `seen.csv` 去重，本地硬筛/记录。
- `--edu` / `--exp` / `--age` / `--active` / `--gender` / `--school` 直接传计划原值：包装层自动归一化为官方枚举（`本科`→`本科及以上`、`博士`→页面学历区间、`10年以上`→`10年及以上`、`45岁以上`→`45岁及以上`、`30天内活跃`/`近一个月活跃`→`近1个月`、`一周内活跃`→`近1周`）；`3年及以上`、`3-8年`、`40岁及以下` 等无法精确表达的值自动不传并在 stderr 提示本地硬筛；无法识别的值 CLI 报错并列出页面可选值；计划没写就不传。`--active` 页面只有 `近1周/近2周/近1个月/近2个月/近6个月/近1年/1年及以上`，未传时平台默认按 `近1年` 筛选（输出 `appliedFilters.active` 会标明）。薪资仅作参考，不传 `--salary`、不本地硬筛。
- 输出 `warnings` / `appliedFilters`；筛选未生效或参数无法解析时 CLI 非 0 退出，不要只看 success 继续。

每页候选人卡片整理成 `cards` 数组（每项保留 `platform`、`platformCandidateId` 或 `resume_id`/`id`、`name`、`job`、`company` 等原始字段），通过 stdin 交给去重脚本：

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
