# 简历 Agent 后端服务（补齐后端功能点）

## Context（背景）
当前 Offer Catcher 的简历 Agent 是纯前端：docx 手术、内容优化、模板列表全部在浏览器完成，没有独立后端。用户明确要求"补充后端所需要的功能点，不能全都是前端程序"。
目标：新增一个真实 Node 后端，把"模板服务 / 内容优化 / Word 生成 / 简历历史"下沉为服务端 API，前端改为调用后端；预览仍在前端（保持所见即所得）。

## 复用现状（已确认）
- `src/lib/docxFill.js`：Node 与浏览器通用（`zip.js` 懒加载 `node:zlib`，`scripts/xmlmini.mjs` 跨环境），Node 下用磁盘版 `fetch` shim 即可跑（census/gen 脚本已验证）。
- `src/lib/resumeOptimize.js`：纯函数 `buildSections(info)`，可直接在服务端复用。
- `src/lib/templateFill.js`：依赖 `DOMParser`，仅浏览器 → 预览保留前端。
- `src/components/ResumeAgent.jsx`：当前 `download()` 用 `fillDocx` 前端生成（约 191-201 行），模板经 `import('../templates/index.json')` 加载（约 126 行）。
- `package.json`：无后端，仅 `dev/build/preview/test`；Node v24 可用（内置 `node:http`、全局 `fetch`、`node:test`）。

## 实施方案

### 1. 新增后端 `server/index.mjs`（原生 `node:http`，零新增依赖）
- 端口 `3001`；统一 JSON、CORS 放开、请求体大小限制。
- 启动时用磁盘版 `fetch` shim 映射 `/templates/*` → `public/templates/*`，供 `fillDocx` 服务端使用。
- 路由：
  - `GET /api/health` → `{ ok: true }`
  - `GET /api/templates` → 读 `src/templates/index.json`，返回 `[{ id, name, slots: n }]`
  - `GET /api/templates/:id` → 单模板元信息
  - `POST /api/optimize` → `buildSections(info)`，返回优化后的分区内容（润色扩写结果）
  - `POST /api/generate` → `{ templateId, info }` 调 `fillDocx` 服务端生成 docx，落盘 `data/resumes/<id>.docx` 并记录到 `data/resumes.json`；响应 docx 二进制（`Content-Disposition` 带文件名 `agentFileName`）
  - `GET /api/resumes` → 历史列表（id/姓名/意向/模板/时间/大小）
  - `GET /api/resumes/:id` → 下载已保存 docx
- 简单输入校验（templateId 必须存在、info.name 必填）。

### 2. 持久化 `server/store.mjs`
- JSON 文件 `data/resumes.json` + `data/resumes/` 目录存 docx（`data/` 加入 `.gitignore`）。
- 提供 `list/save/get` 三个函数；无需数据库。

### 3. 前端接入（最小改动）
- `vite.config.js`：`server.proxy = { '/api': 'http://localhost:3001' }`。
- `ResumeAgent.jsx`：`download()` 改为 `POST /api/generate` 取 docx blob 下载；失败回退前端 `fillDocx`。模板列表优先 `GET /api/templates`，失败回退本地 `index.json`。预览逻辑不变。
- 新增 `src/lib/api.js`：封装 `listTemplates / generateDocx / optimize / listResumes`。

### 4. 脚本与启动
- `package.json` 增加 `"server": "node server/index.mjs"`。
- 启动：终端 A `npm run server`（后端 3001），终端 B `npm run dev`（前端 5180，已配代理）。

### 5. 测试 `server/api.test.mjs`（`node:test`，随 `npm test` 运行）
- 拉起服务（随机端口）→ 断言：
  - `/api/templates` 返回 157 条；
  - `/api/optimize` 返回含姓名/意向的分区；
  - `/api/generate` 对 `单页44` 返回 PK 头 docx 且文本含"林然"、第二项目"活动报名平台"；
  - `/api/resumes` 出现新记录、`/api/resumes/:id` 可下载。

## 关键文件
- 新增：`server/index.mjs`、`server/store.mjs`、`server/api.test.mjs`、`src/lib/api.js`
- 修改：`package.json`（server 脚本）、`vite.config.js`（代理）、`src/components/ResumeAgent.jsx`（下载/模板列表走后端）、`.gitignore`（data/）
- 复用：`src/lib/docxFill.js`、`src/lib/resumeOptimize.js`、`src/lib/resumeAgent.js`

## 验证
1. `npm run server` 后台起后端；`curl /api/health`、`/api/templates`（157）。
2. `curl -X POST /api/generate`（单页44 + 测试信息）→ 保存 docx，`readZip` 校验含"林然/活动报名平台"。
3. `npm test` 全绿（含新 API 用例）；`npm run build` 通过。
4. 前端 5180 页面"下载简历"经 `/api/generate` 出 docx（代理生效）。
