# CONTEXT.md —— 招聘工作区 · 当前规则与岗位总表

> 这是工作区的「当前规则手册」。每次干活前先看本文件；它是岗位表、初筛硬规则和写操作授权的唯一事实源。
> 规则变化时直接修改本文件当前内容，历史原因追加到 `docs/CHANGELOG.md`。本文件建议控制在 16 KB 以内。

## 一、公司与业务背景

（待填写：公司做什么、为什么招人。敏感信息只写标注，不展开。）

## 二、初筛硬规则（全岗位通用）

（待梳理：年龄线、学历线、地点/坐班要求、岗位错位怎么处理。每个岗位在 `roles/<slug>.md` 的「硬约束」中用 `- 工作城市：深圳` 明确坐班城市，明确全国不限才写 `不限`。没有依据的年龄、学历、年限不要自行补成硬规则。）

固定纪律：

- **绝不自动在平台上点「不合适」**。不合适只在台账标 `初筛不合适` / `已排除` 并写原因，等用户确认。
- 拿不准的硬条件不判合格，标 `待确认` 或 `待人工核实`。
- 寻源前必须先跑寻源计划草案并等用户确认；本轮岗位、关键词、城市、活跃度以确认后的计划为准。岗位档案必须写 `- 工作城市：深圳/不限`；缺工作城市不能确认寻源计划。
- 计划里只有一套 `filters`，所有选中平台共用；各平台只取自己支持的字段，不按平台另配。每轮日常主要调整 `city` 和 `active`，其他学历/经验/年龄/薪资默认来自岗位档案。
- 各平台搜索 CLI 都接受计划 `filters` 原值并自动归一化：智联自动把开放/非预设区间转 `--exp-custom` / `--age-custom`（如 3年及以上 → `3-不限`、40岁及以下 → `不限,40`），且固定带过滤已聊（页面「未聊过」）；猎聘/51job 无法精确表达的开放区间自动跳过并提示本地硬筛；薪资本地硬筛。
- BOSS 推荐页也必须配置平台筛选器：按岗位 md/计划传学历、经验、年龄、活跃度，并固定带 `--hide-viewed-14d`（平台「近期没有看过=近14天没有」）；不得只配「仅未看过」而漏掉学历/经验/年龄/活跃度；BOSS 搜索与推荐直接传计划原值，CLI 自动归一化；薪资本地筛。
- 每轮寻源计划顶层 `platforms` 选择本轮要跑的平台（默认全选），未选平台不调用；平台选择不写进 `filters`，一套 `filters` 对所有选中平台生效。

## 三、在招岗位与优先级

> 六列表固定结构：`role_id` 只能是大写字母、数字、连字符（如 `ROLE-01`）；`优先级` 只用 `最高`/`急岗`/`常规`/`低`/`停`；`状态` 只用 `在招`/`待梳理`/`暂停`/`已关闭`/`已下架`/`待核`。
> 修改岗位表统一运行 `node tools/roles.mjs upsert` 或 `set-status`，不手工改表格行。

| role_id | 岗位 | 优先级 | 状态 | 对内档案 | 最近变更 |
|---|---|---|---|---|---|

## 四、术语表

| 术语 | 含义 |
|---|---|
| （待沉淀） | |

## 五、待定决策清单

- （无）

## 六、写操作授权（半自动默认）

> 默认半自动：**读取、筛选、写本地台账可以直接做；任何对外发消息/打招呼/索要简历/下载简历/推送北森，必须先给用户看名单和话术，得到明确确认后才执行。**
> BOSS 寻源的「收藏」属于本地留档动作，可自动执行；除此之外不要擅自扩大动作范围。
> **唯一例外：BOSS 蓝领自动约面。** 只有 `write_auth.boss.interview_invite` 与 `roles/boss-invite-policy.yaml` 的 `enabled` 同时为 `true` 且岗位命中白名单时，才按 `skills/recruit-inbox/references/boss-auto-invite.md` 授权自动执行；默认关闭。

```yaml
write_auth:
  mode: confirm_before_send
  auto_actions: [boss.favorite]
  confirm_actions: [boss.greet, boss.request_resume, liepin.greet, liepin.request_resume, liepin.request_contact, zhaopin.greet, zhaopin.request_resume, job51.greet, job51.invite, download_resume, beisen_push]
  forbidden: [platform.reject, offer, auto_retry_unconfirmed]
  boss:
    interview_invite: false   # 与 roles/boss-invite-policy.yaml 的 enabled 同时为 true 才生效；无蓝领岗位保持 false
```
