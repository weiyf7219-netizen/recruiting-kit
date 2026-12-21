---
name: recruit-init
description: >
  初始化招聘工作区：创建目录骨架、复制 skills 与 tools、检查平台 CLI 和登录情况、登记岗位。
  当用户说"初始化招聘工作区"、"帮我搭招聘环境"、"第一次用这套招聘工具"时使用。
---

# recruit-init —— 初始化招聘工作区

首次使用时跑一次。用一个独立文件夹作为招聘工作区，之后所有岗位、台账、日志都在里面。

## 1. 创建/修复工作区

在 `recruiting-kit` 目录执行（`<workspace>` 换成用户要的工作区路径）：

```bash
node tools/init-workspace.mjs --workspace "<workspace>"
```

脚本会创建目录、复制工作区模板、`skills/` 和 `tools/`。**已存在的文件不会覆盖**，所以已有工作区也能用来补缺。若是在别处执行，可加 `--source "<recruiting-kit路径>"`。

建好后检查这些文件/目录是否存在：

```text
<workspace>/
├── AGENTS.md
├── CONTEXT.md
├── docs/CHANGELOG.md
├── roles/_role-template.md、_sourcing-log-template.md
├── roles/boss-invite-policy.yaml（默认关闭的 BOSS 蓝领自动约面策略）
├── config/beisen.json（北森凭据 + 运行时路径，appKey/appSecret 待填）
├── data/ledger.csv、data/seen.csv
├── skills/（5 个 skill）
├── tools/（确定性脚本）
└── runtime/reports/ + runtime/plans/ + runtime/beisen/
```

## 2. 检查平台工具（失败不阻塞建工作区）

```bash
node --version
boss help
liepin --version
51job --version
job51 --help
zhaopin --help
```

- 需要 Node.js 22 或更高版本。
- 没有 `boss` / `liepin` / `51job` / `job51` / `zhaopin` 命令、没有登录，或者本机没有 Chrome/Edge：记下来告诉用户，继续建工作区；不要把建工作区卡在这里。
- 提醒用户各跑一次 `boss login`、`liepin login`、`51job login`、`zhaopin login` 扫码登录（这是人工步骤；只用到的平台才需要）。
- 北森无需登录：CLI 在 `<套件根>/clis/recruiting-cli/beisen/bin/beisen.mjs`，凭据填在工作区 `config/beisen.json`（`appKey`/`appSecret`）；未填时北森推送不可用，如实告知。
- 智联、前程如果本机没有对应 CLI：照实说明本轮只能先支持已安装的平台，不伪造。

## 3. 登记岗位

问用户现在在招哪些岗位、岗位名和优先级（`最高`/`急岗`/`常规`/`低`）。用户没有指定 `role_id` 时，按顺序自动分配 `ROLE-01`、`ROLE-02`……

写入岗位表（状态先用 `待梳理`，等梳理完再改 `在招`）：

```bash
node tools/roles.mjs upsert --workspace "<workspace>" --role-id "ROLE-01" --name "岗位名" --priority "常规" --status "待梳理" --reason "初始化登记岗位"
```

每登记一个岗位后检查：

```bash
node tools/roles.mjs validate --workspace "<workspace>"
```

初始化阶段有「待梳理」岗位是正常的。

## 4. 逐岗梳理

一次只梳理一个岗位，读 `skills/recruit-grill/SKILL.md` 走流程。用户说今天只梳理一个也可以，其余岗位保留 `待梳理`。

## 5. 收尾汇报

用普通话汇报三件事：

1. 建了什么：工作区路径、核心文件各一句话（CONTEXT 是规则手册，台账是所有候选人总表，role 文件是岗位标准）。
2. 还欠什么：未安装的 CLI、未登录的账号、待梳理的岗位。
3. 怎么用：以后打开工作区，直接对 Agent 说「处理今天的收件」「寻源下一批」「梳理新岗位」即可。对外动作按 `CONTEXT.md` 第六节自动执行（收件/寻源初筛合格后的授权动作），未覆盖的其他对外发送会给用户确认后再发。
