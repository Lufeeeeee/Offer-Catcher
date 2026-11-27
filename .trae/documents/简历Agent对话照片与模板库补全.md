# Context

当前 Agent 只有固定的信息收集流程：无法新建独立对话，生成后不能通过自然语言继续修改，也没有头像上传能力。模板素材已确认完整（157 个 DOCX、PDF、HTML 与原版 PDF），但模板库缺少分类、收藏和最近使用管理。

本次在不新增依赖、不重跑模板资产的前提下，补齐“新对话 → 信息/照片 → 生成 → AI 修改并实时预览 → 下载/历史”的闭环，同时优化模板库组织。保留现有 Word/PDF 渲染、后端持久化、离线下载和面试流程。

## 1. 新建对话与生成后 AI 修改

修改 `ResumeAgent.jsx`、`App.jsx`、`src/lib/api.js`：

- 头部增加“新建对话”，确认后清空当前 info、step/input、模板选择、预览、修改消息、照片和移动页签；保留模板缓存、历史简历及模板偏好。通过会话序号忽略上一次会话的迟到异步响应。
- preview 增加“AI 对话修改”，新增 edit 阶段：桌面左侧修改对话、右侧当前简历预览，窄屏使用“对话/预览”页签。
- 抽取现有纸张展示为 `PreviewPane`，预览 effect 同时支持 preview/edit；AI 修改只更新 info 并刷新预览，不写历史，实际下载才调用 generate 创建新记录。
- 修改消息限最近 12 条，显示处理中、回复和错误；保留当前模板，修改后仍能下载或开始面试。
- `App.jsx` 将现有 `aiSettings` 传给 ResumeAgent，复用设置页，不另建模型配置。

## 2. 新增 `/api/agent/chat`

新增 `server/agentChat.mjs`，在 `server/index.mjs` 挂载路由：

- 请求 `{info,message,history,settings}`；校验非空限长 message、最多 12 条 user/assistant 历史、info 白名单及模型设置。密钥只随请求内存转发，不写日志、磁盘、sourceInfo 或聊天历史。
- 使用现有 `chatRemote`，配置来自单次请求，缺省时读取 `AI_BASE_URL/AI_API_KEY/AI_MODEL`；剥离 photoData/photoMime 后再发送给模型。
- 系统提示仅允许修改 name/intent/education/skills/projectsRaw/workRaw/selfEval/contactRaw，禁止编造经历、技能和数字，只返回 `{reply,changes}`。
- 服务端校验 changes 的字段和值后一次性合并，返回 `{reply,info,changedFields,fallback}`；未知字段、坏 JSON、超时或网络错误均不部分更新。
- 未配置模型时仅执行明确的“把 X 改为 Y”“清空 X”；开放式润色返回配置模型提示，不猜测、不修改。

## 3. 头像上传与完整生成链路

修改 `ResumeAgent.jsx`、`resumeAgent.js`、`server/index.mjs`、`docxFill.js`、`templateFill.js`：

- 联系方式后增加可跳过的头像步骤，支持 PNG/JPEG 选择、预览、替换和移除；点击该回答可重新上传。
- 浏览器 canvas 统一转换为 PNG，并逐步缩小至字节数不超过 1 MiB，避免突破现有 2 MiB JSON 限制。
- info 增加 photoData/photoMime；共享解码函数校验 DataURL 前缀、MIME、严格 base64、PNG 魔数和大小。
- Node `makeResume` 和浏览器回退都把解码 bytes 传给现有 `fillDocx` 第三参；HTML 兼容预览给 `[data-slot="photo"]` 设置 cover/center 背景。
- `[Content_Types].xml` 为每个实际照片路径新增或更新 `Override ... ContentType="image/png"`，避免 PNG 字节写入 `.jpeg` 路径导致 Word 不识别。
- photoData/photoMime 随 sourceInfo 保存，历史“编辑并新建”可恢复；AI 请求不携带照片。

## 4. 模板库分类、收藏和最近使用

修改 `templateCatalog.js`、`server/index.mjs`、`ResumeAgent.jsx`：

- 目录元数据增加 `colorFamily/density`，模板摘要 API 透传，前端不再从名称反解析。
- 使用单键 `offer-catcher-template-preferences` 保存 `{favorites:string[],recent:{id,usedAt}[]}`；读取时过滤异常和失效 ID，收藏去重，最近使用按时间倒序最多 20 条。
- 仅在正式下载成功后记录最近使用，预览和 AI 修改不记录。
- 搜索、色系、密度、收藏/最近视图采用 AND 筛选；提供零结果和一键重置。
- 卡片改 `article`，模板选择按钮与收藏按钮为兄弟节点，避免嵌套按钮；收藏支持 `aria-pressed`，保留完整 PDF 缩略图和原版预览。
- 不增加无关行业标签，不重跑 157 模板，不引入额外图片资产。

## 5. 测试与验证

- 新增/扩充纯函数测试：DataURL、PNG 魔数、大小限制；PNG Override 与媒体字节；AI 历史限制、白名单、坏响应原子失败、无模型指令；模板偏好去重、最近 20 条及摘要字段。
- API 测试：AI 修改和 preview 不新增历史，generate 新增记录且 sourceInfo 可恢复照片；错误不部分更新。
- 运行全部 `node:test` 与 `npm run build`，检查旧模板、生成、下载、历史和面试回归。
- 如进行页面验收，只检查新建对话、照片、AI 修改实时预览、收藏/最近及窄屏布局，不修改既有历史数据。
