# recruit-sourcing references —— 猎聘

> 固定命令和筛选配置见 `references/platform-filters.md` 第 3.1/3.2 节；本文件补充猎聘平台读取细节。

### 猎聘搜索页

```bash
liepin search "<关键词>" --city "<工作城市>" [--job "<猎聘岗位名>"] [--degree "<filters.degree>"] [--experience "<filters.experience>"] [--active "<filters.active>"] [--age "<filters.age>"] --hide-viewed --hide-communicated team --page 1 --json
# 继续 --page 2 ... 直到该岗目标打满或平台无更多结果；每页都带相同参数
```

- `--city` 取自本岗计划的 `filters.city`，按候选人**现居住地**过滤（不等于期望城市；输出另含 `want_city`）；为 `不限/全国` 才省略并写明原因。
- `--hide-viewed`：隐藏已查看；`--hide-communicated team`：隐藏我和同事已沟通（过滤已沟通；若只需隐藏本人已沟通才用 `me`，默认用 `team`）。
- CLI 会自动处理 `/search` 跳转到 `/ai-search` 的情况，并点击页面「普通搜索」页签切回 `/search`；找不到入口或切换失败会报错停止，不会停留在 AI 搜索页继续搜。
- `--degree` / `--experience` / `--active` / `--age` 直接传计划原值：CLI 自动归一化（`本科及以上`→`本科`、`30天内活跃`→`04`、`20-35`/`40岁及以下`→平台年龄区间、固定经验档位原样透传）；猎聘只有固定档位，`3年及以上`、`3-8年` 等无法精确表达的经验区间会自动跳过并在 stderr/`meta.ignored` 提示，由本地硬筛；计划没写就不传。薪资仅作参考，不传不筛。
- 计划里的 `filters.active` 猎聘搜索传 `--active "<filters.active>"`（非空时），不再本地硬筛活跃度；平台设置失败/报错时停下并记录。
- `--job` 可选：传猎聘已发布职位名时运行时解析 `jobId`/`pubJobTitle`；不传则保持不限职位。
- `--school-kind` / `--edu-tz` 可选：岗位明确院校/统招要求时显式传入（`985`/`211`/`双一流`/`海外留学`；`统招本科`/`统招硕士`/`统招博士`/`统招大专`）；未传则不筛。
- 参数固定按 3.1/3.2；如 CLI 升级导致参数变化，先更新 3.1 再执行。
- **打招呼成功判定**：`liepin greet` 默认走平台预设招呼，接口成功返回 `success:true`、`opened_new_chat:true`；预设招呼正文无法可靠核验，因此 `confirmed:false` 是正常现象，不重发、不重试；若传自定义 `--message`，才以 `confirmed:true` 核验我方正文。
- **搜索页不被打断**：当前页面已在 `lpt.liepin.com` 时，`greet` / `joblist` / `chatlist` / `chatmsg` / `chatmark` / `recommend` 不再先导航到 `/recommend` 或 `/job/manager`，直接在当前同源页调接口；`resume-download` 在临时标签页打开简历详情并 `printToPDF`，导出后关闭临时页，不离开搜索页。`liepin resume`（JSON 详情）本来就不导航。

