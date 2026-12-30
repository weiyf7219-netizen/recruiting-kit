# recruit-sourcing references —— 猎聘

> 固定命令、筛选参数与映射见 `references/platform-filters.md` 3.1/3.2；本文件只补充猎聘平台读取细节。

### 猎聘搜索页

- `--city` 按候选人现居住地过滤（输出另含 `want_city`）。
- CLI 会自动处理 `/search` 跳转到 `/ai-search` 的情况，并点击页面「普通搜索」页签切回 `/search`；找不到入口或切换失败会报错停止，不会停留在 AI 搜索页继续搜。
- `--school-kind` / `--edu-tz` 可选：岗位明确院校/统招要求时显式传入（`985`/`211`/`双一流`/`海外留学`；`统招本科`/`统招硕士`/`统招博士`/`统招大专`）；未传则不筛。
- **打招呼成功判定**：`liepin greet` 默认走平台预设招呼，接口成功返回 `success:true`、`opened_new_chat:true`；预设招呼正文无法可靠核验，因此 `confirmed:false` 是正常现象，不重发、不重试；若传自定义 `--message`，才以 `confirmed:true` 核验我方正文。
- **搜索页不被打断**：当前页面已在 `lpt.liepin.com` 时，`greet` / `joblist` / `chatlist` / `chatmsg` / `chatmark` / `recommend` 不再先导航到 `/recommend` 或 `/job/manager`，直接在当前同源页调接口；`resume-download` 在临时标签页打开简历详情并 `printToPDF`，导出后关闭临时页，不离开搜索页。`liepin resume`（JSON 详情）本来就不导航。
