# Offer Catcher 原生 Android 客户端（Kotlin + Jetpack Compose）

本目录是 Offer Catcher 手机端的**原生 Android 实现**，与旧的 Capacitor WebView 套壳工程（`../android`）并存、互不影响。
应用包名沿用 `com.offercatcher.app`，可直接覆盖安装旧版（同调试签名时）或独立安装。

- 语言 / UI：Kotlin 2.0.21 + Jetpack Compose（Material 3，Compose BOM 2024.10.01）
- 构建：AGP 8.7.2、Gradle 8.11.1（wrapper 已随工程提供）、JDK 17+（本机 JDK 21 可用）
- SDK：minSdk 26、targetSdk / compileSdk 35
- 网络：Retrofit 2.11 + OkHttp 4.12（Gson 转换器），仅 HTTPS，信任系统 CA
- 存储：DataStore Preferences（会话、简历草稿、长期记忆、模型与偏好以 JSON 持久化）
- 语音：Android `SpeechRecognizer`（语音转文字进草稿）+ `TextToSpeech`（朗读面试官题目 / 回复）
- 版本：`versionCode 7`、`versionName 1.6`（见 `app/build.gradle.kts`）

## 构建与校验

```powershell
cd offer_catcher_app\android-native
.\gradlew.bat :app:assembleDebug --console=plain
```

产物：`app/build/outputs/apk/debug/app-debug.apk`

```powershell
$bt = "C:\Users\admin\AppData\Local\Android\Sdk\build-tools\35.0.0"
& "$bt\aapt2.exe" dump badging app\build\outputs\apk\debug\app-debug.apk
& "$bt\apksigner.bat" verify --print-certs app\build\outputs\apk\debug\app-debug.apk
```

## 工程结构

```
app/src/main/java/com/offercatcher/app/
  OfferCatcherApp.kt            应用入口（初始化 PDFBox 资源）
  MainActivity.kt               单 Activity，edge-to-edge，录音权限申请、文件分享
  data/
    Models.kt                   后端 DTO + 本地数据模型（会话/消息/草稿/练习/记忆/模型）
    ApiService.kt               Retrofit 接口 + OkHttp 客户端 + 错误文案
    LocalStore.kt               DataStore 持久化（会话、简历草稿、长期记忆、模型设置）
    Repository.kt               后端调用（/api/*）、自定义模型直连、APK 下载
    ChatViewModel.kt            全部状态与业务：发送/停止/重新生成/编辑、各 Agent 调度与执行、更新检查
  agents/
    Registry.kt                 Agent / 技能注册表（与网页 registry.js 对齐）
    Router.kt                   自动调度意图识别（规则移植自网页 router.js）
    ResumeIntake.kt             简历填写模板解析/格式化/纯文本构建
    ResumeText.kt               9 项简历文字优化（移植自网页 resumeText.js，保留原文数字、不编造）
    InterviewEngine.kt          本地质量评估、地狱模式判定（HELL_PASS_LINE=70）、五维评分与复盘图表数据
    Prompts.kt                  各 Agent 系统提示词与 JSON 出题解析
    StreamReveal.kt             可视化流式节奏（与网页 streamReveal.js 一致）
    Markdown.kt                 轻量 Markdown 解析（标题/列表/引用/代码块/表格/行内格式）
  voice/
    SpeechRecognizerManager.kt  SpeechRecognizer 封装（部分结果 + 最终结果/错误码）
    TtsController.kt            TextToSpeech 封装（中文、语速、状态回调）
  util/AttachmentReader.kt      PDF(PDFBox-Android) / DOCX / TXT / MD 附件文本提取
  update/ApkInstaller.kt        REQUEST_INSTALL_PACKAGES 检查 + FileProvider 调起系统安装器
  ui/
    theme/Theme.kt              与网页一致的浅色设计令牌（主色 #5157F6）
    Components.kt               Agent 头像、Markdown 渲染、代码块复制、按钮/卡片等
    ChatScreen.kt               顶栏、欢迎页、消息卡片、思考面板、输入框（附件/技能/模式/模型/语音/发送停止）
    Drawers.kt                  左侧功能导航抽屉 + 右侧历史会话抽屉（搜索/筛选/置顶/重命名/删除）
    Screens.kt                  简历模板库（预览/筛选/下载）、练习记录（含复盘图表）、长期记忆、系统设置、个人中心、更新弹窗、轻提示
    TemplatePreview.kt          PDFBox 本地渲染模板第一页 + 模板库浏览对话框/大图预览对话框
    ReportCharts.kt             复盘可视化 Canvas 图表（五维雷达、逐轮趋势折线、不足分布环形图）
    AppRoot.kt                  页面路由、抽屉、返回键处理、启动自动检查更新
```

## 与后端接口的对应关系

默认服务器：`https://59.110.70.148:8081/`（可在「系统设置 → 后端服务」修改，仅接受 HTTPS，使用系统证书校验，`network_security_config.xml` 禁止明文）。

| 后端接口 | 客户端位置 | 说明 |
| --- | --- | --- |
| `GET /api/health` | `ApiService.health()`，设置页「测试连接」 | 返回 `{ok, service, templates}`，用于诊断连接 |
| `GET /api/ai-config` | `ApiService.aiConfig()` → `Repository.aiAvailable()` | 返回 `{config:{available:true}\|null}`；决定「共享远程模型」是否可用 |
| `POST /api/ai/chat` | `ApiService.chat()` → `Repository.remoteChat()` | 请求 `{messages:[{role,content}], temperature}`，返回 `{text}`。后端为非流式 JSON，客户端用 `StreamReveal`（20ms/帧，按剩余长度 3–48 字）逐段展示实现可视化流式；停止生成可中断揭示并保留已显示内容 |
| `GET /api/templates` | `ApiService.templates()` | 157 款模板列表；启动时拉取，失败回退内置 6 款；用于模板选择卡与「我的简历」换模板 |
| `POST /api/generate` | `ApiService.generate(owner, body)` | 头部 `X-Resume-Owner`（本机生成并持久化的 64 位十六进制 token，对齐后端 `ownerHash` 校验）；请求 `{templateId, info}`；响应为 docx 二进制，保存到 `Android/data/com.offercatcher.app/files/OfferCatcher/` 并通过 FileProvider 分享/保存 |
| `POST /api/render-resume` | `ApiService.renderResume(body)` | 请求 `{templateId, info}`，返回 `{docx(base64), pdf(base64), renderer}`；客户端解码 `pdf` 保存并分享 |
| `GET /api/app-version` | `ApiService.appVersion()` | 返回 `{ok, versionCode, versionName, apkUrl, releaseNotes, force, publishedAt}`；与 `BuildConfig.VERSION_CODE` 比较 |
| `GET /OfferCatcher.apk` | `ApiService.download(url)` | 更新下载：流式写入 `cacheDir/updates/*.part` 后改名，显示进度百分比 |

### 自定义模型（可选）
「系统设置 → 模型设置 → 自定义模型」可添加 OpenAI 兼容接口（名称、Base URL、API Key、模型 ID、倍率）。
`Repository.remoteChat` 直连 `<baseURL>/chat/completions`（与网页 `customEndpoint` 规则一致），仅允许 HTTPS（本机回环可用 HTTP），请求体含 `model/messages/temperature/stream:false`，读取 `choices[0].message.content`。密钥仅保存在本机 DataStore。

### 错误处理
- 后端错误体 `{error, code}` 会解析为 `ApiException` 并展示中文提示；网络/超时/SSL 有对应文案。
- 远程模型失败时，多数 Agent 自动回退到本地规则输出（如简历诊断、回答点评、STAR 优化、岗位匹配、面试题库）；AI 问答在无模型时提示到「系统设置」配置，但常见话题仍由本地基础问答回答。

## 功能清单（对照完成标准）

1. **原生 Compose UI**
   - 左侧抽屉功能导航：AI 问答、我的简历、练习记录、长期记忆、系统设置、个人中心。
   - 中间对话：Markdown 渲染（标题、段落、列表、引用、分隔线、行内代码/粗体/斜体/删除线/链接）、深色代码块（带语言标签与一键复制）、横向滚动表格；思考过程面板（理解需求 → AI 调度 → Agent 思考 → 生成回答）；可视化逐字流式输出；消息复制、重新生成（最后一条）、编辑并重新发送（用户消息，截断后续并重发）。
   - 右侧历史会话抽屉：搜索（标题+消息内容）、按类型筛选（全部/问答/简历/面试/复盘/岗位）、置顶/取消置顶、重命名、删除（带确认）、按今天/昨天/最近七天/更早分组。
   - 输入框：附件选择（PDF/DOCX/TXT/MD，读取正文进入待发送 token）、自动调度/手动选 Agent（「＋」菜单含 6 个 Agent 及技能，以及上下文快捷语）、模式切换、模型选择（共享远程模型 / 自定义模型）、原生语音输入、发送/停止。
   - 卡片：面试题卡（回答并追问 / 深度追问 / 要一点提示 / 即时点评 / 朗读）、简历模板库预览下载卡、岗位匹配卡、复盘总结卡（含图表）、错误卡（重试 / 去配置）。
2. **网络层**：见上表。
3. **原生语音**：输入框麦克风按钮，首次申请 `RECORD_AUDIO` 权限；`SpeechRecognizer`（zh-CN，部分结果实时显示在提示条）结束后把最终文本合并进草稿（不自动发送）；面试官新题默认用 `TextToSpeech` 朗读（可在设置关闭或调整语速），每条面试题与 AI 回复也可手动朗读/停止。
4. **本地存储**：DataStore 保存会话历史与当前会话 id、简历草稿与历史版本、练习记录、长期记忆、自定义模型、偏好设置、更新忽略版本号。
5. **原生检查更新**：启动与回到前台时静默检查，发现新版本弹窗（强制更新不可跳过）；手动检查显示结果；下载 APK 带进度；通过 `FileProvider`（authority `com.offercatcher.app.fileprovider`）调起系统安装器；未授权「安装未知应用」时跳转系统设置并在返回后继续安装。
6. **AndroidManifest**：`INTERNET`、`ACCESS_NETWORK_STATE`、`RECORD_AUDIO`、`MODIFY_AUDIO_SETTINGS`、`REQUEST_INSTALL_PACKAGES`；`queries` 声明识别服务与 TTS 服务；`networkSecurityConfig` 禁止明文；minSdk 26 / targetSdk 35。
7. **构建校验**：Gradle wrapper 8.11.1 + AGP 8.7.2；debug APK 用 `aapt2 dump badging` 与 `apksigner verify` 校验（见构建日志与交接说明）。
8. **版本同步**：`web/public/app-version.json` 更新为 `versionCode 7 / versionName 1.6`；新 APK 同步到 `offer_catcher_app/OfferCatcher.apk` 与 `web/public/OfferCatcher.apk`。

## 简历模板库与简历 Agent（与网页 a89d459 / 9646f65 同步）

- **简历模板库（预览挑选，不再有整包 zip）**：左侧抽屉「简历模板库」入口，或在对话中发送「简历模板库」「下载简历模板」。
  - `GET /api/templates` 返回 `downloadUrl`（`/templates/docx/{id}.docx`）、`fileName`、`previewUrl`（`/templates/pdf/{id}.pdf`）、`htmlUrl`（`/templates/{id}.html`）。
  - 浏览对话框：搜索 + 色系/版式筛选 + 3 列缩略图网格（PDFBox-Android 本地渲染每款模板第一页 PDF，最多 3 个并发、内存缓存）；点击模板查看大图预览，点「下载此模板」仅下载所选 docx。已彻底移除 `/templates/单页简历326款.zip` 与「下载全部模板」。
  - 下载完成后优先用系统 `ACTION_VIEW`（FileProvider）交给 WPS/文件管理打开，无可用应用时回退系统分享面板。
- **简历 Agent 不创建简历**：
  - `resume.generate`（「生成简历模板」）：输出 9 项填写模板文字（带 `quickFill` 标记）+ 模板库下载卡片（推荐 6 款 + 打开模板库）。
  - `resume.optimize`（用户填写后发送 / 「优化我的简历文字」）：本地优化 + 可选远程润色（仅当可解析 ≥3 字段且未新增原文之外的数字才采用，否则回退本地），只输出可复制的简历文字。
  - `resume.templates`：模板库预览下载卡片；`resume.history`：当前优化文字 + 模板库卡片；`resume.analyze` / `resume.modify` / `resume.fromInterview` 只做文字审阅与润色。
  - `job.prepare` 一键求职准备只输出岗位匹配结论 + 简历诊断与优化文字建议 + 面试题，不生成简历文件。
- **快捷输入**：9 项简历模板消息（含 `resume-preview` 文字卡）带「快捷输入」按钮，点击把 9 项模板预填进输入框（已有内容时追加，已包含模板时不重复）并聚焦输入框。
- **地狱模式（difficulty hell / tier 4）**：在「模拟面试」模式下点输入框模式菜单勾选「地狱模式（直接淘汰）」，或发送「地狱模式 / 高压模式 / 毒舌面试」自动开启。`InterviewEngine.HELL_PASS_LINE = 70`，`isHellRejected = evasive || stuffing || score < 70`：回答不满意时只输出「…对不起，下一位。」，随即「面试到此结束。」并直接生成复盘摘要（不再给第二次机会）；通过时给出毒舌点评 + 更尖锐的下一问；开场白为「…不会再给第二次机会」。提示词中明确要求绝不说「再给一次机会」。
- **复盘可视化（Canvas）**：练习记录页「最近练习复盘报告」与 `coach-summary` 卡片展示五维能力雷达（专业能力/表达逻辑/抗压韧性/量化证据/结构条理）、能力条、逐轮回答质量趋势折线、回答不足分布环形图（缺少量化数据/结构条理/回答偏短/回避敷衍 + 练习标准未体现要素）。

## 与网页端行为差异 / 未完成项

- **共享模型路由**：网页在统一模式下会把无法本地命中的请求交给模型做「调度 JSON 猜测」；原生端使用移植的规则路由（`Router.kt`），未命中时直接交给 AI 问答（qa.chat），效果等价且更省一次请求。
- **面试「完整模拟面试」经典流程**（分阶段录音、五维评分、同题再答、完整报告）未在原生端重建；原生端以对话式模拟面试（出题/追问/点评/提示/计划）+ 练习记录 + 复盘教练替代。
- **简历 Agent 的对话式字段修改**：AI 修改文字后通过解析输出中的「字段：值」格式更新当前简历文字；若模型未按字段格式输出，则仅展示修改文本，已保存文字保持原样。
- **简历模板**：模板仅提供 Word/ZIP 下载，不再用模板生成或预览简历（与网页一致）。
- **附件**：支持 PDF（PDFBox-Android 文本提取，扫描版不支持）、DOCX（解析 `word/document.xml`）、TXT/MD/CSV/JSON；不支持图片/OCR 与旧版 `.doc`。
- **长期记忆**：原生端保存键值条目（简历确认后自动写入姓名/意向/教育/技能，面试练习自动写入薄弱项，个人中心/记忆页可手动增删）；未移植网页的完整 `agentMemory.js` 结构与偏好字段。
- **自定义模型流式**：原生端自定义模型固定 `stream:false` 后本地逐字揭示，未实现 SSE 增量解析。
- **DataStore 与 Room**：采用 DataStore Preferences（JSON 载荷）而非 Room 数据库，满足本地持久化要求；若后续数据量增大可平滑迁移到 Room。
- **未在真机/模拟器上运行验证**：本机无可用模拟器，仅完成编译、APK 结构/签名校验与接口联调（health / ai-config / ai/chat / templates / generate / render-resume / app-version 均用脚本验证过请求格式）。
- **签名**：使用 Android 调试签名（与旧 Capacitor APK 相同 debug keystore 时可直接覆盖安装）；正式发布建议配置 release keystore。
