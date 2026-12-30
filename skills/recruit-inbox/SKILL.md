---
name: recruit-inbox
description: >
  处理平台收件：读取 BOSS / 猎聘 / 智联 / 前程当前未读列表，逐人看会话/简历、按岗位标准初筛、
  写本地台账；初筛通过后按平台规则自动执行对外动作。当用户说"处理今天的收件/未读"、"处理 BOSS 收件"、"处理猎聘/智联/前程未读"时使用（点名平台时只处理该平台）。
---

# recruit-inbox —— 处理今天的收件

## 前置

- 先读 `CONTEXT.md` 的岗位表、初筛硬规则和写操作授权。
- BOSS 蓝领自动约面默认关闭（条件见第 7 步）：开启时开始前读一次 `references/boss-auto-invite.md`；未开启不读、不调用。
- 平台未读读取走对应 CLI，不手工滑浏览器。
- 一次只跑收件，不和寻源并行。

## 1. 读取未读

- **平台范围**：用户点名平台只处理该平台；未点名按 **BOSS → 猎聘 → 智联 → 前程** 串行全部处理。**四个平台的未读列表默认全部读完，不设人数上限**（按本节命令滚动/翻页到末页）；只读列表，不读整段历史聊天。本机没有对应 CLI 的平台跳过并在摘要注明，不跑其他平台、不伪造结果。
- BOSS：`boss list --unread --all --json`（滚到「全部」列表末页后按未读角标筛，不能只读首屏）
- BOSS 未读列表是动态的：`boss list --unread` 只返回当前有未读的会话行，`boss chat` 打开后该行即消失；行序按最近消息时间排，新消息到达会变。首轮 `boss list --unread --all --json` 的输出直接存 `.tmp/inbox-<YYYYMMDD>/boss-list.json` 当清单，之后按姓名定位（不要用 `--index`）。
- 不必每处理一批就重扫：首轮扫 1 次 + 全部处理完收尾扫 1 次；收尾 `total=0` 才算归零，非 0 就把新增的人按同一流程处理后再扫。`boss list --unread --all` 长列表单次约 1–3 分钟，重复扫描会白耗 10 分钟以上。
- 猎聘：`liepin chatlist --unread --all --limit 10000 --json`（`--all` 默认封顶 1000，`--limit 10000` 才读得完）
- 智联：`zhaopin im list --unread --exclude-weakening --limit 10000 --json`（**固定加 `--exclude-weakening`**；CLI 默认 `--limit 50` 会截断，截断时按 `meta.nextOffset` 加 `--offset` 续采，不要只看首屏；若返回 `meta.complete === false` 或 `stopReason:"incomplete"` 视为漏采，必须继续补采或报错；必要时加 `--max-scrolls`；只读不打开）
- 前程：`job51 inbox list --unread --json`（无 limit 参数；只读不打开；只返回角标 > 0 的会话行，含 `cid`）

智联、前程的 `im open` / `inbox open` **打开即已读且不可逆**：先用只读列表确认目标，再逐个打开，不批量打开、不重复打开已处理的人。

智联处理范围 = `im list --unread --exclude-weakening` 返回的活跃未读（`activeUnreadRows`）；`activeUnreadRows === 0` 即停止，**不打开、不写入灰色历史未读**。

## 2. 逐人处理

1. 记下平台、候选人标识、姓名、会话/简历 ID；同一轮再次出现时先核对，不重复做对外动作。
2. **判断顺序（硬规则）**：列表/卡片判断不了 → 打开会话读正文；正文只是摘要或被截断 → 打开完整简历/详情（有「展开」「展开全部」「查看详情」要点开）；读完后按第 5 步判定。**没读正文/完整简历之前不得判初筛不合适**（初筛口径以 `CONTEXT.md` 第二节为准）。读最近消息或简历（旧会话只看最近尾部）：
   - BOSS / 猎聘：按 `boss help` / `liepin help` 读取当前会话/简历。
   - 智联：优先用 `im list --json` 返回的稳定 `candidateId`：`zhaopin im open --candidate-id "<ID>" --json`（无 `candidateId` 时才用 `--name "<姓名>" [--index N]`）读正文和右侧摘要；`--json` 的 `aside` 只截前 1200 字，**不能只凭 aside 判断**。不够就用 `zhaopin im detail --candidate-id "<ID>" --json`（无 `candidateId` 时用 `--name "<姓名>" [--index N]`）打开「查看详情」弹层读完整在线简历（`text` 为完整简历，`chat` 为会话正文；`--name` 先在当前屏/虚拟列表定位，未命中再从顶部滚动查找）。
   - 前程：`job51 inbox next --json` 或 `job51 inbox open --name "<姓名>" --cid "<cid>" --json` 读正文；需要简历文件时按第 8 步下载（`job51 resume/attach-chat/attach-detail`）。
3. 判断应聘岗位：按消息/岗位/简历匹配 `CONTEXT.md` 的岗位；不要硬塞到某岗位。
4. 读该岗位的对内档案（`roles/<slug>.md`）核对硬约束、命脉、排除信号；需要时用 `node tools/role-context.mjs --workspace "<workspace>" --role "<岗位>"`。
5. 初筛判定：按 `CONTEXT.md` 第二节「初筛硬规则」执行；备注写清判断依据或缺少的证据。

6. 写台账（先查重再写）：

```bash
node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id或岗位名>"
node tools/ledger.mjs upsert --workspace "<workspace>" --role "<role_id或岗位名>" --name "<姓名>" --status "<标准状态>" --bg "<现职/背景>" --round "<YYYYMMDD>收件" --source-detail "inbox" --platform-candidate-id "<平台>:<ID>" --qualified-at "<YYYY-MM-DD>" --note "<关键判断/缺什么>"
node tools/ledger.mjs upsert-batch --workspace "<workspace>" --dry-run < batch.json   # 多条先用 --dry-run，确认后去掉 --dry-run
```

- 多条记录必须用 `ledger.mjs upsert-batch`：先 `--dry-run` 核对再正式写入；直接生成 `batch.json` 通过 stdin 传入，不写生成脚本。
- `platform_candidate_id` 用 `boss:` / `liepin:` / `zhaopin:` / `51job:` 前缀（脚本会拒绝无前缀的值）；智联优先用稳定 `candidateId`，若 `idQuality=weak` 则写 `zhaopin:name:<姓名>` 并在备注注明弱标识，不能当稳定主键；前程用 `inbox list` 返回的 `cid`，写 `51job:<cid>`。
- 姓名列只写平台显示的姓名（含掩码）；公司、学校、年龄等区分信息写进 `--bg` / `--note`，不要拼进姓名。
- 新增必须提供 `--bg`；没有就写「平台卡片信息」之类的可见信息，不编造。
- 不确定日期可不传 `--qualified-at`。

7. **BOSS 蓝领自动约面（可选子流程）**：平台是 BOSS 且 `write_auth.boss.interview_invite: true`、`roles/boss-invite-policy.yaml` 的 `enabled: true`、岗位唯一命中 policy 白名单/别名 → 按 `references/boss-auto-invite.md` 执行（含上下文防重复、doctor、dry-run/confirm、台账记录），不执行第 8 步的通用 BOSS 发话术动作；否则按普通收件流程处理。

8. **初筛通过后的自动动作（授权见 `CONTEXT.md` 第六节，无需用户确认；下表只写执行命令与成功判定）**：

   | 平台 | 条件 | 自动动作 |
   |---|---|---|
   | BOSS | 我方从未发过该话术（`boss chat "<姓名>" --json` 查 `direction=me`） | 当前会话发送固定话术：`boss send --text "您好，方便发一份您的简历过来吗"` |
   | 猎聘 | 我方从未发过消息（`liepin chatmsg <im_id> --resolve-resume --json` 的 `sender` 全是「对方」）且对方从未投递过（`liepin talent --query "<姓名>"` 查无此人） | 用解析出的 `resume_id` 执行 `liepin request-resume <resume_id>`；`confirmed: true` 为成功，`false` 记待人工核实 |
   | 猎聘 | 对方已投递 | `liepin resume-download "<resume_id>" --out "<简历路径>.pdf" --source chat --json` → 推送北森 |
   | 前程 | 我方从未发过消息且对方从未投递过 | 先 `job51 invite --name "<姓名>" --json`（dry-run）确认有「邀投递」按钮 → `job51 invite --name "<姓名>" --confirm --json`（以聊天新增「已邀请对方投递」系统消息为成功）；`alreadyInvited` 不重复点；dry-run 报「当前会话没有『邀投递』按钮」→ 按已投递处理，走下一行 |
   | 前程 | 对方已投递 | 下载简历（`job51 resume --out <path>` / `job51 attach-chat --out <path>` / `job51 attach-detail --out <path>`）→ 推送北森 |
   | 智联 | 初筛通过 | 先 `zhaopin im detail --candidate-id "<ID>" --json`（无 `candidateId` 用 `--name "<姓名>"`）确认完整简历，再 `zhaopin resume --out <path>.pdf --candidate-id "<ID>"`（无 `candidateId` 用 `--name "<姓名>"`）下载简历（`--name` 会自动查找会话）→ 推送北森 |

   - **推送北森**：用工作区配置，命令模板 `node "<套件根>/clis/recruiting-cli/beisen/bin/beisen.mjs" --config "<workspace>/config/beisen.json" <子命令> ...`。`--job` 传岗位档案「北森岗位名」里的**编码**（如 `10306`）；`--channel` 按来源平台：BOSS→`BOSS直聘`、猎聘→`猎聘网`、智联→`智联招聘`、前程→`前程无忧`。先 `dedup --name "<姓名>" --job "<编码>" --platform-id "<平台>:<ID>" --json` 查重；再 `push --name "<姓名>" --file "<简历文件>" --job "<编码>" --channel "<渠道>" --platform-id "<平台>:<ID>" --confirm --no-poll --json`。岗位档案没有北森编码、找不到职位/渠道或缺凭据 → 记 `待人工核实`，不猜。

9. 自动动作后的记录：
   - 发话术 / 索要简历 / 邀投递成功（平台确认成功）→ 台账改 `已打招呼`。
   - 下载简历并推送北森成功 → 保持 `初筛通过`，补 `--resume "<简历路径>" --beisen-sync-id "<syncId>" --beisen-pushed-at "<YYYY-MM-DD>"`，备注写「已推北森」。
   - 报错、超时、验证码/风控、结果不确定：保持原状态，按 `CONTEXT.md` 第六节处理并在备注追加 `待人工核实：YYYY-MM-DD|动作|原因`。
   - 收口未读按平台 CLI 的标记命令（如猎聘 `liepin chatmark <im_id> --confirm`）；不确定就不手动清理。

## 3. 输出摘要

汇报：平台、读取条数、已处理/跳过/剩余、合格数、不合适数、已执行动作结果、待人工核实项；智联另注明灰色历史未读跳过条数。不要用「看过多少人」代替结果。

写一份简短摘要到 `runtime/reports/inbox-<YYYY-MM-DD>.md`（可追加当天多次），方便跨会话继续。

- 临时文件：每轮用 `.tmp/inbox-<YYYYMMDD>/` 只存列表快照、会话 JSON/文本、简历截图/PDF（约 40–50 MB/轮，截图和 PDF 占大头）；不写临时脚本。收尾在摘要里单列「可清理：`.tmp/inbox-<YYYYMMDD>/`（约 xx MB）」，**等用户确认后再删**；`runtime/resumes/` 的正式简历不删。
