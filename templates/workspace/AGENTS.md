# AGENTS.md —— 招聘工作区 · AI 协作约定

> 进入本工作区先读 [`CONTEXT.md`](CONTEXT.md)。本文件只说明分工、路由和红线。
> 工作区里的 `skills/` 是流程说明，`tools/` 是确定性脚本；平台操作继续调用本机已有的 `boss`、`liepin`、`51job` / `job51`、`zhaopin` 等 CLI。
> `skills/` 和 `tools/` 以 `recruiting-kit` 为唯一源：要改它们先改 kit 再同步到工作区，不要只改工作区副本；同步前可先跑 `node <recruiting-kit>/tools/sync-workspace.mjs --workspace .` 看差异（加 `--apply` 才覆盖）。

## 红线

- **收件合格自动**：读取、筛选、写本地台账可以直接做；**收件初筛通过后按 `CONTEXT.md` 第六节的平台规则自动执行对外动作（BOSS 未发过话术→发固定话术；猎聘/前程未发过消息且未投递→索要简历/邀投递；猎聘/前程已投递、智联通过→下载简历推北森），不需要用户逐条确认**。其他未覆盖的对外发送动作仍按 `CONTEXT.md` 第六节处理。**例外**：BOSS 蓝领自动约面仅在 `CONTEXT.md` 的 `write_auth.boss.interview_invite: true` 与 `roles/boss-invite-policy.yaml` 的 `enabled: true` 同时成立且岗位命中白名单时，按 `skills/recruit-inbox/references/boss-auto-invite.md` 授权自动执行；默认关闭。
- **寻源合格自动**：BOSS 推荐页筛合格后自动打招呼（不收藏）；BOSS 搜索页只自动收藏（不打招呼）；猎聘/智联/前程搜索页筛合格后自动打招呼 → 下载简历 → 推北森（有索要简历动作的一并自动）；旧的打招呼限额已取消。其他未覆盖的动作按 `CONTEXT.md` 第六节。
- **绝不自动在平台点「不合适」**；只在台账标记并写原因，等用户确认。
- 平台未确认成功、报错、超时、遇到验证码/风控：不重试、不记成功，在台账备注写 `待人工核实：YYYY-MM-DD|动作|原因`。
- 所有对外平台操作只通过对应 CLI，不用浏览器插件替代；CLI 不可用就停下并报告。
- 智联、前程等平台如果本机没有对应 CLI，本轮跳过并说明，不伪造结果。
- 工作区里的真实数据（`CONTEXT.md`、岗位档案、台账、简历路径、日志）不要提交到 Git。

## 流程路由

| 场景 | 读 |
|---|---|
| 第一次搭工作区 / 添加岗位 | `skills/recruit-init/SKILL.md` |
| 新岗位梳理要求、目标公司、搜索词卡 | `skills/recruit-grill/SKILL.md` |
| 处理今天的未读/收件 | `skills/recruit-inbox/SKILL.md` |
| 按岗位寻源（先确认岗位、关键词、城市/活跃度、本轮平台，再分批，最多 5 个岗位） | `skills/recruit-sourcing/SKILL.md` |
| 按目标公司定向挖人 / 市场盘点 | `skills/market-talent-mapping/SKILL.md` |

## 常用脚本（在招聘工作区内执行）

```bash
node tools/roles.mjs list --workspace .
node tools/roles.mjs validate --workspace .
node tools/ledger.mjs statuses --workspace .
node tools/ledger.mjs lookup --workspace . --name "张三" --role ROLE-01
node tools/ledger.mjs upsert --workspace . --role ROLE-01 --name "张三" --status "待初筛" --bg "现职/背景" --note "来源说明"
node tools/role-context.mjs --workspace . --role ROLE-01
node tools/sourcing-plan.mjs draft --workspace .
# 用户确认后，将 { platforms: ["boss", "zhaopin"], roles: [{ roleId, keywords }] } 通过 stdin 传给：
# node tools/sourcing-plan.mjs confirm --workspace .
```

- 寻源开始前必须先运行 `sourcing-plan.mjs draft` 出草案并等用户确认；未经确认不得搜索。计划顶层 `platforms` 选择本轮要跑的平台（默认全选），未选平台不调用；计划里只放一套 `filters`（统一应用到所有选中平台，不再按平台另配，也不把平台写进 `filters`）。
- 岗位档案必须写 `- 工作城市：...`；寻源确认时如果缺城市会报错。日常每轮只调整计划里的 `city` 和 `active`（其他硬门槛默认取岗位档案）。各平台搜索 CLI 都接受计划 `filters` 原值并自动归一化为平台参数：智联自动把开放/非预设经验、年龄转 `--exp-custom` / `--age-custom`；BOSS 自动转预设/滑块、按性别筛选；猎聘/51job 把固定档位转平台枚举，无法精确表达的经验/年龄区间自动跳过并提示本地硬筛；Agent 不要手工改写成平台近似值。智联搜索固定带过滤已聊（`--hide-communicated`），不得省略经验/年龄。BOSS 推荐页同样必须按 md/计划传 `--degree/--exp/--age/--active/--gender` 并固定 `--hide-viewed-14d`，不得只配「仅未看过」。猎聘 CLI 会自动从 AI 搜索页点击「普通搜索」切回 `/search`，切换失败会停止报错。
- 台账和岗位表不手改，统一走脚本；先 `lookup` 再 `upsert`。
- 进度与历史不放在 `CONTEXT.md`：每轮结果写到 `runtime/reports/`，寻源流水追加到 `roles/<slug>-sourcing-log.md`。
- 一次只处理一个岗位；收件和寻源不并行跑。
- 对话变长时先把台账、日志和摘要落盘，再开新会话继续。

## 文件落点

- `CONTEXT.md`：当前规则、岗位表、写操作授权（热数据，先读）
- `roles/<slug>.md`：岗位对内档案（硬约束、命脉、目标公司、搜索词卡）
- `roles/<slug>-sourcing-log.md`：逐轮寻源冷日志
- `roles/boss-invite-policy.yaml`：BOSS 蓝领自动约面策略（默认关闭；仅白名单岗位）
- `data/ledger.csv`：候选人台账（唯一候选人事实源）
- `data/seen.csv`：已看过的候选人卡片去重表（脚本读写）
- `runtime/reports/`：每轮摘要、mapping 报告、backups
- `runtime/plans/`：确认后的寻源计划 JSON（只存本轮实际岗位/关键词/筛选）
- `docs/CHANGELOG.md`：规则和岗位状态变更的冷日志
