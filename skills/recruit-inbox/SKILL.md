---
name: recruit-inbox
description: >
  处理平台收件：读取 BOSS / 猎聘 / 智联 / 前程当前未读列表，逐人看会话/简历、按岗位标准初筛、
  写本地台账；合格后先给用户确认再执行对外动作。当用户说"处理今天的收件/未读"时使用。
---

# recruit-inbox —— 处理今天的收件

## 前置

- 先读 `CONTEXT.md` 的岗位表、初筛硬规则和写操作授权。
- 若本轮可能出现 BOSS 蓝领自动约面（`CONTEXT.md` 的 `write_auth.boss.interview_invite: true` 且 `roles/boss-invite-policy.yaml` 的 `enabled: true`），开始前读一次 `references/boss-auto-invite.md`；默认关闭时不读、不调用约面命令。
- 平台未读读取通过对应 CLI，不手工滑浏览器；只读当前返回的有限列表，不滚全量历史。
- 一次只跑收件，不和寻源并行。

## 1. 读取未读

- BOSS：`boss list --unread --json`（默认首屏，不传 `--all`）
- 猎聘：`liepin chatlist --unread --json`（默认单页，不传 `--all`）
- 智联：`zhaopin im list --unread --limit 50 --json`（只读，不打开会话；不滚全量历史；需要排除灰色历史未读时加 `--exclude-weakening`）
- 前程：`job51 inbox list --unread --json`（只读，不打开、不标已读；只返回角标 > 0 的会话行，含 `cid`）
- 如果本机没有对应平台的 CLI，跳过该平台并在摘要里注明，不伪造结果。

只读返回的紧凑列表，不读整段历史聊天。智联、前程的 `im open` / `inbox open` 打开会话即已读（不可逆），所以必须先用上面的只读列表确认目标，再逐个打开；不要批量打开全部未读。

## 2. 逐人处理

对列表中每个未读：

1. 记下平台、候选人标识、姓名、会话/简历 ID；同一轮再次出现时先核对是否已处理，不重复做对外动作。
2. 读最近消息或简历（旧会话有新回复只看最近尾部）：
   - BOSS：按 `boss help` 读取当前会话/简历；猎聘：按 `liepin help` 读取当前会话/简历。
   - 智联：`zhaopin im next --json` 或 `zhaopin im open --name "<姓名>" [--index N] --json` 读正文和右侧简历（打开即已读，不可逆；先用只读列表确认目标，再逐人打开）。
   - 前程：`job51 inbox next --json` 或 `job51 inbox open --name "<姓名>" --cid "<cid>" --json` 读正文（打开即已读，不可逆）；需要简历文件时再按第 8 步先确认后执行 `job51 resume/attach-chat/attach-detail`。
3. 判断应聘岗位：按消息/岗位/简历匹配 `CONTEXT.md` 的岗位。拿不准就记为 `待确认`，不要硬塞到某岗位。
4. 读该岗位的对内档案（`roles/<slug>.md`）核对硬约束、命脉、排除信号；需要时用 `node tools/role-context.mjs --workspace "<workspace>" --role "<岗位>"`。
5. 初筛结论：
   - 合格：状态用 `初筛通过`
   - 明确不合适：状态用 `初筛不合适` 或 `已排除`，原因写备注；**绝不到平台点「不合适」**
   - 拿不准/信息不足：状态用 `待确认`，备注写缺什么

6. 写台账（先查重再写）：

```bash
node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id或岗位名>"
node tools/ledger.mjs upsert --workspace "<workspace>" --role "<role_id或岗位名>" --name "<姓名>" --status "<标准状态>" --bg "<现职/背景>" --round "<YYYYMMDD>收件" --source-detail "inbox" --platform-candidate-id "<平台>:<ID>" --qualified-at "<YYYY-MM-DD>" --note "<关键判断/缺什么>"
```

- `platform_candidate_id` 用 `boss:` / `liepin:` / `zhaopin:` / `51job:` 前缀；智联优先用稳定 `candidateId`，若 `idQuality=weak` 则写 `zhaopin:name:<姓名>` 并在备注注明弱标识，不能当稳定主键；前程用 `inbox list` 返回的 `cid`，写 `51job:<cid>`。
- 新增必须提供 `--bg`；没有就写「平台卡片信息」之类的可见信息，不编造。
- 不确定日期可不传 `--qualified-at`。

7. **BOSS 蓝领自动约面（可选子流程）**：若平台是 BOSS，且 `CONTEXT.md` 的 `write_auth.boss.interview_invite: true`、`roles/boss-invite-policy.yaml` 的 `enabled: true`、候选人岗位唯一命中 policy 白名单/别名，则按 `references/boss-auto-invite.md` 执行（含上下文先行防重复、doctor、dry-run/confirm、台账记录），不再执行下面的通用 BOSS 求简历动作，也不放进第 8 步待确认清单。若未开启或岗位未命中，按普通收件流程处理，不调用约面命令。

8. 给出**待确认动作清单**（先不发送）：

   | 平台 | 姓名 | 岗位 | 建议动作 | 话术/操作 | 原因 |
   |---|---|---|---|---|---|

   - BOSS：只有确认我方从未主动发过消息、且用户确认后，才发一次固定话术：`您好，方便发一份简历过来吗`。已发过或无法确认就不发。
   - 猎聘：有 `resume_id` 时可在确认后执行 `liepin request-resume <resume_id>`；不发普通聊天消息。
   - 前程：用户确认后，在当前已打开的会话执行 `job51 invite --name "<姓名>" --confirm --json`（不带 `--confirm` 先 dry-run；已有「已邀请对方投递」系统消息会返回 `alreadyInvited`，不重复点击）。`job51 resume --out ...`、`job51 attach-chat --out ...`、`job51 attach-detail --out ...` 属于下载简历，按红线先列入待确认，不自动下载；`51job send --text "..."` 只在用户确认固定文本后使用，不自动重试。
   - 智联：聊天页只读，CLI 没有发送消息或索要简历命令；合格后列入待确认/转人工，不在收件中自动发。若用户要从搜索页主动建立联系，另按 `zhaopin greet --index N --name "<姓名>" --confirm`（必须先确认）；收件会话里没有回复命令。
   - 其他平台按其 CLI 能力做，没有对应命令就记录待人工，不伪造。

9. 普通收件动作在用户明确确认后逐条执行（BOSS 蓝领自动约面按第 7 步 reference 执行）：
   - 只有平台确认成功，才把台账状态更新为 `已打招呼`（已核实联系成功）等；
   - 报错、超时、验证码/风控、结果不确定：保持原状态，备注追加 `待人工核实：YYYY-MM-DD|动作|原因`，不重试、不记成功。
   - 需要收口未读时按平台 CLI 的标记命令处理（例如猎聘 `liepin chatmark <im_id> --confirm`）；不确定就不手动清理。
   - 智联、前程没有“只标记已读不打开”的命令：`zhaopin im next/open`、`job51 inbox next/open` 打开即已读且不可逆；先用只读列表确认目标，再按需逐个打开，不批量打开，也不重复打开已处理的人。

## 3. 输出摘要

汇报：平台、读取条数、已处理/跳过/剩余、合格数、不合适数、待确认数、已执行动作结果、待人工核实项。不要用「看过多少人」代替结果。

写一份简短摘要到 `runtime/reports/inbox-<YYYY-MM-DD>.md`（可追加当天多次），方便跨会话继续。
