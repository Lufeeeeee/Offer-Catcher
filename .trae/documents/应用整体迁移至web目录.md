# 应用整体迁移至 web 目录

## Context
用户要求将当前根目录中的前端、后端等应用内容统一放入 `c:\Users\admin\Desktop\Offer Catcher\web`，并明确现有简历历史数据也一起迁入 `web/data`。目标是让应用自包含在 web 中，同时保留模板、历史记录和现有功能。

## 迁移范围
将以下内容同盘移动到 `web`，避免复制和重新生成 157 套模板资产：
- 目录：`src`、`public`、`server`、`scripts`、`tests`、`data`
- 文件：`index.html`、`package.json`、`package-lock.json`、`vite.config.js`、`tailwind.config.js`、`postcss.config.js`

根目录保留：`web`、`.gitignore`、`.trae`、`docs`、`.screenshots` 等项目管理/文档内容。
`node_modules` 与 `dist` 不直接迁移，在 web 中重新安装和构建；验证通过后再清理根目录旧产物。

## 路径依据
- [server/index.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/server/index.mjs) 通过自身位置定位 `src` 与 `public`，同级整体迁移后无需修改。
- [server/store.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/server/store.mjs) 默认定位应用根目录下的 `data`，迁移后自然使用 `web/data`，符合用户选择。
- [package.json](file:///c:/Users/admin/Desktop/Offer%20Catcher/package.json) 的 dev/build/server/test 命令保持不变，只需改为在 web 工作目录执行。
- [vite.config.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/vite.config.js) 的 `/api` 代理端口不变；模板 `/templates/*` URL 不变。
- 根 `.gitignore` 的 `node_modules/`、`dist/`、`data/` 规则可继续匹配嵌套目录，无需修改。

## 实施步骤
1. 记录当前历史简历数量、文件数量及关键记录 ID，停止当前工作区的 Vite 5180 和 Node 3001 服务，避免移动期间写入。
2. 将现有 `data` 临时备份到系统临时目录，并核对备份；数据不依赖 Git 恢复。
3. 确认 `web` 仍为空，按迁移范围使用同盘移动操作，不重新生成或复制模板 DOCX/PDF 资产。
4. 在 `web` 执行 `npm ci`，生成独立的 `web/node_modules`；暂不删除根目录旧依赖，便于失败时回退。
5. 检查迁移后的目录和关键路径。若测试暴露遗漏的个别根路径引用，仅修正对应用相对路径，不改业务逻辑。
6. 在 `web` 运行全量测试和生产构建，再从 `web` 启动 Node 与 Vite。
7. 验证历史数据、页面与 API，确认新写入只发生在 `web/data`。全部通过后清理根目录旧 `node_modules`、旧 `dist` 和临时数据备份；若失败则停止新服务并按原位置回退。

## 验证
- `web` 下 `npm test`：现有 106 项测试全部通过。
- `web` 下 `npm run build`：生产构建成功，产物位于 `web/dist`。
- `/api/health` 正常，`/api/templates` 返回 157 款，模板缩略图及原版预览正常。
- 迁移前后历史简历数量与记录 ID 一致；历史详情和 Word 下载正常。
- 实测 AI 对话修改、带照片 PDF 预览和 Word 生成；临时验收记录随后删除。
- 浏览器检查首页、难度选择、简历 Agent、模板库滚动与筛选，无控制台错误。
