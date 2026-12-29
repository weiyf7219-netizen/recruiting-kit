# recruit-sourcing references —— 51job

> 固定命令和筛选配置见 `references/platform-filters.md` 第 3.1/3.2 节；本文件补充 51job 平台读取细节。

### 51job 搜索页（官方 51job-cli + job51 包装）

- 搜索命令：`job51 search "<关键词>" --city "<工作城市>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --page <N> --json`。每次调用会先重置页面筛选与职位范围，再写入本次筛选并触发搜索；从页面 Vue 数据读取完整一页（50 条；最后一页按实际）。page 1 与 page N 输出同一结构，均含 `platform`/`platformCandidateId`（稳定简历 ID `userid`）/`resumeId`/`education`/`work` 等字段。
- **按目标翻页**：从 `--page 1` 开始逐页调用（也可用 `--pages N` 一次读 N 页，页间由 CLI 本地节流 20–35s/次），直到该岗该平台目标打满或平台无更多结果；每页结果可直接交付 `screen.mjs` 去重（`job51 search ... --json` 的 `hits` 已被 `screen.mjs` 接受，卡带有 `platform` 与 `platformCandidateId`，走强主键）。
- `--city` 取自确认计划的 `filters.city`，是**期望工作地**，**必传**（为 `不限/全国` 才省略并写明原因）；支持逗号多城市（如 `--city "广州,深圳"`）。`--residence` 是居住地，默认不传。
- `job51 search` 不支持 `--position`；确需按已发布职位锁定，直接用官方 `51job search --position "<51job岗位名>" --json`（无分页）。
- 当前官方 CLI 的 13 维筛选里**没有我已看/我已聊参数**；不传已看/已聊假参数，靠 `seen.csv` 去重，本地硬筛/记录。
- `--edu` / `--exp` / `--age` / `--active` / `--gender` / `--school` 直接传计划原值：包装层自动归一化为官方枚举（`本科`→`本科及以上`、`博士`→页面学历区间、`10年以上`→`10年及以上`、`45岁以上`→`45岁及以上`、`30天内活跃`/`近一个月活跃`→`近1个月`、`一周内活跃`→`近1周`）；`3年及以上`、`3-8年`、`40岁及以下` 等无法精确表达的值自动不传并在 stderr 提示本地硬筛；无法识别的值 CLI 报错并列出页面可选值；计划没写就不传。`--active` 页面只有 `近1周/近2周/近1个月/近2个月/近6个月/近1年/1年及以上`，未传时平台默认按 `近1年` 筛选（输出 `appliedFilters.active` 会标明）。薪资仅作参考，不传 `--salary`、不本地硬筛。
- 输出 `warnings` / `appliedFilters`；筛选未生效或参数无法解析时 CLI 非 0 退出，不要只看 success 继续。
- **读详情（只读）**：用 `job51 inspect --resume-id "<简历ID>" --json`（打开搜索详情页回读在线简历文本；只读不耗点数，不要传 `--hi`，不要用 `talent-detail` 查搜索池）；连续读多份用 `job51 inspect --resume-ids-file "<ids.txt>" --out-dir "<dir>" --json`（每行一个简历 ID，逐份本地节流，已有文件自动跳过），核对姓名、经历、学历和命中证据后再判初筛。
- **详情与合格动作（不跳聊天页）**：初筛合格先用 `job51 detail-action --resume-id "<简历ID>" --job-id "<前程岗位ID>" --name "<姓名片段>" --greet --out "<简历路径>.pdf" --confirm --json`。`--greet` 默认 dry-run（不带 `--confirm` 时只读按钮状态，不点击、不导出）；实际打招呼必须显式加 `--confirm` 才点击详情页「立即Hi聊」（对应 `CONTEXT.md` 第六节已授权的自动打招呼）；`--job-id` 用 `51job search --position "<前程岗位名>" --json` 按岗位名定位（同名岗位有多个 jobId 时停并列出可选值，也可直接用当前详情 URL 已带的 jobId）；`--name` 必须匹配详情页姓名，不匹配直接停止。成功判定为返回 `greet.verified:true`（详情页按钮离开「立即Hi聊」变为「继续聊」/ ischat=1）；确认成功后在同一详情页用 CDP `Page.printToPDF` 导出 PDF（同详情页三点菜单「打印」→ 打印到本地），不调用 `openChat`、不切聊天页。若返回 `partial:true`（招呼已确认但导出失败），不得重复打招呼，只重跑导出。打招呼未确认/风控熔断时记 `待人工核实`，不下载、不推北森、不重复打招呼；寻源不使用官方 `51job greet`（姓名+岗位定位会跳沟通页）、也不使用 `job51 resume` / `attach-chat` / `attach-detail`（那是收件取件命令）。`job51 print-resume` 保留用于只导出 PDF / 兼容旧流程。


