# CONTEXT.md —— 招聘工作区 · 当前规则与岗位总表

> 这是工作区的「当前规则手册」。每次干活前先看本文件；它是岗位表、初筛硬规则和写操作授权的唯一事实源。
> 规则变化时直接修改本文件当前内容，历史原因追加到 `docs/CHANGELOG.md`。本文件建议控制在 16 KB 以内。

## 一、公司与业务背景

（待填写：公司做什么、为什么招人。敏感信息只写标注，不展开。）

## 二、初筛硬规则（全岗位通用）

（待梳理：年龄线、学历线、地点/坐班要求、岗位错位怎么处理。每个岗位在 `roles/<slug>.md` 的「硬约束」中用 `- 工作城市：深圳` 明确坐班城市，明确全国不限才写 `不限`。没有依据的年龄、学历、年限不要自行补成硬规则。）

固定纪律（初筛口径以本节为准；平台操作细节以对应 skill 为准）：

- 不合适只在台账标 `初筛不合适` / `已排除` 并写原因，等用户确认；禁止项见第六节。
- 初筛分两层：
  1. **基础硬门槛**：岗位档案「硬约束」里的工作城市、学历/院校、专业、经验、年龄、性别、硬性技能等基础条件必须全部明确满足；任一明确不满足 → `初筛不合适` / `已排除`；读完正文、完整简历或详情后仍无法核实或证据不足 → 由 Agent 判 `初筛不合适` 并备注缺少哪项证据（不再记 `待确认`）。
  2. **命脉池**：岗位档案「命脉技能」里的全部条目；基础硬门槛满足后，命中任意 1 条有证据的命脉技能 → `初筛通过`；一条都未命中 → `初筛不合适`；不得因只命中一条命脉、匹配一般、非目标公司或加分项少判 `初筛不合适`。
- 明确命中岗位档案「排除信号」→ `初筛不合适`。
- 详情/简历打不开、不公开或技术故障 → `待人工核实`，不判初筛结论。
- 寻源前必须先跑寻源计划草案并等用户确认；本轮岗位、关键词、平台、城市、活跃度以确认后的计划为准。岗位档案必须写 `- 工作城市：深圳/不限`；缺工作城市不能确认寻源计划。筛选字段口径、平台参数与归一化见 `skills/recruit-sourcing/SKILL.md` 第 3 节。
- 薪资只作岗位参考信息：不进入计划 `filters`，不传平台，也不作为本地硬筛/淘汰条件。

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

## 六、写操作授权（收件/寻源合格后自动）

> 本节是写操作授权的唯一事实源；`AGENTS.md` 红线与各 skill 只引用本节，不重复授权规则（skill 只保留命令与成功判定）。
> **收件**：读取、筛选、写本地台账直接做；**初筛通过后按平台规则自动执行对外动作，不需要用户逐条授权**：
> - BOSS：之前没发过话术 → 自动发固定话术。
> - 猎聘：我方没发过消息且对方未投递 → 自动索要简历；已投递 → 下载简历并推送北森。
> - 前程：我方没发过消息且对方未投递 → 自动邀投递；已投递 → 下载简历并推送北森。
> - 智联：自动下载简历并推送北森。
> **寻源**（初筛合格后自动执行，无需逐条确认）：
> - BOSS 推荐页：只自动打招呼，不收藏；BOSS 搜索页：只自动收藏，不打招呼。
> - 猎聘 / 智联 / 前程 搜索页：自动打招呼 → 自动下载简历 → 推送北森。**寻源不索要简历**（索要简历仅用于收件段、对方未投递时）。
> - 平台确认成功才算成功；失败/未确认记 `待人工核实`，不重试、不记成功。
> - 寻源计划里的 `greetTarget` / `bossFavoriteTarget` 是岗位 × 平台的计划目标，不是平台限额；BOSS 搜索页收藏只计入 `bossFavoriteTarget`，不计入 `greetTarget.boss`。
> **禁止**：绝不自动在平台点「不合适」；不发 offer；失败不自动重试。
> **例外：BOSS 蓝领自动约面。** 只有 `write_auth.boss.interview_invite` 与 `roles/boss-invite-policy.yaml` 的 `enabled` 同时为 `true` 且岗位命中白名单时，才按 `skills/recruit-inbox/references/boss-auto-invite.md` 授权自动执行；默认关闭。

```yaml
write_auth:
  mode: auto_on_qualified
  auto_actions: [boss.favorite, boss.recommend_greet, boss.inbox_send, liepin.search_greet, liepin.inbox_request_resume, zhaopin.search_greet, job51.search_greet, job51.inbox_invite, inbox_download_resume, sourcing_download_resume, beisen_push]
  confirm_actions: [boss.request_resume, liepin.request_contact, zhaopin.request_resume]   # 其他未列出的对外动作一律先确认
  forbidden: [platform.reject, offer, auto_retry_unconfirmed]
  boss:
    interview_invite: false   # 与 roles/boss-invite-policy.yaml 的 enabled 同时为 true 才生效；无蓝领岗位保持 false
```
