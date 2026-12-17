# Offer Catcher · AI 语音面试陪练智能体

把简历或真实职位描述变成一场定向模拟面试，用原话复盘，再重答同一道题。支持语音、文字、157 款 Word 简历模板，以及 Android 离线使用。

- **定向练习**：上传文字版 PDF、粘贴简历文本，或使用设备上已有的可编辑简历。可粘贴招聘信息，核对提取的要求和对应简历片段，再开始面试。
- **同题双答**：在报告中选择「同题再答」。新旧答案使用同一道题和同一版本的检查标准，比较这次补上了哪些信息，不用数字代替能力结论。练习历史在当前设备回看、重练和删除。
- **回写简历**：核对报告中的原话，确认后带回可编辑草稿；不会修改上传的 PDF、替换旧版本或自动补造结果。导出 Word 和保存可编辑版本会分别提示。
- **语音转写**：结束识别后先进入草稿，核对后再发送。语音取决于浏览器或系统服务，可能需要联网；不支持时可以用文字完成全部流程。

前端 React + Vite + Tailwind；可选的共享 AI 与服务端接口使用原生 `node:http`。

## 目录结构

```
一键启动.bat / start.ps1   Windows 一键启动 / 一键部署脚本
README.md                  本说明
docs/                      产品说明文档
web/                       主工程
  src/                     前端源码（含 src/showcase 首页展示组件、src/templates 模板索引）
  server/                  后端 API（node:http，端口 8081）
  public/                  静态资源：templates/ 简历模板库（docx + html）、pdfjs/
  data/                    旧版数据目录，只供管理员离线恢复，不是当前运行目录
  tests/                   单元测试（node --test）
  scripts/                 模板转换/检查工具脚本
  showcase/                独立展示站源码（可选子项目，需单独 npm install）
  package.json             依赖与脚本定义
```

## 环境要求

- Node.js ≥ 18（推荐 20+，已在 24 上验证）与 npm
- Windows 10/11 可直接双击一键脚本；其他系统按「手动启动」操作
- 浏览器 Edge / Chrome（语音面试依赖浏览器语音合成与识别，推荐 Edge）

## 一键启动（Windows 推荐）

双击 `一键启动.bat`，脚本自动完成：检测 Node → 首次运行 `npm install` → 无部署产物时 `npm run build` → 选择模式：

- 选项 1 本地后端：本机启动后端 `http://localhost:8081` + 前端 `http://localhost:4174`，自动打开浏览器
- 选项 2 服务器后端：前端 `:4174` 代理到你输入的 HTTPS 源地址，不再使用预设公网地址。
- 选项 3 重新构建部署

停止服务：关闭一键启动打开的服务窗口。启动器只负责自己启动的本地 API，已经在运行而被复用的后端不会被停止。

## 手动启动（任意系统）

```bash
cd web
npm install
npm run build                                    # 生成 dist
npm run server                                   # 后端 http://localhost:8081
npm run preview -- --port 4174 --strictPort      # 前端 http://localhost:4174
```

开发模式：`npm run dev`（`http://localhost:5174`）。标准本机回环启动、未指定 `API_TARGET` 时，开发入口会启动本机后端或复用已识别的 Offer Catcher API；如指定 `API_TARGET`，必须自行提供那个后端。静态页面或模型供应商地址不能当作 `API_TARGET`。

### 配置共享远程模型

1. 打开工作台的**模型设置 → 共享远程模型**。首次使用应显示「后端已连接，尚未保存共享模型」。若显示未连接，先检查后端和同源 `/api` 代理，不必反复输入密钥。
2. 在**管理员 · 共享 AI 配置**填写四项：该后端的管理员密码、供应商 HTTPS 接口地址、API Key、模型 ID。示例文字不计入填写；使用 OpenAI 时可点「填入 OpenAI 示例地址和模型」再核对。
3. 点**保存共享配置**。后端确认保存后，本机启用共享模式；再点**测试连接**检查真实供应商。其他设备已有可用的服务端配置时，只需点「本机启用共享模型」。

管理员密码优先采用后端进程的 `ADMIN_PASSWORD`。默认数据目录的标准本机开发／一键本地模式若未指定它，使用私有文件 `.offer-catcher-runtime/dev-admin-password.txt` 中的随机密码；请仅在本机打开它，不要截图、提交到 Git 或发到聊天中。独立生产服务、外部后端或自定义数据目录请显式配置至少 12 个字符的 `ADMIN_PASSWORD`。其他供应商的 HTTPS 许可名单及错误排查见[部署说明](docs/deploy.md)。

## 隐私与部署

- 默认使用本地引擎，不向远程模型发送简历或回答。Web 与 Android 的可编辑简历和练习历史保存在当前浏览器或 App 中，不自动同步。清除站点数据或卸载 App 会移除本机记录，重要文档应另存 Word。
- 启用远程 AI 是独立选择：个人模式在当前设备直接连接你选择的服务；共享模式通过 Offer Catcher 后端转发，前端不接收服务密钥。选择远程后，出题与教练功能可能把简历片段和回答发给选定服务。
- 共享模式需管理员在服务端设置至少 12 字符的 `ADMIN_PASSWORD`，然后从 Web 设置保存服务地址、密钥和模型。`AI_SHARED_ALLOWED_ORIGINS` 可配置逗号分隔的 HTTPS 服务源。Web 正式部署使用同源 HTTPS，API 默认监听本机；若开放共享服务，应在部署边缘配置访问控制和使用额度。
- Android 默认可离线使用。需要共享服务时，在打包前设置 `VITE_SHARED_API_ORIGIN` 为你部署的 HTTPS 源地址，再运行 `npm --prefix offer_catcher_app run sync`。不接受远程明文 HTTP。
- 新的服务端数据默认写入项目根目录的 `.offer-catcher-runtime/`，可通过 `OFFER_CATCHER_DATA_DIR` 指定 Web 根目录之外的私有目录。可选服务端简历 API 按所有者凭证隔离。旧 `web/data/` 原样保留，不自动导入或对外提供；若此前启用过共享 AI，请先轮换旧密钥，再录入新配置。

## 简历排版预览

「本机内容预览」仅供核对内容，不代表最终 Word 排版。进入生成简历预览页时，若服务端已启用同源排版，会自动生成一次最终 DOCX，并用同一份文件转换 PDF；也可点击「生成同源预览」重新生成。浏览器显示该 PDF，导出 Word 时复用其源文件。「导出固定版式 PDF」下载的就是预览文件；如果要在不同设备上保持同样的分页和位置，建议提交 PDF。编辑内容或换模板后，需要重新生成同源预览。

本地 Windows 可用已安装的 Microsoft Word 渲染。一键启动的本地模式会启用这个功能；手动构建后也可从项目根目录运行 `node web/scripts/serve-local.mjs`。在线部署见 [独立部署说明](docs/deploy.md)：Linux 用 LibreOffice 渲染，网页须使用 HTTPS。同源预览不会把文件写进服务器历史，也不使用远程 AI。离线和 Android 可正常使用内容预览与 Word 导出。

## 测试

```bash
cd web
npm test        # node --test，覆盖引擎、docx 填充、后端 API 等
```

## 端口一览

| 端口 | 用途 |
| ---- | ---- |
| 8081 | 后端 API |
| 4174 | 前端（preview，一键脚本默认） |
| 5174 | 前端（dev 模式） |

## 说明与常见问题

- 压缩包不含 `node_modules` 与 `dist`：一键脚本首次运行自动安装依赖并构建；手动启动按上文执行。
- Android 安装包 `OfferCatcher.apk`（约 153MB）为二进制产物，未随代码包附带；首页「Android 下载」按钮指向 `/OfferCatcher.apk`，如需要请将 APK 放入 `web/public/` 后重新构建。Android 版为 Web 版的 Capacitor 封装，不影响 Web 版完整运行。
- 语音面试需系统音量开启、浏览器支持语音能力；无麦克风权限时可使用文字模式。
- 端口被占用时关闭占用进程，或改用 `--port` 指定其他端口。
- 一键脚本已用 `-ExecutionPolicy Bypass` 调用 PowerShell，无需手动改执行策略。
