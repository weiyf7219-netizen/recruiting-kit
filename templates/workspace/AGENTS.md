# AGENTS.md —— 招聘工作区 · AI 协作约定

> 进入本工作区先读 [`CONTEXT.md`](CONTEXT.md)。本文件只说明分工、路由和红线。
> 工作区里的 `skills/` 是流程说明，`tools/` 是确定性脚本；平台操作继续调用本机已有的 `boss`、`liepin`、`51job` / `job51`、`zhaopin` 等 CLI。
> `skills/`、`tools/`、`AGENTS.md`、`roles/_role-template.md`、`roles/_sourcing-log-template.md` 以 `recruiting-kit` 为唯一源：要改先改 kit，再用 `node <recruiting-kit>/tools/sync-workspace.mjs --workspace . --apply` 同步，不要只改工作区副本（先不加 `--apply` 可只看差异）。

## 红线

- **对外动作授权**：一律以 `CONTEXT.md` 第六节「写操作授权」为唯一事实源（收件/寻源初筛通过后的自动动作、需确认动作、禁止项、BOSS 蓝领自动约面例外均在该节；该例外默认关闭）。本文件不展开平台动作清单；命令与成功判定见对应 skill。
- **绝不自动在平台点「不合适」**；不发 offer；失败不重试（同 `CONTEXT.md` 第六节「禁止」项）；不合适只在台账标 `初筛不合适` / `已排除` 并写原因，等用户确认。
- 平台未确认成功、报错、超时、遇到验证码/风控：按 `CONTEXT.md` 第六节「写操作授权」处理，本文件不重复展开。
- 所有对外平台操作只通过对应 CLI，不用浏览器插件替代；CLI 不可用就停下并报告。
- **禁止自建临时脚本**：不得在 `.tmp` 或工作区新建 `*.mjs/*.cjs/*.js/*.sh/*.ps1/*.py`；平台操作只走对应 CLI，去重/快筛/台账只用 `tools/` 里的脚本；缺能力时停下并报告，不要写脚本绕过。临时文件只允许 JSON/JSONL/文本/截图/PDF。
- 智联、前程等平台如果本机没有对应 CLI，本轮跳过并说明，不伪造结果。
- 工作区里的真实数据（`CONTEXT.md`、岗位档案、台账、简历路径、日志）不要提交到 Git。

## 流程路由

| 场景 | 读 |
|---|---|
| 第一次搭工作区 / 添加岗位 | `skills/recruit-init/SKILL.md` |
| 新岗位梳理要求、目标公司、搜索词卡 | `skills/recruit-grill/SKILL.md` |
| 处理今天的未读/收件 | `skills/recruit-inbox/SKILL.md` |
| 按岗位寻源（先确认岗位、关键词、城市/活跃度、本轮平台，再分批，最多 5 个岗位） | `skills/recruit-sourcing/SKILL.md` |
| 按目标公司定向挖人 / 市场盘点 / 公司发现 | `skills/market-talent-mapping/SKILL.md` |
| 看招聘数据看板（日/周、岗位、平台：收件/寻源/关键词） | `skills/recruit-board/SKILL.md` |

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
node tools/metrics.mjs --workspace .
```

- 寻源开始前必须先运行 `sourcing-plan.mjs draft` 出草案并等待用户确认；未经确认不得搜索。计划顶层 `platforms` 选择本轮平台（默认全选），未选平台不调用；计划只放一套 `filters`，统一应用到所有选中平台。
- 岗位档案必须写 `- 工作城市：...`；日常每轮只调整计划里的 `city` 和 `active`（其他硬门槛默认取岗位档案）。各平台筛选参数、硬门槛映射、降级规则和固定配置统一按 `skills/recruit-sourcing/SKILL.md` 第 3 节执行。
- 台账和岗位表不手改，统一走脚本；先 `lookup` 再 `upsert`。
- 进度与历史不放在 `CONTEXT.md`：每轮结果写到 `runtime/reports/`，寻源流水追加到 `roles/<slug>-sourcing-log.md`。
- 一次只处理一个岗位；收件和寻源不并行跑。
- 对话变长时先把台账、日志和摘要落盘，再开新会话继续。

## 文件落点

- `CONTEXT.md`：当前规则、岗位表、写操作授权（热数据，先读）
- `roles/<slug>.md`：岗位对内档案（硬约束、命脉、目标公司、搜索词卡）
- `company-anchors/<slug>-companies.csv`：公司锚点表（只由 `market-talent-mapping` 产生、读取、更新；岗位档案的「目标公司」一行不改）
- `roles/<slug>-sourcing-log.md`：逐轮寻源冷日志
- `roles/boss-invite-policy.yaml`：BOSS 蓝领自动约面策略（默认关闭；仅白名单岗位）
- `data/ledger.csv`：候选人台账（唯一候选人事实源）
- `data/seen.csv`：已看过且已有终态结论的候选人去重表（脚本读写；每行带 verdict=card_skip/card_qualified/detail_done 和原因码 reason，只有 card_skip 需要 reason，没有终态结论的卡不得写入）
- `runtime/reports/`：每轮摘要、mapping 报告、backups
- `runtime/board/`：只读数据看板（`node tools/metrics.mjs --workspace .` 生成 `board.html`）
- `runtime/plans/`：确认后的寻源计划 JSON（只存本轮实际岗位/关键词/筛选）
- `docs/CHANGELOG.md`：规则和岗位状态变更的冷日志
