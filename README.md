# recruiting-kit

一套轻量、半自动的招聘工作流：**5 个 skill + 一组确定性小脚本 + 一个干净的工作区模板**。
本套工具独立于旧的 Viy `recruiting-copilot` 体系，平台操作通过下面四个独立 CLI 仓库完成。

## 整套工具与 GitHub 仓库

| 组件 | GitHub 仓库 | 作用 |
|---|---|---|
| `recruiting-kit` | `https://github.com/weiyf7219-netizen/recruiting-kit` | 本仓库：skills、tools、工作区模板、使用说明 |
| `boss-cli` | `https://github.com/weiyf7219-netizen/boss-cli` | BOSS 直聘 CLI（fork），寻源/收件/约面等平台动作 |
| `liepin-cli` | `https://github.com/weiyf7219-netizen/liepin-cli` | 猎聘 CLI（fork），寻源/收件等平台动作 |
| `recruiting-cli` | `https://github.com/weiyf7219-netizen/recruiting-cli` | 前程（job51）、智联（zhaopin）、北森（beisen）CLI |

> 旧的 `weiyf7219-netizen/recruiting-copilot`（Viy 原体系）仅作为参考保留，不是本套工具的依赖。

推荐的本地目录：

```text
recruiting-suite/
├── recruiting-kit/                 # 本仓库
├── clis/
│   ├── boss-cli/                   # 独立 git 仓库
│   ├── liepin-cli/                 # 独立 git 仓库
│   └── recruiting-cli/             # 独立 git 仓库
└── workspaces/                     # 真实招聘工作区，本地私有，不进 git
```

## 设计目标

- **半自动**：读取、初筛、写本地台账自动做；**收件初筛通过后按 `CONTEXT.md` 第六节规则自动执行对外动作**（BOSS 发话术；猎聘/前程索要简历或邀投递；猎聘/前程已投递、智联通过后下载简历推北森）；**寻源初筛合格后同样自动执行**（BOSS 推荐页打招呼、BOSS 搜索页收藏、猎聘/智联/前程搜索页打招呼→下载简历→推北森）；其余未覆盖的对外动作仍先给用户看名单和话术，确认后再发。
- **寻源前先确认任务**：每次寻源先生成草案（岗位 + 每岗提取的 3 个关键词 + 本轮平台选择 + 工作城市 + 本次筛选），你在对话里勾选/修改，确认后才开始；每批最多 5 个岗位，每岗 1–3 个词，平台默认全选（BOSS/猎聘/智联/前程）也可只选部分；未选平台不调用。默认建议按优先级和冷日志日期排序，人工改词只对本次生效。每岗 `workCity` 和本次筛选值从岗位档案硬约束解析，也可在确认计划时临时覆盖 `city / degree / experience / age / gender / active`（薪资只作岗位参考信息，不进入 filters，不传平台、不做本地硬筛）（日常主要调整城市和活跃度；一套 `filters` 统一应用到所有平台，各平台按自身能力取支持的参数，不做平台级单独配置），只对本次计划生效，不改岗位档案；各平台搜索 CLI 会把计划写法自动归一化为平台参数，平台无法精确表达时自动跳过并提示本地硬筛；所有平台搜索强制带 `--city`（51job 不传会搜全国）。平台筛选器固定配置、硬门槛映射和降级规则统一写在 `skills/recruit-sourcing/SKILL.md` 第 3 节，Agent 不临场改配。每轮每岗：BOSS 推荐页一次性滚完推荐列表（以平台末页为准，不设 300 人上限，固定带 `--hide-viewed-14d`，并按计划传 `--degree` / `--exp` / `--age` / `--active` / `--gender` 配置平台筛选器）；搜索页每词每平台至少看 5 页（平台无分页参数时按实际读取并在日志写明），BOSS 搜索带 `--hide-viewed-14d`；猎聘带 `--hide-viewed --hide-communicated team` 过滤已看/已沟通并自动切到普通搜索；智联带 `--hide-communicated`（页面「未聊过」）过滤已聊，读到的全部去重新卡都要逐张做卡片层评估（不设每词人数上限），每张写入 seen 的卡必须带结论（card_skip+原因码 或 pass_to_detail），未看过卡片的不得写进 seen，合格者全部按平台动作执行。
- **BOSS 蓝领自动约面（可选，默认关闭）**：BOSS-only 的收件子流程，需 `CONTEXT.md` 开关 + `roles/boss-invite-policy.yaml` 同时启用且岗位命中白名单；`boss-cli` 已提供 `doctor/status/send`，真机弹窗入口、7 个表单字段、提交后痕迹回读和固定通知发送已接入。
- **一个岗位一个档案**：`roles/<slug>.md` 是唯一岗位标准；`## 当前搜索词卡片` 是唯一关键词来源，统一规则写在 `skills/recruit-sourcing/SKILL.md`，不做岗位级 YAML。
- **台账和去重不手改**：`tools/ledger.mjs`、`tools/filter.mjs`、`tools/record.mjs` 负责确定性写入。

## 目录

```text
recruiting-kit/
├── skills/
│   ├── recruit-init/            # 初始化工作区
│   ├── recruit-grill/           # 梳理岗位需求
│   ├── recruit-inbox/           # 处理今天的收件
│   ├── recruit-sourcing/        # 分批主动寻源
│   └── market-talent-mapping/   # 按目标公司定向挖人（轻量）
├── tools/
│   ├── init-workspace.mjs       # 创建工作区（复制模板/skills/tools）
│   ├── sync-workspace.mjs       # 检查/同步 kit 与工作区的 skills、tools 及模板文件差异
│   ├── roles.mjs                # 岗位表读取/新增/改状态/校验
│   ├── role-context.mjs         # 取单个岗位的紧凑上下文
│   ├── sourcing-plan.mjs        # 寻源前计划草案/确认/保存
│   ├── sourcing-queue.mjs       # 自动建议队列（供计划草案排序）
│   ├── ledger.mjs               # 台账标准状态/查重/写入
│   ├── filter.mjs               # 用 seen 过滤候选人卡片
│   ├── record.mjs               # 把有结论的卡片登记到 seen（必须带 verdict/reason）
│   └── seen.mjs / role-model.mjs / lib.mjs
├── templates/workspace/         # 工作区模板
├── tests/                       # 冒烟与规则测试
└── package.json
```

## 第一次使用（从零安装）

### 1. 前置条件

- Node.js **22 或更高版本**（`node -v`）
- 本机 Chrome / Edge，以及可正常扫码登录的平台账号
- Git、npm

### 2. 获取四个仓库

把一个工作目录作为整套工具的根目录，例如 `recruiting-suite`：

```bash
mkdir -p recruiting-suite/clis
cd recruiting-suite
git clone https://github.com/weiyf7219-netizen/recruiting-kit.git
git clone -b dev https://github.com/weiyf7219-netizen/boss-cli.git clis/boss-cli
git clone -b dev https://github.com/weiyf7219-netizen/liepin-cli.git clis/liepin-cli
git clone https://github.com/weiyf7219-netizen/recruiting-cli.git clis/recruiting-cli
```

> `boss-cli` 和 `liepin-cli` 的新功能在 `dev` 分支，必须显式加 `-b dev`；直接 clone 默认分支会拿到不含这些新功能的旧 `main`。

### 3. 安装和链接 CLI

BOSS / 猎聘使用本地子目录源码（`dist/` 已在仓库中，构建后通过 `npm link` 提供 `boss` / `liepin` 命令）：

```bash
cd clis/boss-cli
npm install
npm run build
npm link

cd ../liepin-cli
npm install
npm run build
npm link

cd ../..
```

前程官方搜索 CLI（独立 npm 包，`job51` 扩展通过它调用前程搜索）：

```bash
npm install -g 51job-cli@0.1.2
51job --version
```

`recruiting-cli` 里的智联、前程扩展、北森不需要额外构建，但 skill 里的命令是 `zhaopin` / `job51`，需要 link 到 PATH：

```bash
cd clis/recruiting-cli/zhaopin
npm link

cd ../job51
npm link

cd ../../..
```

也可以不 link，直接用 Node 调用：

```bash
node clis/recruiting-cli/zhaopin/bin/zhaopin.mjs --help
node clis/recruiting-cli/job51/bin/job51.mjs --help
node clis/recruiting-cli/beisen/bin/beisen.mjs --help
```

### 4. 登录平台（只用到的平台执行）

```bash
boss login
liepin login
51job login
node clis/recruiting-cli/zhaopin/bin/zhaopin.mjs login
```

北森：把 `clis/recruiting-cli/beisen/config.example.json` 复制为工作区里的 `config/beisen.json` 并填 `appKey` / `appSecret`（`history` / `outbox` / `tokenCache` 指向工作区 `runtime/beisen/`）；所有 beisen 命令带 `--config "<workspace>/config/beisen.json"`。不用北森可跳过。

登录/扫码都是人工步骤；登录态保存在本机用户目录，不进入任何仓库。

### 5. 初始化真实招聘工作区

在 `recruiting-suite` 根目录执行（路径按自己的实际位置调整）：

```bash
node recruiting-kit/tools/init-workspace.mjs --workspace "C:/Users/Administrator/Desktop/new/recruiting-suite/workspaces/my-recruiting"
```

之后打开这个工作区，对 Agent 说：

- 「梳理新岗位」
- 「处理今天的收件」
- 「寻源下一批」
- 「按目标公司盘点 XX 岗」

第一次使用前建议按 `skills/recruit-init/SKILL.md` 检查 CLI、登记岗位、填写岗位档案（必须有 `- 工作城市：...` 和「当前搜索词卡片」），然后运行：

```bash
node tools/roles.mjs validate --workspace .
node tools/sourcing-plan.mjs draft --workspace .
```

工作区的 `skills/`、`tools/` 以及 `AGENTS.md`、`roles/_role-template.md`、`roles/_sourcing-log-template.md` 是从 kit 复制的副本（`CONTEXT.md` 因含工作区自己的规则与岗位表，不同步）。后续以 kit 为唯一源：改完 kit 后用下面的命令同步（默认只报告差异，加 `--apply` 才覆盖工作区副本；不会删除工作区里多出的文件）：

```bash
node recruiting-kit/tools/sync-workspace.mjs --workspace "C:/Users/Administrator/Desktop/new/recruiting-suite/workspaces/my-recruiting"
node recruiting-kit/tools/sync-workspace.mjs --workspace "C:/Users/Administrator/Desktop/new/recruiting-suite/workspaces/my-recruiting" --apply
```

### 6. 不要提交到 Git 的内容

- `recruiting-suite/workspaces/` 里的真实工作区（`CONTEXT.md`、岗位档案、台账、简历路径、日志）
- `data/ledger.csv`、`data/seen.csv` 里的真实候选人数据
- `.browser-profile/`、各平台登录 profile、cookie、token
- `.tmp/`、`.test-tmp/`、`node_modules/`
- 北森 `config/beisen.json` 等凭据（含 appKey/appSecret）

## 日常工作区结构

```text
<workspace>/
├── AGENTS.md                         # AI 协作约定与红线
├── CONTEXT.md                        # 当前规则、六列岗位表、写操作授权
├── docs/CHANGELOG.md                 # 冷日志
├── roles/<slug>.md                   # 岗位对内档案 + 搜索词卡
├── roles/<slug>-sourcing-log.md      # 逐轮寻源冷日志
├── roles/boss-invite-policy.yaml     # BOSS 蓝领自动约面策略（默认关闭）
├── config/beisen.json                # 北森凭据与运行时路径（appKey/appSecret 待填）
├── data/ledger.csv                   # 候选人台账（9+5 列）
├── data/seen.csv                     # 已看卡片去重表（90 天窗口）
├── skills/                           # 从 kit 复制
├── tools/                            # 从 kit 复制
├── runtime/reports/                  # 每轮摘要、mapping 报告、backups
├── runtime/plans/                    # 确认后的寻源计划 JSON
└── runtime/beisen/                   # 北森 token 缓存 / outbox / 推送历史
```

## 平台支持

平台动作通过上面的独立 CLI 完成；本仓库只负责流程、筛选规则、台账和去重：

- BOSS：`boss-cli`（寻源：推荐页筛合格后自动打招呼、不收藏，搜索页只自动收藏；收件初筛通过且未发过话术时自动发固定话术；蓝领自动约面为默认关闭的可选收件子流程；`recommend` 已支持配置推荐页平台筛选器）
- 猎聘：`liepin-cli`（收件初筛通过：未发过消息且未投递→自动索要简历，已投递→下载简历推北森；寻源搜索页筛合格后自动打招呼→下载简历→推北森（寻源不索要简历）；搜索固定带 `--hide-viewed --hide-communicated team`）
- 前程：官方 `51job-cli` 提供 13 维筛选和登录态（`--city` 是**期望工作地**，支持逗号多城市如 `广州,深圳`；支持 `--active` 活跃度，0.1.2 没有已看/已聊筛选）；`recruiting-cli/job51` 包装 `job51 search ... --page N` 补充分页，并把计划写法自动归一化为官方枚举；无法精确表达的经验/年龄区间自动跳过并提示本地硬筛；另提供人才沟通收件/附件/邀投递；寻源搜索页筛合格后自动打招呼（官方 `51job greet`）→下载简历→推北森；收件初筛通过：未发过消息且未投递→自动邀投递，已投递→下载简历推北森。
- 智联：`recruiting-cli/zhaopin`；`search` + `next` 已改为搜索页 Vuex 直控并校验 `/api/talent/search/list` 请求回显，支持平台全部筛选项：期望工作地/现居住地/户口、学历（含自定义）、经验（含无经验/在校应届/毕业年份/自定义）、年龄/自定义、活跃度、性别、求职状态、薪资离散档位（CLI 支持，但寻源不传、仅作参考）、院校、期望/从事职位、期望/从事行业、语言能力、人才类型/照片/简历语言/跳槽频率、未聊过/未看过/近一段工作相关/未获取号码/同事未沟通、排序、高级搜索（职位/公司/学校/专业）以及页码/每页条数/跨页采集；`--job` 省略=不限职位；寻源固定附加 `--hide-communicated`（页面「未聊过」），`--city` 现为平台期望工作地筛选（支持省/市/区、逗号多城市）；默认活跃度 `近3天`；寻源搜索页筛合格后自动打招呼→下载简历→推北森；收件初筛通过→自动下载简历推北森。
- 北森：`recruiting-cli/beisen`（开放平台推送/校验；写操作默认 dry-run，需显式 `--confirm`）
- 其他平台没有对应 CLI 时跳过并如实说明

## 测试

```bash
node --test tests/
```

测试会在 `recruiting-kit/.test-tmp/` 下创建临时工作区并在结束后清理，不会写系统临时目录。

## 不在本版范围

- 看板 UI、形式化验证、旧 `recruit-daily`、非 BOSS/批量自动约面、自动回复、24×7 无人值守 daemon
- 北森推送的真实工作流接入（台账保留 `beisen_sync_id` / `beisen_pushed_at` 字段）
- 前程「我已看/我已聊」搜索筛选参数（官方 CLI 当前没有对应参数）
