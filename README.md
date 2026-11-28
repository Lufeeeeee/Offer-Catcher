# Offer Catcher · AI 语音面试陪练智能体

可运行代码工程。上传简历 → AI 面试官语音/文字模拟面试 → 教练复盘报告；另含简历 Agent（模板库一键生成 Word 简历）。
前端 React 18 + Vite 6 + Tailwind 3；后端为原生 `node:http` 服务（零额外依赖）；数据库为 JSON 文件存储（随包附带）。

## 目录结构

```
一键启动.bat / start.ps1   Windows 一键启动 / 一键部署脚本
README.md                  本说明
docs/                      产品说明文档
web/                       主工程
  src/                     前端源码（含 src/showcase 首页展示组件、src/templates 模板索引）
  server/                  后端 API（node:http，端口 8081）
  public/                  静态资源：templates/ 简历模板库（docx + html）、pdfjs/
  data/                    数据库：resumes.json 索引 + resumes/*.docx 简历原件（含示例数据）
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
- 选项 2 服务器后端：前端 `:4174` 代理到公共服务器 `59.110.70.148:8081`（需服务器在线）
- 选项 3 重新构建部署

停止服务：关闭 OC-Backend / OC-Frontend 两个命令窗口即可。

## 手动启动（任意系统）

```bash
cd web
npm install
npm run build                                    # 生成 dist
npm run server                                   # 后端 http://localhost:8081
npm run preview -- --port 4174 --strictPort      # 前端 http://localhost:4174
```

开发模式：`npm run dev`（`http://localhost:5174`，`/api` 默认代理到本地后端；环境变量 `API_TARGET` 可改代理目标）。

## 数据库与配置说明

- 数据库位于 `web/data/`：`resumes.json` 为简历历史索引，`resumes/<id>.docx` 为简历原件，原子写入保证一致性；包内已附示例数据。
- 环境变量 `OFFER_CATCHER_DATA_DIR` 可指定其他数据目录。
- 共享 AI 配置：网页「设置」中保存后写入 `data/ai-config.json`，全体用户共享；管理员密码优先级：环境变量 `ADMIN_PASSWORD` > `data/admin.json` > 默认 `admin123`。
- 未配置云端模型时，面试与复盘可走内置本地引擎；配置后由远程大模型增强评分与追问。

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
