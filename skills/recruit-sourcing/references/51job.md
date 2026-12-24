# recruit-sourcing references —— 51job

> 固定命令和筛选配置见 `references/platform-filters.md` 第 3.1/3.2 节；本文件补充 51job 平台读取细节。

### 51job 搜索页（官方 51job-cli + job51 包装）

- 搜索命令：`job51 search "<关键词>" --city "<工作城市>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --page <N> --json`。每次调用会先重置页面筛选与职位范围，再写入本次筛选并触发搜索；从页面 Vue 数据读取完整一页（50 条；最后一页按实际）。page 1 与 page N 输出同一结构，均含 `platform`/`platformCandidateId`（稳定简历 ID `userid`）/`resumeId`/`education`/`work` 等字段。
- **按目标翻页**：从 `--page 1` 开始逐页调用，直到该岗该平台目标打满或平台无更多结果；每页结果可直接交付 `filter.mjs` 去重（`job51 search ... --json` 的 `hits` 已被 `filter.mjs` 接受，卡带有 `platform` 与 `platformCandidateId`，走强主键）。
- `--city` 取自确认计划的 `filters.city`，是**期望工作地**，**必传**（为 `不限/全国` 才省略并写明原因）；支持逗号多城市（如 `--city "广州,深圳"`）。`--residence` 是居住地，默认不传。
- `job51 search` 不支持 `--position`；确需按已发布职位锁定，直接用官方 `51job search --position "<51job岗位名>" --json`（无分页）。
- 当前官方 CLI 的 13 维筛选里**没有我已看/我已聊参数**；不传已看/已聊假参数，靠 `seen.csv` 去重，本地硬筛/记录。
- `--edu` / `--exp` / `--age` / `--active` / `--gender` / `--school` 直接传计划原值：包装层自动归一化为官方枚举（`本科`→`本科及以上`、`博士`→页面学历区间、`10年以上`→`10年及以上`、`45岁以上`→`45岁及以上`、`30天内活跃`/`近一个月活跃`→`近1个月`、`一周内活跃`→`近1周`）；`3年及以上`、`3-8年`、`40岁及以下` 等无法精确表达的值自动不传并在 stderr 提示本地硬筛；无法识别的值 CLI 报错并列出页面可选值；计划没写就不传。`--active` 页面只有 `近1周/近2周/近1个月/近2个月/近6个月/近1年/1年及以上`，未传时平台默认按 `近1年` 筛选（输出 `appliedFilters.active` 会标明）。薪资仅作参考，不传 `--salary`、不本地硬筛。
- 输出 `warnings` / `appliedFilters`；筛选未生效或参数无法解析时 CLI 非 0 退出，不要只看 success 继续。


