---
name: market-talent-mapping
description: >
  两段式市场盘点与按公司定向挖人：先「公司发现」用关键词把市场上做这个方向的公司挖出来、
  产出一份公司锚点表（company-anchors/），你确认后再「人才挖猎」按公司 + 关键词搜人、深挖代表候选人、
  统计并输出报告；阶段 B 遇到的新公司会回填到锚点表。读取岗位对内档案与 company-anchors/ 锚点表，
  用 BOSS / 猎聘 / 智联 / 前程搜索。用户明确确认后，B8 可对 P0/P1 高匹配候选执行打招呼/收藏、下载简历、
  推北森（BOSS 不推北森）。当用户说"按目标公司挖人"、"看看 XX 公司有哪些人"、
  "盘点一下这个岗位的市场"、"把这个岗位的公司都挖一遍"、"这个方向有哪些公司在做"时使用。
---

# market-talent-mapping —— 公司发现 + 按公司定向挖人

这是**默认只读调研**流程：只搜索、看资料、写报告，不联系候选人，不写平台动作。只有用户明确确认 B8 高匹配触达名单后，才可按本 skill 的 B8 执行平台写操作。

**两段式**：

```
岗位档案 + 现有锚点表
  → 阶段 A 公司发现（按需：锚点表不存在/很薄，或用户说"把公司挖一遍/市场上有哪些公司做"）
  → company-anchors/<slug>-companies.csv（你确认后升锚点）
  → 阶段 B 人才挖猎（锚点 + 关键词 → 搜人 → 深挖 → 统计 → 报告）
  → （可选，需用户确认）B8 高匹配触达：P0/P1 → 打招呼/收藏 → 简历 → 北森
  → 阶段 B 新公司回填 pending → 下一轮阶段 A 优先验证
```

**归属**：`company-anchors/` 只由本 skill 产生、读取、更新；`roles/<slug>.md` 的 `**目标公司**` 一行只读不改（继续供其他工具解析）。

开工前先读：

- `references/company-pool.md` —— 锚点表字段、分层口径、验证方法、覆盖/停止判据、回填规则
- `references/channels-and-analysis.md` —— 各平台命令、限流、风控停手、统计口径
- `references/report-template.md` —— 两份报告模板
- `references/outreach-and-beisen.md` —— B8 高匹配触达：P0/P1 名单确认、打招呼、下载简历、推北森、回写台账

---

## 0. 何时走阶段 A / 阶段 B

- **只走阶段 B**：`company-anchors/<slug>-companies.csv` 已有 `status=锚点/已确认` 的公司，且用户要的是"按公司挖人 / 盘点市场"
- **先走阶段 A**：锚点表不存在或很薄、或用户明确说"把这个岗位的公司都挖一遍 / 这个方向有哪些公司在做"
- **A 完再 B**：阶段 A 产出报告后**暂停等你确认**（升哪些锚点）；确认后再单独跑阶段 B（可用同一会话，也可下次再跑）

---

## 1. 锁定岗位、读锚点

```bash
node tools/role-context.mjs --workspace "<workspace>" --role "<role_id或岗位名>"
```

读取 `roleId`、`name`、`internal`（`roles/<slug>.md`）、`targetCompanies`、`hotCard.keywords`、`sections.hardConstraints`、`sections.vitalSkills`、`workCity`。

- `slug` = `internal` 文件名去掉 `.md`（如 `hardware-engineer-smu`）
- 锚点表路径：`company-anchors/<slug>-companies.csv`
- 读取锚点表（如果存在）并和 `targetCompanies` 合并去重：
  - **锚点层** = `status=锚点` + `status=已确认`
  - `status=线索` 不进入阶段 B 的搜索名单，等确认
- 如果 `targetCompanies` 为空且锚点表也不存在 → 先走阶段 A（从关键词开始）或让用户补充；不要瞎猜

目标公司可能写成 `公司A（别名：简称A、平台显示名）`，搜索时主名和别名分别试。

---

## 2. 阶段 A：公司发现

目标：用关键词把市场上做这个方向的公司挖出来，归层、验证、出报告，等你确认。

### A1 关键词表

- 命脉技能词 + 岗位名/同义词 + 相邻品类词（每岗 **6–10 个**）
- 可沿用该岗位已扫过的关键词（报告里注明）
- 关键词表写进报告「范围与方法」

### A2 关键词扫描

- **不限职位**：阶段 A 是找公司不是找人——BOSS 不传 `--job`；智联/前程/猎聘也不锁岗位
- 城市：优先**全国/不限城市**；需要分城市补扫时在覆盖里记录
- 平台顺序（本机有 CLI 且未在风控状态）：BOSS → 前程(`51job`/`job51`) → 智联 → 猎聘（风控解除后）
- 每词翻页 1–3 页；某页不再出现新公司就停；每次调用间隔 3–4 秒，猎聘按 20–35 秒
- 原始结果追加到 `runtime/reports/_mapping_tmp/scan-<YYYY-MM-DD>.jsonl`（带 `task_type: A`、`platform`、`keyword`、`page`）
- **任一平台出现验证码 / 风控 / `{"flag":0}` → 立即停掉所有平台的扫描**，不重试、不重登

### A3 抽公司

- 来源：卡片上的当前公司 + 简历里的历史公司
- 公司名归一化、实体合并、别名：同集团不同法人主体分行（写 `entity`）；同一公司多城市写在同一行；平台简称/品牌名进 `aliases`（`|` 或 `/` 分隔）
- 与锚点表比对：
  - 已在表 → 本轮 `hit_count+1`，更新 `coverage`
  - 不在 → 写 `runtime/reports/company-discovery-<role_id>-<YYYY-MM-DD>.csv`（`status=线索`、`source=关键词发现`）
- 排除自家公司（鼎阳科技/SIGLENT）不要当新公司线索（它已在锚点里）

### A4 验证

- 对准备升锚点的公司：抽 **2–3 份在职员工完整简历**（看产品/项目/岗位），或官网产品页（`web_fetch`/`curl` 可用时）
- 证据写进 `evidence`：产品名 / 岗位 / 电路证据
- 判定底线：**"用过源表/LCR 表做测试" ≠ "做过源表/LCR"**；没有测量电路设计证据不能算完全匹配

### A5 归层

按 `references/company-pool.md` 的三层口径：

- **完全匹配**：直接同行整机厂（做过 LCR / 源表 / SMU / 源测量单元 / 四象限源 / 精密源 / 电池内阻 / 半导体参数分析等产品的硬件开发）
- **T1**：相邻测量整机 / 设备（电池测试、半导体参数测试/ATE、电化学工作站、精密电源/电子负载）
- **T2**：元器件 / 材料 / 封测厂商的测试设备 / 测试技术部门
- 不符合的标 `已排除`（含理由）
- 证据不足的 `tier=待验证`

### A6 报告 + 等你确认

输出 `runtime/reports/company-discovery-<role_id>-<YYYY-MM-DD>.md`（模板见 `references/report-template.md`）：

- 新发现公司（待确认）表：公司 / 别名 / 城市 / 初判 Tier / 证据 / 来源平台
- 已有锚点覆盖情况与缺口
- 「建议回填」：建议升锚点 / 建议标已排除 / 待下一轮验证

**暂停等用户确认**：不要自动把 `线索` 升成 `锚点`。

### A7 写回锚点表

你确认后：

- 确认的 → `status=锚点`（`tier` 定稿）
- 不认可的 → `status=已排除`
- 新发现的 → 合并进 `company-anchors/<slug>-companies.csv`

### A8 完成判据

- 关键词全部跑完（或达到停止线：某词连续 2 页无新公司，且本轮新公司增量=0 连续 2 轮）
- 本轮抽到的公司均已归一化、去重、有初判 tier
- 报告落盘，「建议回填」列出待确认清单

---

## 3. 阶段 B：人才挖猎

### B1 读锚点

- 锚点层 = `company-anchors/<slug>-companies.csv` 里 `status=锚点/已确认` 的公司；`targetCompanies`（role md 一行）作为种子合并去重
- 优先级：`tier=完全匹配` / `user_grade=S` 先搜 → T1 → T2（T2 只做储备，不占主 KPI）；每家的 `coverage` / `last_verified` 决定是否补搜
- 锚点为 0 → 先走阶段 A 或让用户补锚点

### B2 按「公司 + 关键词」搜人

对每家锚点公司，用主名/别名 × 岗位关键词搜：

- **BOSS**：按 `boss help` 用人才库搜索；阶段 B 默认**不锁职位**（Viy 设计，避免平台岗位名差异漏人），岗位关键词进关键词；每次间隔 3–4 秒；`boss preview` 每日查看次数有限
- **猎聘**：`liepin search "<关键词>" --city "<城市>" --limit <数量> --json`（参数以 `liepin help` 为准）；**风控/停止状态时不跑**；每次 20–35 秒；`liepin resume "<resume_id>" --json`
- **智联**：`zhaopin search "<公司名/别名或岗位关键词>" --job "<智联岗位名>" --city "<工作城市>" --active "近3天" --json`；`--job` 用岗位档案 `- 智联岗位名` 或 CONTEXT 岗位名（找不到停下确认；省略 `--job` 等于不限职位，仅明确需要不限职位时省略）；智联没有公司筛选，必须公司名/别名 + 岗位关键词组合搜后卡片核对公司
- **前程**：`job51 search "<公司名/别名或岗位关键词>" --city "<工作城市>" --page 1 --json`；`--page 2` 翻页；默认不传 `--position`
- 原始结果追加到 `runtime/reports/_mapping_tmp/scan-<YYYY-MM-DD>.jsonl`（`task_type: B`）
- 每家公司记录 `coverage`（平台 / 关键词 / 页数 / 日期）

**完成判据**：可用渠道都跑过（风控/无 CLI 的平台跳过并在报告写明）；每家锚点公司至少一批卡片；猎聘可用时分布样本 ≥20/岗。

### B3 筛选与深挖

1. 先按 `hardConstraints` 过滤明显不符（城市、学历、年限等；薪资仅作参考，不作硬筛）
2. 对锚点公司命中且初步符合的人，读详情/简历深挖 **5–8 人**（不够按实际数量）：
   - 猎聘：`liepin resume "<resume_id>" --json`
   - BOSS：按 `boss help` 打开在线简历/preview；注意每日查看次数有限
   - 智联：`zhaopin click --index <序号> --confirm --json`（序号来自同一次 `search/next` 的 `#` 列；不带 `--confirm` 只定位不点；可能消耗查看额度，不重复点同一人）
   - 前程：`51job inspect --name "<姓名>" --job "<关键词>" --json` 或 `51job inspect --resume-id <简历ID> --json`（搜索池专用，只读不耗点数；不要用 `--index`；不要用 `talent-detail`；**绝不传 `--hi`**，`--hi` 是打招呼并消耗点数）
3. 重点核对：真实在职公司、最近两段经历时长、方向是否对口、命脉技能证据、排除信号。公司名气只作线索，履历正文才是依据
4. 查重：`node tools/ledger.mjs lookup --workspace "<workspace>" --name "<姓名>" --role "<role_id>"`，标注「已存在/新候选」

### B4 统计

用一次性命令算（`node -e` / 管道输入；**不要在工作区新建脚本文件**）：

- 薪资中位/区间、本科率、年限、年龄、命脉命中率、目标公司命中分布、本地可招占比
- 写进报告「市场统计」

### B5 结论

- 观察带证据 + 可信度：**强** = 分布支撑；**信号** = 单例
- 结论落到可执行动作
- 诚实写"抽样非普查"

### B6 报告

输出 `runtime/reports/mapping-<role_id>-<YYYY-MM-DD>.md`（模板见 `references/report-template.md`），必含：

- 本次寻找的人才（业务问题/产品场景/强匹配/可迁移/暂不考虑/硬性门槛/地域/薪资口径）
- 结论摘要（带 强/信号 的观察 + 可推进候选 + 待老板拍板）
- 市场分布（样本与渠道、当前公司/历史来源、地点、工龄学历职级、期望薪资、锚点命中、新发现公司回填候选）
- 人才池分层
- 怎么招（必须保留/可放宽、主攻方向、吸引策略）
- 推荐人选（强匹配/可迁移，含 风险/待确认 + 建议动作）
- 数据与方法（渠道/关键词/数据文件/可信度局限/对外红线 + 公司层发现与回填）
- 后续动作

优先级用 `P0/P1/P2`（或 `强匹配/可迁移` 分层）；平实分析师口吻，不写口号，不写敏感信息。

### B7 回填

阶段 B 结束时统一回填 `company-anchors/<slug>-companies.csv`（规则见第 4 节）。

### B8 高匹配触达（可选，默认关闭）

只有用户明确确认“执行 B8”及名单后才执行；详细命令与失败处理见 `references/outreach-and-beisen.md`。

1. **人选**：P0/P1 + 硬约束已确认通过 + 已深挖 + 强证据；默认排除破例、储备、待核、学历/年限未确认的人。
2. **确认清单**：列出姓名、平台、平台 ID/resume_id、当前公司、岗位、优先级、证据、拟执行动作、北森岗位编码；等用户确认。
3. **预检**：台账查重、平台是否已沟通、`beisen dedup`；读取岗位档案 `北森岗位名` 编码与 `config/beisen.json`，缺失记 `待人工核实`。
4. **平台动作**：
   - BOSS：只做推荐页打招呼或搜索页收藏；**BOSS 不推北森**。
   - 51job / 智联 / 猎聘：在搜索详情内完成“打招呼 → 导出简历 PDF → 推北森”；不调用索要简历、不切聊天页。
5. **推北森**：先 `dedup`，再 `push --confirm --no-poll`；渠道按平台取 `前程无忧 / 智联招聘 / 猎聘网`。
6. **回写**：成功按 `已打招呼`、`resume`、`beisen_sync_id`、`beisen_pushed_at` 更新台账；失败或部分成功记 `待人工核实`。
7. **风控**：任一平台出现验证码、风控或 `{"flag":0}` → 全平台立即停止，不重试、不刷新、不重登；`partial:true` 时不得重复打招呼。

B8 产物：`runtime/reports/outreach-<role_id>-<YYYY-MM-DD>.md`。

---

## 4. 新公司回填（阶段 B → 阶段 A）

**搜索/深挖过程中遇到不在锚点表的公司**：

1. 先判重：与锚点表的 `company`、`aliases`、`entity` 归一化比对
2. 不在表里 → 写入 `runtime/reports/_mapping_tmp/new-companies-<role_id>-<YYYY-MM-DD>.csv`：

| 字段 | 值 |
|---|---|
| company | 新公司名 |
| city | 城市 |
| source | `人才挖猎发现` |
| evidence | 候选人姓名/职位/平台/简历里的产品线索 |
| first_seen | 日期 |
| hit_count | 1 |
| tier_suggest | 初判（完全匹配 / T1 / T2 / 待验证） |
| status | `线索` |
| verify_needed | 是 |

3. 已在表里是 `线索` 的公司再次遇到 → `hit_count+1`、追加 `evidence`，不重复建行

**阶段 B 结束统一合并**：

- pending 合并进 `company-anchors/<slug>-companies.csv`，`status=线索`（自动，不算锚点）
- 报告「公司层发现」一节列出新公司 + 证据 + 建议
- 下一轮阶段 A 队列里这些线索**插队最前**（已有简历证据，验证成本最低）
- 同一家公司同轮被 **≥2 位独立候选人**提到做同类产品且证据指向"做整机" → 报告标「强信号，建议升锚点」，**仍等用户确认**

---

## 5. 产物落点

| 产物 | 路径 |
|---|---|
| 公司锚点表 | `company-anchors/<slug>-companies.csv` |
| 阶段 A 报告 | `runtime/reports/company-discovery-<role_id>-<YYYY-MM-DD>.md` |
| 阶段 A 线索清单 | `runtime/reports/company-discovery-<role_id>-<YYYY-MM-DD>.csv` |
| 阶段 B 报告 | `runtime/reports/mapping-<role_id>-<YYYY-MM-DD>.md` |
| 阶段 B 新公司待回填 | `runtime/reports/_mapping_tmp/new-companies-<role_id>-<YYYY-MM-DD>.csv` |
| B8 触达结果（可选） | `runtime/reports/outreach-<role_id>-<YYYY-MM-DD>.md` |
| 原始扫描结果 | `runtime/reports/_mapping_tmp/scan-<YYYY-MM-DD>.jsonl` |

---

## 6. 收尾与边界

- 摘要里告诉用户：看了几家目标公司、搜了多少人、深挖几份、可推进几人、新公司线索几家、报告路径
- 盘点阶段默认只读，不联系候选人；只有 B8 经用户确认名单后，才可对 P0/P1 且硬门槛通过、深挖确认的人执行平台动作；BOSS 只打招呼/收藏，不推北森
- B8 之外的名单转入正式寻源，按 `recruit-sourcing` 的计划确认流程处理（合格后的自动动作以 `CONTEXT.md` 第六节为准）
- 要登记进台账，需用户确认后按 `ledger.mjs upsert` 写入（状态从 `未初筛`/`待初筛` 开始）；B8 执行后按 `references/outreach-and-beisen.md` 回写
- 不新建脚本文件；临时文件只允许 JSON/JSONL/CSV/MD/文本/截图/PDF
- 不改 `roles/<slug>.md` 的 `**目标公司**` 一行；不改 `tools/` 下任何脚本
- 回填边界：自动写 `evidence`、`city`、`entity`、`first_seen`、`last_verified`、`coverage`、`hit_count`、新 `线索`；`线索→锚点`、改 `tier`、改主名/别名、标 `已排除` 必须用户确认
