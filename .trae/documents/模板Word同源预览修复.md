# Context

用户反馈原始模板与 Agent 生成的模板预览明显不一致。只读比对确认：原 ZIP 实际包含 157 个模板（114 DOCX、43 DOC），项目模板 ID 完整；当前选择页却使用 `convert-templates.mjs` 生成的近似 HTML。该转换器无法完整呈现 Word 的 VML、DrawingML、EMF/WMF、艺术字、背景图和旋转，且会主动替换图片，因此继续修补 CSS 无法达到原版效果。

本次改为“原版 Word PDF 缩略图 + 最终 DOCX 动态 PDF 预览”：选择页直接展示原文件的 Word 渲染结果，填写后预览直接渲染即将下载的 DOCX。保留 HTML 仅作为后端不可用时的兼容降级，不再把它冒充为原版预览。

## 1. 建立可复用的 Word → PDF 渲染能力

新增 `server/wordPdf.mjs` 和 `scripts/word-to-pdf.ps1`：

- 仅使用 Node 内置 `child_process/fs/os`、PowerShell 和本机 Word COM，不增加 npm 依赖。
- Word 只读、禁宏、禁链接更新打开文件，`ExportAsFixedFormat(17)` 导出 PDF；`finally` 关闭 document、Quit Word 并释放 COM。
- 每次动态任务使用独立临时目录，结束后递归清理；设置硬超时，超时只清理本任务 shell/Word PID，禁止全局杀 WINWORD。
- 动态转换串行执行、最多 2 个排队；队列满返回 429，Word 不可用返回 503，超时返回 504。保留明确错误码，供前端决定是否降级。

## 2. 从用户原 ZIP 生成 157 个原版 PDF

新增 `scripts/render-template-pdfs.mjs`：

- 复用现有 `src/lib/zip.js` 直接读取 `c:\Users\admin\Desktop\单页简历326款.zip`，逐个提取到临时目录。
- 114 个 DOCX 和 43 个 DOC 都直接从原文件经 Word 导出，不让 DOC 先经过有损 HTML 或其他转换链。
- 输出 `public/templates/pdf/<模板id>.pdf`，与现有 157 个 `src/templates/index.json` ID 一一对应。
- 校验无缺漏、无额外 ID、每份 PDF 可打开且为单页；记录失败项并修复后重跑，直到 157/157 成功。

## 3. 选择页改为原版 PDF 懒渲染

修改 `src/lib/pdf.js`、`src/components/ResumeAgent.jsx`：

- 复用项目已有 `pdfjs-dist`、worker、CMap 和字体配置，增加共用的 PDF 首页 canvas 渲染能力。
- `MiniPreview` 不再 iframe 加载近似 HTML，改为仅在视口附近加载 `/templates/pdf/<id>.pdf` 并渲染首页。
- 离开视口、卸载或切换时取消 render 并销毁 loadingTask，避免 157 个文档同时驻留；加载失败显示明确占位，不静默换成旧 HTML。
- 保留现有模板名称、编号、搜索、自然排序和选中状态。

## 4. 填充预览与最终 DOCX 同源

修改 `server/index.mjs`、`src/lib/api.js`、`src/components/ResumeAgent.jsx`：

- 新增 `POST /api/preview`，复用 `/api/generate` 的输入校验和 `fillDocx`，但不写历史记录。
- 后端执行 `fillDocx → Word PDF`，返回 `application/pdf` 和 `Cache-Control: no-store`；400/404 保持结构化错误。
- 前端预览优先调用该接口，并用与选择页相同的 PDF canvas 组件展示，标记“Word 同源预览”。
- 仅网络/代理故障或 429/503/504 时回退现有 `fillTemplate` HTML，并明确标注“兼容预览，版式可能与 Word 不同”；参数错误不降级。
- 下载仍走 `POST /api/generate` 并持久化历史，离线本地下载回退保持不变。

## 5. 最小限制 DOCX 自动撑高范围

修改 `src/lib/docxFill.js`，不重写现有分区填充算法：

- 将当前对所有文本框强制 `spAutoFit/mso-fit-shape-to-text` 改为只处理本次实际填充的文本框，避免未触碰的原始形状被 Word 改变尺寸。
- 保留现有单页拟合、空段清理和内容落位逻辑，防止重新出现空白第二页或样张残留。
- 通过代表模板和 157 模板回归确认姓名、教育、项目、实习、自评完整，且下载仍为单页。

## 6. 验证

- 扩充 `server/api.test.mjs`：预览接口参数校验、错误方法及错误码；真实 Word 成功路径通过运行中的 5180 代理验证。
- 使用 pdfjs 检查 157 个原版 PDF 全部单页、尺寸正常、内容流非空；重点复核单页02、44、174、277 的背景、图片、艺术字和旋转。
- 对代表模板比较“动态预览 PDF”与“下载 DOCX 再导出的 PDF”的页数、文字和坐标/截图，确认预览与下载一致，不比较 PDF 文件哈希。
- 运行全部 `node:test`、157 模板内容 census、`npm run build`。
- 浏览器检查选择页原版缩略图、填充后 Word 预览、下载和历史记录；验证 Word 不可用时兼容提示及离线回退，确认控制台无未捕获错误。
