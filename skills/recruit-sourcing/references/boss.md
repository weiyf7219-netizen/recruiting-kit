# recruit-sourcing references —— BOSS

> 固定命令、筛选参数与映射见 `references/platform-filters.md` 3.1/3.2；本文件只补充 BOSS 平台读取细节。

### BOSS 推荐页

- 一次性滚完推荐列表（以平台末页为准，不设 300 人上限）；不要只读首屏、不要按页分批。
- 用 `--json` 输出结构化 `candidates`（含 `platform: "boss"`、`geekId`、`baseInfo`、`expect`、`experience` 等），直接交给 `screen.mjs` 去重和按硬约束做卡片快筛；不要写 `parse_rec.mjs` 之类的文本解析脚本。

### BOSS 搜索页

- `--hide-viewed-14d` 对应平台「过滤近14天查看」筛选；页面没有该控件时 CLI 会报错，按失败处理，不静默忽略。
