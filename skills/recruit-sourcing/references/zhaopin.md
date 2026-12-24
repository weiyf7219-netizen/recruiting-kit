# recruit-sourcing references —— 智联

> 固定命令和筛选配置见 `references/platform-filters.md` 第 3.1/3.2 节；本文件补充智联平台读取细节。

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
- **详情与合格动作（不再跳聊天页）**：`zhaopin detail --index <N> --confirm` 打开第 N 张卡的搜索详情弹层并回读完整在线简历；初筛合格后直接 `zhaopin detail --index <N> --name "<姓名片段>" --confirm --greet --save-resume --out "<简历路径>.pdf"`：在同一个详情弹层里点「打招呼」并校验 `greet.verified:true`，再点「存至本地」→ PDF → 保存并校验落盘；不调用 `zhaopin im open` / `zhaopin resume`。写动作必须带 `--name` 核对身份；详情里找不到「打招呼」/「存至本地」或打招呼未确认时停止并记 `待人工核实`，不自动回退到聊天页重试。可加 `--close` 在完成后关闭详情弹层。`zhaopin im open` / `zhaopin resume` 保留给收件（inbox）场景；`zhaopin greet` 为旧单卡搜索页命令，寻源统一走 `zhaopin detail`。

