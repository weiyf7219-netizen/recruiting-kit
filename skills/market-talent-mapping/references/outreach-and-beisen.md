# B8 高匹配触达（outreach-and-beisen）

> 只有用户明确确认“执行 B8”及候选人名单后才使用。默认 mapping 仍是只读调研。

## 1. 人选与确认

- 范围：**P0/P1** 候选人。
- 必须同时满足：硬约束已通过详情确认、已完成简历深挖、有强项目证据、当前无“已打招呼/已推北森”记录。
- 默认不纳入：破例、储备、待核、学历/年限/院校未确认的人。
- 先生成确认清单，等用户回复“确认”后再执行；清单包含：

| 姓名 | 平台 | 平台 ID / resume_id | 当前公司 | 岗位 | 优先级 | 证据摘要 | 拟执行动作 | 北森岗位编码 |
|---|---|---|---|---|---|---|---|---|

- 执行顺序：先预检 → BOSS/51job/智联/猎聘动作 → 推北森 → 回写台账。
- BOSS 只做推荐页打招呼或搜索页收藏；**BOSS 不推北森**。
- 51job/智联/猎聘：打招呼 → 导出 PDF → 推北森。

## 2. 预检

1. 读岗位档案：`roles/<slug>.md` 的 `北森岗位名`，提取北森编码；没有编码就记 `待人工核实`，不猜。
2. 查 `config/beisen.json` 是否存在且 `appKey/appSecret/host` 已配置；必要时先跑 `beisen doctor --config "<workspace>/config/beisen.json"`。
3. 台账查重：

```bash
node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id>"
```

4. 北森查重：

```bash
node "<套件根>/clis/recruiting-cli/beisen/bin/beisen.mjs" \
  --config "<workspace>/config/beisen.json" \
  dedup --name "<姓名>" --job "<北森编码>" --platform-id "<平台>:<ID>" --json
```

已有 `beisen_sync_id`、已打招呼、或 dedup 命中 → 跳过该动作并在报告中写明。

## 3. 平台动作

### BOSS

- 推荐页合格：只打 `boss greet <姓名> --job "<BOSS岗位名>"`；以会话出现沟通记录为成功。
- 搜索页合格：只打 `boss favorite <姓名或 --index>`；以收藏成功为准。
- BOSS 不下载简历、不推北森；结果记“已打招呼/已收藏（BOSS 不推北森）”。

### 51job / 前程

1. 先定位岗位 jobId；同名/多值就停：

```bash
51job search --position "<51job岗位名>" --json
```

2. 同一详情页完成打招呼 + PDF 导出：

```bash
job51 detail-action --resume-id "<简历ID>" --job-id "<jobId>" \
  --name "<姓名片段>" --greet --out "<简历路径>.pdf" --confirm --json
```

- 成功判定：`greet.verified: true`。
- 若 `partial: true`（招呼成功但导出失败）：不得重复打招呼，只重跑导出。
- 不调用 `job51 greet`、`job51 resume`、`attach-chat`、`attach-detail`，不传 `--hi`。

### 智联

1. 在搜索页重新定位候选人，记录同一次搜索的 `--index`；找不到/歧义就停。
2. 在同一个搜索详情弹层内完成：

```bash
zhaopin detail --index <N> --name "<姓名片段>" --confirm --greet --save-resume --out "<简历路径>.pdf"
```

- 不跳聊天页，不调用 `zhaopin im open` / `zhaopin resume`。
- 详情里找不到“打招呼/存至本地”或招呼未确认 → 停止并记 `待人工核实`。

### 猎聘

先检查风控：`liepin risk --json` 显示 blocked、存在本地 stop，或任何安全异常 → 跳过并写明，不重试、不重登。

```bash
liepin joblist --json
liepin greet "<resume_id>" --ejobId "<jobId>" --json
liepin resume-download "<resume_id>" --out "<简历路径>.pdf" --source search --json
```

- jobId 用 `liepin joblist --json` 按岗位名匹配；找不到/歧义就停并列出可选值。
- 不调用 `liepin request-resume`（寻源不索要简历）。
- 出现 `{"flag":0}` 或安全异常 → 全部平台立即停止，不重试。

## 4. 推北森

渠道映射：51job→`前程无忧`，智联→`智联招聘`，猎聘→`猎聘网`；BOSS 不推。

```bash
node "<套件根>/clis/recruiting-cli/beisen/bin/beisen.mjs" \
  --config "<workspace>/config/beisen.json" \
  push --name "<姓名>" --file "<简历路径>.pdf" --job "<北森编码>" \
  --channel "<渠道>" --platform-id "<平台>:<ID>" --confirm --no-poll --json
```

- 必须先 `dedup`；`push` 必须显式 `--confirm`。
- 记录返回的 `syncId` 与日期；缺编码、缺文件、缺凭据、查重失败 → `待人工核实`，不猜。

## 5. 回写与产物

- 打招呼成功 → 台账状态 `已打招呼`，写 `qualified_at`。
- 简历导出成功 → 写 `--resume "<简历路径>"`。
- 推北森成功 → 写 `--beisen-sync-id "<syncId>" --beisen-pushed-at "<YYYY-MM-DD>"`，备注“已推北森”。
- 部分成功/失败 → 保持原状态，备注 `待人工核实：YYYY-MM-DD|动作|原因`。
- 输出 `runtime/reports/outreach-<role_id>-<YYYY-MM-DD>.md`：确认名单、逐人结果、未执行原因、待人工核实项。
- 不改 `company-anchors/`；不把 B8 结果写回锚点表。
