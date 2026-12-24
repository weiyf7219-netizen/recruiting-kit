# recruit-sourcing references —— BOSS

> 固定命令和筛选配置见 `references/platform-filters.md` 第 3.1/3.2 节；本文件补充 BOSS 平台读取细节。

### BOSS 推荐页

```bash
boss recommend "<BOSS岗位名>" --all [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d
```

- 按 3.1/3.2 固定配置：`--degree` / `--exp` / `--age` / `--active` / `--gender` 会配置推荐页「筛选」面板（清除旧筛选后设置并确定）；`--hide-viewed-14d` 设置平台「近期没有看过=近14天没有」并保留客户端未看过过滤。
- 常见计划值由 CLI 映射：`本科及以上` 展开为 本科+硕士+博士；`3年及以上` 展开为 3-5年+5-10年+10年以上；`40岁及以下` 设为年龄滑块 16-40；`近30日活跃` 映射为 `本月活跃`（也支持平台原生选项：在校/应届、1-3年、3-5年、5-10年、10年以上、今日活跃、3日内活跃、本周活跃、本月活跃等）。
- 推荐页筛选面板支持性别（不限/男/女，`--gender`），没有城市和薪资筛选字段；`--city` 不传，去重后按 `workCity` 卡片层硬筛；薪资仅作参考，不传不筛。
- 一次性滚完推荐列表（以平台末页为准，不设 300 人上限）；不要只读首屏、不要按页分批。
- 把返回文本整理成 `cards` 数组（每项保留 `platform: "boss"`、姓名、序号/稳定 ID、岗位、公司等可见字段），交给 `filter.mjs` 去重；去重后的新卡片按硬约束筛。

### BOSS 搜索页

```bash
boss search "<关键词>" --job "<BOSS岗位名>" --city "<工作城市>" [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d --page 1 --json
# 继续 --page 2 ... 直到该岗目标打满或平台无更多结果；每页都带相同参数，输出后做去重合并
```

- `--job` 和 `--city` 是必带项，不省略；计划 `filters.city` 为 `不限/全国` 时才省 `--city`。
- `--degree` / `--exp` / `--age` / `--active` 直接传计划 `roles[].filters` 的生效值：有值就传，为空不传；CLI 自动识别计划写法（`3年及以上` → `3-10+`、`40岁及以下` → `16-40`、`30天内活跃` → `近一个月活跃`），也可显式传 `--exp-range` / `--age-range`；平台无法识别的写法 CLI 会报错并列出可选值，不猜近似。
- `--gender` 直接传计划 `filters.gender` 原值（`不限`/`男`/`女`/`男性`/`女性`；为空不传）。
- 薪资仅作参考，不传 `--salary`、不本地硬筛。
- `--hide-viewed-14d` 对应平台「过滤近14天查看」筛选；页面没有该控件时 CLI 会报错，按失败处理，不静默忽略。

