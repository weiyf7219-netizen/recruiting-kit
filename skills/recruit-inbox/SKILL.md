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
- 平台未读读取走对应 CLI，不手工滑浏览器；**四个平台的未读列表默认全部读完，不设人数上限**（按第 1 节命令滚动/翻页到末页）；只读列表，不读整段历史聊天。
- 一次只跑收件，不和寻源并行。

## 1. 读取未读

- **平台范围**：用户点名平台只处理该平台；未点名按 **BOSS → 猎聘 → 智联 → 前程** 串行全部处理。本机没有对应 CLI 的平台跳过并在摘要注明，不跑其他平台、不伪造结果。
- BOSS：`boss list --unread --all --json`（滚到「全部」列表末页后按未读角标筛，不能只读首屏）
- 猎聘：`liepin chatlist --unread --all --limit 10000 --json`（`--all` 默认封顶 1000，`--limit 10000` 才读得完）
- 智联：`zhaopin im list --unread --exclude-weakening --limit 10000 --json`（**固定加 `--exclude-weakening`**：只读顶部活跃未读，遇灰色历史未读即停，不读历史积压；CLI 默认 `--limit 50` 会截断；必要时加 `--max-scrolls`；只读不打开）
- 前程：`job51 inbox list --unread --json`（无 limit 参数；只读不打开；只返回角标 > 0 的会话行，含 `cid`）

智联、前程的 `im open` / `inbox open` **打开即已读且不可逆**：先用只读列表确认目标，再逐个打开，不批量打开、不重复打开已处理的人。

智联处理范围 = `im list --unread --exclude-weakening` 返回的活跃未读（`activeUnreadRows`）；`activeUnreadRows === 0` 即停止，**不打开、不写入灰色历史未读**，摘要注明跳过的 `weakeningRows` / `weakeningUnreadTotal` 条数。

## 2. 逐人处理

1. 记下平台、候选人标识、姓名、会话/简历 ID；同一轮再次出现时先核对，不重复做对外动作。
2. **判断顺序（硬规则）**：列表/卡片判断不了 → 打开会话读正文；正文只是摘要或被截断 → 打开完整简历/详情（有「展开」「展开全部」「查看详情」要点开）；读完后按第 5 步判定，只有硬约束无法核实才记 `待确认` 交人工。**没读正文/完整简历之前不得记 `待确认`**。读最近消息或简历（旧会话只看最近尾部）：
   - BOSS / 猎聘：按 `boss help` / `liepin help` 读取当前会话/简历。
   - 智联：`zhaopin im next --json` 或 `zhaopin im open --name "<姓名>" [--index N] --json` 读正文和右侧摘要；`--json` 的 `aside` 只截前 1200 字，**不能只凭 aside 判断**。不够就点开「查看详情」弹层读完整在线简历：
     - 点开详情：`zhaopin eval --expr "(() => { const b=[...document.querySelectorAll('.hover-resume-footer__button')].find(e => (e.innerText||'').trim() === '查看详情'); if (!b) return 'no-detail-btn'; b.click(); return 'clicked'; })()" --confirm`
     - 读弹层全文：`zhaopin eval --expr "(() => { const m=document.querySelector('.new-shortcut-resume__modal'); return m ? m.innerText : ''; })()" --confirm`（或 `zhaopin text`，含弹层）
   - 前程：`job51 inbox next --json` 或 `job51 inbox open --name "<姓名>" --cid "<cid>" --json` 读正文；需要简历文件时按第 8 步下载（`job51 resume/attach-chat/attach-detail`）。
3. 判断应聘岗位：按消息/岗位/简历匹配 `CONTEXT.md` 的岗位；不要硬塞到某岗位。
4. 读该岗位的对内档案（`roles/<slug>.md`）核对硬约束、命脉、排除信号；需要时用 `node tools/role-context.mjs --workspace "<workspace>" --role "<岗位>"`。
5. 初筛判定（先硬约束，再命脉）：
   - 硬约束：岗位档案「硬约束」和 CONTEXT 通用规则必须全部明确满足；任一明确不满足 → `初筛不合适` / `已排除`，备注写「硬约束未过：…」；任一无法核实 → `待确认`，备注写「硬约束待核验：…（已读正文/完整在线简历）」。
   - 排除信号：明确命中岗位档案「排除信号」→ `初筛不合适`，备注写原因；**绝不到平台点「不合适」**。
   - 命脉：硬约束满足后，核对岗位档案「命脉技能」；命中任意 1 条有证据的命脉技能即判 `初筛通过`，并按第 8 步执行自动动作；一条命脉都无证据 → `初筛不合适`，备注写「命脉未命中」。
   - 不得因“只命中一条命脉/匹配一般/非目标公司/加分项少”判 `待确认`。

6. 写台账（先查重再写）：

```bash
node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id或岗位名>"
node tools/ledger.mjs upsert --workspace "<workspace>" --role "<role_id或岗位名>" --name "<姓名>" --status "<标准状态>" --bg "<现职/背景>" --round "<YYYYMMDD>收件" --source-detail "inbox" --platform-candidate-id "<平台>:<ID>" --qualified-at "<YYYY-MM-DD>" --note "<关键判断/缺什么>"
```

- `platform_candidate_id` 用 `boss:` / `liepin:` / `zhaopin:` / `51job:` 前缀；智联优先用稳定 `candidateId`，若 `idQuality=weak` 则写 `zhaopin:name:<姓名>` 并在备注注明弱标识，不能当稳定主键；前程用 `inbox list` 返回的 `cid`，写 `51job:<cid>`。
- 新增必须提供 `--bg`；没有就写「平台卡片信息」之类的可见信息，不编造。
- 不确定日期可不传 `--qualified-at`。

7. **BOSS 蓝领自动约面（可选子流程）**：平台是 BOSS 且 `write_auth.boss.interview_invite: true`、`roles/boss-invite-policy.yaml` 的 `enabled: true`、岗位唯一命中 policy 白名单/别名 → 按 `references/boss-auto-invite.md` 执行（含上下文防重复、doctor、dry-run/confirm、台账记录），不执行第 8 步的通用 BOSS 发话术动作；否则按普通收件流程处理。

8. **初筛通过后的自动动作（无需用户确认，按平台规则直接执行）**：

   | 平台 | 条件 | 自动动作 |
   |---|---|---|
   | BOSS | 我方从未发过该话术（`boss chat "<姓名>" --json` 查 `direction=me`） | 当前会话发送固定话术：`boss send --text "您好，方便发一份您的简历过来吗"` |
   | 猎聘 | 我方从未发过消息（`liepin chatmsg <im_id> --resolve-resume --json` 的 `sender` 全是「对方」）且对方从未投递过（`liepin talent --query "<姓名>"` 查无此人） | 用解析出的 `resume_id` 执行 `liepin request-resume <resume_id>`；`confirmed: true` 为成功，`false` 记待人工核实 |
   | 猎聘 | 对方已投递 | `liepin resume-download "<resume_id>" --out "<简历路径>.pdf" --source chat --json` → 推送北森 |
   | 前程 | 我方从未发过消息且对方从未投递过 | 先 `job51 invite --name "<姓名>" --json`（dry-run）确认有「邀投递」按钮 → `job51 invite --name "<姓名>" --confirm --json`（以聊天新增「已邀请对方投递」系统消息为成功）；`alreadyInvited` 不重复点；dry-run 报「当前会话没有『邀投递』按钮」→ 按已投递处理，走下一行 |
   | 前程 | 对方已投递 | 下载简历（`job51 resume --out <path>` / `job51 attach-chat --out <path>` / `job51 attach-detail --out <path>`）→ 推送北森 |
   | 智联 | 初筛通过 | 先 `zhaopin im open --name "<姓名>"`，再 `zhaopin resume --out <path>.pdf --name "<姓名>"` 下载简历 → 推送北森 |

   - **推送北森**：用工作区配置，命令模板 `node "<套件根>/clis/recruiting-cli/beisen/bin/beisen.mjs" --config "<workspace>/config/beisen.json" <子命令> ...`。`--job` 传岗位档案「北森岗位名」里的**编码**（如 `10306`）；`--channel` 按来源平台：BOSS→`BOSS直聘`、猎聘→`猎聘网`、智联→`智联招聘`、前程→`前程无忧`。先 `dedup --name "<姓名>" --job "<编码>" --platform-id "<平台>:<ID>" --json` 查重；再 `push --name "<姓名>" --file "<简历文件>" --job "<编码>" --channel "<渠道>" --platform-id "<平台>:<ID>" --confirm --no-poll --json`。岗位档案没有北森编码、找不到职位/渠道或缺凭据 → 记 `待人工核实`，不猜。
   - 以上动作不需要逐条授权，也不放进「待确认动作清单」；未覆盖的动作仍按 `CONTEXT.md` 第六节处理。

9. 自动动作后的记录：
   - 发话术 / 索要简历 / 邀投递成功（平台确认成功）→ 台账改 `已打招呼`。
   - 下载简历并推送北森成功 → 保持 `初筛通过`，补 `--resume "<简历路径>" --beisen-sync-id "<syncId>" --beisen-pushed-at "<YYYY-MM-DD>"`，备注写「已推北森」。
   - 报错、超时、验证码/风控、结果不确定：保持原状态，备注追加 `待人工核实：YYYY-MM-DD|动作|原因`，不重试、不记成功。
   - 收口未读按平台 CLI 的标记命令（如猎聘 `liepin chatmark <im_id> --confirm`）；不确定就不手动清理。

## 3. 输出摘要

汇报：平台、读取条数、已处理/跳过/剩余、合格数、不合适数、待确认数、已执行动作结果、待人工核实项；智联另注明灰色历史未读跳过条数。不要用「看过多少人」代替结果。

写一份简短摘要到 `runtime/reports/inbox-<YYYY-MM-DD>.md`（可追加当天多次），方便跨会话继续。
