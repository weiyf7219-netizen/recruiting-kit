# recruit-sourcing references —— 平台筛选器固定配置

> 本文件是 `skills/recruit-sourcing/SKILL.md` 第 3 节的细节参考；具体筛选值以确认计划的 `roles[].filters` 为准，按计划选中平台读取对应平台 reference。

## 3. 平台筛选器固定配置

> 本节是寻源筛选器配置的唯一事实源。Agent 不得凭记忆、页面残留或“上次配过”决定传不传；每次调用、每个关键词、每一页（包括第 1 页）都按本节完整传参。具体筛选值以确认计划的 `roles[].filters` 为准（默认来自岗位档案，本次可覆盖）。禁止依赖环境变量 `BOSS_SEARCH_CITY` 或页面上次的城市。CLI 升级导致参数变化时，先停下更新本节，再继续执行。

### 3.1 固定必带项（无例外）

| 入口 | 固定命令模板 | 岗位 | 城市 | 已看/已沟通 | 不传 |
|---|---|---|---|---|---|
| BOSS 推荐页 | `boss recommend "<BOSS岗位名>" --all [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d --json` | 位置参数必带，用 `BOSS岗位名`（没有则用 CONTEXT 岗位名） | 无 `--city`；读回后按 `workCity` 卡片层硬筛 | `--hide-viewed-14d`（平台「近期没有看过=近14天没有」+客户端未看过） | 薪资仅参考，不传不筛；专业等软条件 |
| BOSS 搜索页 | `boss search "<关键词>" --job "<BOSS岗位名>" --city "<workCity>" [--degree "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --hide-viewed-14d --page <N> --json` | `--job` 必带，禁止省略（省了会切不限职位） | `--city` 必带；仅 `workCity` 为 `不限/全国` 才省 | `--hide-viewed-14d`（平台过滤近14天查看） | 院校、专业、行业、公司等软条件 |
| 猎聘搜索页 | `liepin search "<关键词>" --city "<workCity>" [--job "<猎聘岗位名>"] [--degree "<filters.degree>"] [--experience "<filters.experience>"] [--active "<filters.active>"] [--age "<filters.age>"] --hide-viewed --hide-communicated team --page <N> --json` | `--job` 可选：有猎聘岗位名时传，运行时解析 `jobId`；不传则不限职位 | `--city` 必带（按现居住地过滤）；仅 `不限/全国` 才省 | `--hide-viewed --hide-communicated team` | 行业、公司等软条件；性别、期望城市等无筛选参数 |
| 智联搜索页 | `zhaopin search "<关键词>" --job "<智联岗位名>" --city "<workCity>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] --active "<filters.active 或 近3天>" --hide-communicated --json` | `--job` 工作流必带（岗位档案优先）；CLI 现在省略=不限职位，仅明确需要不限职位时省略 | `--city` 平台**期望工作地**筛选（非本地筛选），支持省/市/区、最多10项可逗号多选；仅 `不限/全国` 才省 | `--hide-communicated`（页面「未聊过」）；另有 `--hide-viewed` 等新参数可显式传 | 薪资仅参考，不传不筛；行业/职位/语言/院校/状态/性别等可按计划传平台参数；不存在的 flag |
| 智联翻页 | `zhaopin next --city "<workCity>" --hide-communicated --json` | 沿用上一页岗位和平台筛选，不重设 | 每页都传 `--city`；CLI 按传入城市重设平台期望工作地（不传则沿用当前平台条件） | `--hide-communicated` 只校验「未聊过」仍勾选；未勾选则停 | 不传已看/已聊假参数 |
| 51job 搜索页 | `job51 search "<关键词>" --city "<workCity>" [--edu "<filters.degree>"] [--exp "<filters.experience>"] [--age "<filters.age>"] [--active "<filters.active>"] [--gender "<filters.gender>"] --page <N> --json` | 固定用关键词搜索；`job51 search` 不支持 `--position`（需锁定职位直接用官方 `51job search --position`，无分页） | `--city` 是**期望工作地**，**必带**；仅 `不限/全国` 才省；支持逗号多城市，如 `广州,深圳` | 51job 无已看/已聊参数，靠 `seen.csv` | 不存在的 flag；无法精确映射字段本地筛 |

- **统一筛选配置**：执行任何平台都只看 `roles[].filters`，平台能力差异只体现在“哪些字段能传给该平台”（见 3.2/3.3），不按平台配置不同城市/活跃度。本轮跑哪些平台由计划顶层 `platforms` 决定；`platforms` 不是筛选字段，不能写进 `filters`。
- `<workCity>` 统一取 `roles[].filters.city`；缺城市时计划确认本身会报错，不得继续搜索。
- `<filters.active>` 统一取 `roles[].filters.active`；各平台非空/空值处理见 3.1 表；无法识别的值由 CLI 报错并列出可选值，不猜近似。
- `<BOSS岗位名>` 优先取岗位档案硬约束里的 `- BOSS岗位名：<完整名称>`（如 `高级软件工程师(J10375)`），没有就取 CONTEXT 岗位名。CLI 报岗位歧义/找不到时停下，把可选岗位交给用户确认，把确认后的完整名称写回岗位档案，不能省略 `--job` 切「不限职位」。
- `<智联岗位名>` 优先取岗位档案硬约束里的 `- 智联岗位名：<完整名称>`，没有就取 CONTEXT 岗位名。智联 `--job` 报错或找不到时按同上处理，不能省略 `--job`。
- 上述固定参数每页重复传齐；智联首轮用 `search` 传齐所有参数（学历、经验、年龄、活跃度、过滤已聊），后续页用 `next` 沿用平台筛选并每页带 `--city` 和 `--hide-communicated`。

### 3.2 岗位硬门槛值固定映射

只传确认计划 `roles[].filters` 里当前平台支持且非空的项；`filters` 默认值来自岗位档案硬约束，用户本次覆盖的以覆盖值为准；没写或平台不支持就一律不传，不能执行中途临时加软条件。岗位档案模板推荐写 `- 工作城市：深圳`、`- BOSS岗位名：...`、`- 智联岗位名：...`、`- 51job岗位名：...`（可选）、`- 学历要求：...`、`- 经验要求：...`、`- 年龄要求：...`、`- 性别要求：...`、`- 薪资带宽：...`（仅参考，不进入 filters）；其余字段若写明，按下表翻译：

**筛选值由各平台 CLI 统一归一化**：Agent 直接把确认计划 `roles[].filters` 的原值传给平台 CLI（`--degree`/`--exp`/`--age`/`--active`/`--edu`/`--experience` 等），不要手工为平台改写计划值；各字段映射见下表，仍兼容显式 `--exp-range`/`--age-range`/`--exp-custom`/`--age-custom` 高级用法；无法识别的值由 CLI 报错并列出平台可选值。**智联搜索必须按计划 `filters` 配置全部支持的硬条件**：学历（`--edu`）、经验（`--exp`）、年龄（`--age`）、活跃度（`--active`），并固定附加过滤已聊（`--hide-communicated`，页面「未聊过」）；`--job`、`--city` 仍为必带搜索条件。薪资仅作参考，不传平台、不本地硬筛；`--gender`/`--status`/`--job-type`/`--industry`/`--language` 等平台参数可按计划或需要追加；51job 学校性质计划写法也会自动转官方枚举。

**BOSS 推荐页同样必须按确认计划 `filters` 的硬条件配置平台筛选器**：按 3.1 表传 `--degree`/`--exp`/`--age`/`--active`/`--gender` 和固定 `--hide-viewed-14d`（只传非空项），CLI 会打开推荐页「筛选」面板、清除旧筛选、设置后点击确定；支持映射：`本科及以上`→本科+硕士+博士、`3年及以上`→3-5年+5-10年+10年以上、`40岁及以下`→年龄滑块 16-40、`近30日活跃`→本月活跃、`性别要求：女`→性别选「女」。薪资仅作参考，不传平台、不本地硬筛；不得只传 `--hide-viewed-14d` 漏配学历/经验/年龄/活跃度。

| 岗位档案写死项 | BOSS 搜索 | 猎聘搜索 | 智联搜索 | 51job 搜索 |
|---|---|---|---|---|
| `工作城市：深圳` | `--city 深圳` | `--city 深圳`（现居地；输出 `want_city` 另看） | `--city 深圳`（平台期望工作地；支持省/市/区、逗号多城市） | `--city 深圳`（期望工作地，必填；支持逗号多城市） |
| `学历要求：本科及以上` | `--degree 本科及以上` | `--degree 本科及以上`（CLI→本科） | `--edu 本科及以上` | `--edu 本科及以上` |
| `学历要求：硕士及以上` | `--degree 硕士及以上` | `--degree 硕士及以上`（CLI→硕士） | `--edu 硕士及以上` | `--edu 硕士及以上` |
| `学历要求：博士` | `--degree 博士` | `--degree 博士` | `--edu 博士` | `--edu 博士` |
| `学历要求：大专及以上` | `--degree 大专及以上`（CLI→`--degree-range 大专-博士`） | `--degree 大专及以上`（CLI→大专） | `--edu 大专及以上` | `--edu 大专及以上` |
| `经验要求：1-3年 / 3-5年 / 5-10年` | 原值 `--exp` | 原值 `--experience` | 原值 `--exp`（预设） | 原值 `--exp`（预设） |
| `经验要求：3年及以上` | 原值 `--exp`（CLI→`--exp-range "3-10+"`） | 原值 `--experience`（无精确档位，CLI 自动跳过并提示本地筛） | 原值 `--exp`（CLI→`--exp-custom "3-不限"`） | 原值 `--exp`（无精确档位，CLI 自动跳过并提示本地筛） |
| `经验要求：10年以上` | 原值 `--exp`（CLI→`--exp-range "10-10+"`） | 原值 `--experience`（→10年以上） | 原值 `--exp`（CLI→`--exp-custom "10-不限"`） | 原值 `--exp`（CLI→10年及以上） |
| `经验要求：3-8年` 这类自定义区间 | 原值 `--exp`（CLI→`--exp-range "3-8"`） | 原值 `--experience`（无精确档位，自动跳过并本地筛） | 原值 `--exp`（CLI→`--exp-custom "3-8"`） | 原值 `--exp`（无精确档位，自动跳过并本地筛） |
| `年龄要求：20-35` | 原值 `--age`（CLI→`--age-range "20-35"`） | 原值 `--age`（CLI→`20,35`） | 原值 `--age`（CLI→`--age-custom "20,35"`） | 原值 `--age`（无精确档位，自动跳过并本地筛） |
| `年龄要求：40岁及以下` | 原值 `--age`（CLI→`--age-range "16-40"`） | 原值 `--age`（CLI→`16,40`） | 原值 `--age`（CLI→`--age-custom "不限,40"`） | 原值 `--age`（无精确档位，自动跳过并本地筛） |
| `性别要求：女` | 原值 `--gender`（不限/男/女） | 无筛选参数，本地筛 | 无筛选参数，本地筛 | 原值 `--gender`（不限/男/女） |
| `薪资带宽：...` | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 | 仅记录参考，不传不筛 |
| `filters.active`（仅本次计划覆盖） | 原值 `--active`（`30天内活跃`→近一个月活跃；为空不传） | 原值 `--active`（`30天内活跃`/`近30日活跃`/`近一个月活跃`→`04`；为空不传） | 原值 `--active`（或空时默认近3天；`30天内活跃`→近1个月） | 原值 `--active`（`30天内活跃`→近1个月；为空不传） |


- **无法精确表达时的处理**：智联开放区间必须传自定义区间；猎聘/51job 无法精确表达的计划值由 CLI 跳过（猎聘 `meta.ignored`）并转本地硬筛，不传近似档位。


### 3.3 固定降级规则

1. 计划 `filters` 没写学历/经验/年龄/性别/活跃度 → 该参数不传；不要因为“可能更准”临时补。计划里显式覆盖的值必须生效，不能退回岗位档案默认值。
2. 平台没有对应筛选能力（猎聘/智联无性别筛选、猎聘无期望城市筛选、智联无已看筛选（学历/经验/年龄/活跃度/过滤已聊均支持，开放区间用自定义区间）、51job 无已看/已聊筛选、51job/猎聘无法精确对应的自定义区间/档位）→ 不编造参数、不报错退出整轮；继续用卡片可见字段和详情硬筛，无法确认就进详情，详情仍无法确认按证据不足判 `初筛不合适` 并在日志/摘要写明。
3. 计划/岗位档案写的是平台枚举不支持的写法（如自定义区间遇到猎聘固定档，或 `active` 文案不在 BOSS / 智联 / 51job 下拉里）→ 平台参数不传，转本地核对/记录；如果是本次必改的 `active` 覆盖，CLI 报错列出可选值后停下把可选值给用户确认，不猜近似值。
4. 某平台城市联想不接受计划里的写法（如省级「广东」）→ 只停止该平台本轮，把可选城市/选项给用户，让用户改为具体城市或拆分多城市搜索；其他平台仍用同一个 `filters.city` 继续或重试，不得静默退回全国或默认值。
5. 平台/入口无城市参数（BOSS 推荐页）→ 读回后按 `roles[].filters.city` 强制筛卡片；无法确认城市进详情，详情仍无法确认按证据不足判 `初筛不合适`。
6. 城市、岗位下拉、过滤已看/已沟通/智联过滤已聊这些必带项若 CLI 报错 → 停止该平台本轮，不跳过必带参数静默降级；在日志写失败原因并转人工。

