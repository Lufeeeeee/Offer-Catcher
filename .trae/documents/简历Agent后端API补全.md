# Context

当前简历 Agent 已具备模板、优化、Word 生成和基础历史下载，但尚未形成完整闭环：历史记录不能查看详情、编辑复用或删除；生成时未保存原始信息；坏 JSON、超大请求、错误方法和存储损坏的响应不准确；并发保存可能丢记录，异常读取甚至可能把历史当空数组覆盖。前端还会在后端明确返回参数错误时回退本地生成，掩盖真实问题。

目标是在不引入新依赖、不重写现有 docx 生成引擎的前提下，补齐单用户简历 Agent 的后端 API、可靠持久化和现有弹窗内的轻量历史管理。保留原有预览、模板填充和前端离线回退能力。

## 1. 补全 API 与输入/错误契约

修改 `server/index.mjs`：

- 保留现有接口：`GET /api/health`、`GET /api/templates`、`GET /api/templates/:id`、`POST /api/optimize`、`POST /api/generate`、`GET /api/resumes`。
- `POST /api/generate` 保存经过校验的 `sourceInfo`，响应继续返回 DOCX 和 `X-Resume-Id`。
- `GET /api/resumes` 只返回公开字段 `{id,name,intent,templateId,size,createdAt}`，不泄漏内部 `file` 或 `sourceInfo`。
- 新增 `GET /api/resumes/:id/meta`：返回公开字段及 `sourceInfo`；旧记录没有原始信息时返回 `sourceInfo: null`。
- 保留 `GET /api/resumes/:id` 作为原 DOCX 下载地址，避免破坏现有调用。
- 新增 `DELETE /api/resumes/:id`：删除索引与文件，成功返回 204，不存在返回 404。
- 不新增独立 regenerate 路由：历史详情取 `sourceInfo`，修改后复用 `POST /api/generate` 生成新 ID，保留旧版本。
- 统一错误体 `{error,code}`：坏 JSON 400、非法字段 400、超过 2 MiB 413、资源不存在 404、已知路径错误方法 405（附 `Allow`）、存储或未知异常 500。
- 校验普通对象、模板 ID、非空姓名及现有表单字符串字段；优化接口允许空姓名，生成接口必须填写姓名。
- 请求超限不再直接 destroy 导致无响应；CORS 增加 DELETE，并暴露 `X-Resume-Id` 与下载响应头。

## 2. 加固 JSON/docx 持久化

修改 `server/store.mjs`，继续复用 `data/resumes.json` 和 `data/resumes/<id>.docx`：

- `readAll` 仅在数据库 `ENOENT` 时返回空数组；坏 JSON、非数组、权限或磁盘错误必须抛出，禁止当成空历史覆盖。
- 所有新增/删除的读改写进入单进程 Promise 串行队列，避免并发丢记录。
- JSON 使用同目录唯一临时文件写入后 `rename` 原子替换；DOCX 同样先写临时文件再改名。
- 新增记录时若索引提交失败，清理新 DOCX 与临时文件，避免孤儿文件。
- 新增 `getResumeRecord(id)` 供元数据详情使用；`getResume(id)` 继续返回记录和文件字节；新增 `deleteResume(id)`，先原子提交索引，再删除文件，文件已不存在视为已删除。

## 3. 完善前端 API 封装与回退边界

修改 `src/lib/api.js` 和 `src/components/ResumeAgent.jsx`：

- `ApiError` 携带 `status/code/structured`，后端 JSON 错误与代理 HTML/网络故障可区分。
- `generateDocx` 返回 `{bytes,resumeId}`；补充 `getHealth`、`getResumeMeta`、`downloadResume`、`deleteResume`。
- 生成及优化仅在网络失败或无法识别的代理故障时回退本地；后端明确返回的 4xx/5xx 直接显示真实错误，不再静默生成另一份本地文件。
- 在现有大弹窗增加 `history` 阶段和入口：历史列表、下载、删除确认、编辑并生成新版本。
- 编辑时读取 `sourceInfo/templateId`，复用当前问答修改、模板选择和生成流程；旧记录无 `sourceInfo` 时只允许下载/删除。
- 不新增页面，不改变模板预览和 Word 版式逻辑，不做分页、重命名、鉴权或多用户。

## 4. 自动化与端到端验证

扩充 `server/api.test.mjs`：

- 原模板、优化、生成、下载回归继续通过。
- 历史列表 DTO 不含 `file/sourceInfo`；详情可取得 `sourceInfo`；旧数据兼容。
- 使用详情信息修改姓名后再次生成，得到不同 ID，新旧版本均可下载。
- 删除返回 204，之后详情和下载均 404。
- 坏 JSON 400、超大请求 413、非法字段 400、错误方法 405、未知资源 404及稳定错误码。
- 并发生成多份简历后记录无丢失、JSON 可解析。
- 数据库损坏时 API 返回 500，原 DB 内容不被重置，生成失败不遗留新 DOCX。

最终运行全部 `node:test`、157 模板 census（如涉及共享填充逻辑则执行）、`npm run build`；启动前后端后通过 5180 代理验证真实 API。浏览器完成“生成 → 历史出现 → 下载 → 编辑生成新版本 → 删除其一”，并确认后端 4xx 不触发本地下载、断网回退仍可用。
