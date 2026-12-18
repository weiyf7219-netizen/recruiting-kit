---
name: recruit-inbox
description: >
  处理平台收件：读取 BOSS / 猎聘等平台当前未读列表，逐人看会话/简历、按岗位标准初筛、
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
- 如果本机还有智联、前程 CLI，按它自己的 `--help` 取当前未读；没有就跳过，在摘要里注明。

只读返回的紧凑列表，不读整段历史聊天。

## 2. 逐人处理

对列表中每个未读：

1. 记下平台、候选人标识、姓名、会话/简历 ID；同一轮再次出现时先核对是否已处理，不重复做对外动作。
2. 读最近消息或简历（旧会话有新回复只看最近尾部）。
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

- `platform_candidate_id` 用 `boss:` / `liepin:` 前缀。
- 新增必须提供 `--bg`；没有就写「平台卡片信息」之类的可见信息，不编造。
- 不确定日期可不传 `--qualified-at`。

7. **BOSS 蓝领自动约面（可选子流程）**：若平台是 BOSS，且 `CONTEXT.md` 的 `write_auth.boss.interview_invite: true`、`roles/boss-invite-policy.yaml` 的 `enabled: true`、候选人岗位唯一命中 policy 白名单/别名，则按 `references/boss-auto-invite.md` 执行（含上下文先行防重复、doctor、dry-run/confirm、台账记录），不再执行下面的通用 BOSS 求简历动作，也不放进第 8 步待确认清单。若未开启或岗位未命中，按普通收件流程处理，不调用约面命令。

8. 给出**待确认动作清单**（先不发送）：

   | 平台 | 姓名 | 岗位 | 建议动作 | 话术/操作 | 原因 |
   |---|---|---|---|---|---|

   - BOSS：只有确认我方从未主动发过消息、且用户确认后，才发一次固定话术：`您好，方便发一份简历过来吗`。已发过或无法确认就不发。
   - 猎聘：有 `resume_id` 时可在确认后执行 `liepin request-resume <resume_id>`；不发普通聊天消息。
   - 其他平台按其 CLI 能力做，没有对应命令就记录待人工，不伪造。

9. 普通收件动作在用户明确确认后逐条执行（BOSS 蓝领自动约面按第 7 步 reference 执行）：
   - 只有平台确认成功，才把台账状态更新为 `已打招呼`（已核实联系成功）等；
   - 报错、超时、验证码/风控、结果不确定：保持原状态，备注追加 `待人工核实：YYYY-MM-DD|动作|原因`，不重试、不记成功。
   - 需要收口未读时按平台 CLI 的标记命令处理（例如猎聘 `liepin chatmark <im_id> --confirm`）；不确定就不手动清理。

## 3. 输出摘要

汇报：平台、读取条数、已处理/跳过/剩余、合格数、不合适数、待确认数、已执行动作结果、待人工核实项。不要用「看过多少人」代替结果。

写一份简短摘要到 `runtime/reports/inbox-<YYYY-MM-DD>.md`（可追加当天多次），方便跨会话继续。
