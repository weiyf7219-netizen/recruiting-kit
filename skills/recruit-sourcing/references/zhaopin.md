# recruit-sourcing references —— 智联

> 固定命令、筛选参数与映射见 `references/platform-filters.md` 3.1/3.2；本文件只补充智联平台读取细节。

### 智联搜索页

- `--hide-communicated` 每次 `search` 必带：CLI 通过 Vuex 设置「未聊过」并校验 `/api/talent/search/list` 请求回显，未生效就停止本轮；`next` 带 `--hide-communicated` 只校验仍勾选。
- 每次 `search` 通过 Vuex 完整重建搜索状态并校验请求回显（不依赖页面残留条件）；后续 `next` 沿用平台筛选。
- 可选平台参数：`--gender` / `--status` / `--job-type` / `--current-job-type` / `--industry` / `--current-industry` / `--language` / `--hide-viewed` / `--recent-work-related` / `--no-phone` / `--sort` / `--page-size` / `--pages`，按需使用。
- **详情与合格动作（不再跳聊天页）**：`zhaopin detail --index <N> --confirm` 打开第 N 张卡的搜索详情弹层并回读完整在线简历；初筛合格后直接 `zhaopin detail --index <N> --name "<姓名片段>" --confirm --greet --save-resume --out "<简历路径>.pdf"`：在同一个详情弹层里点「打招呼」并校验 `greet.verified:true`，再点「存至本地」→ PDF → 保存并校验落盘；不调用 `zhaopin im open` / `zhaopin resume`。写动作必须带 `--name` 核对身份；详情里找不到「打招呼」/「存至本地」或打招呼未确认时停止并记 `待人工核实`，不自动回退到聊天页重试。可加 `--close` 在完成后关闭详情弹层。`zhaopin im open` / `zhaopin resume` 保留给收件（inbox）场景；`zhaopin greet` 为旧单卡搜索页命令，寻源统一走 `zhaopin detail`。
