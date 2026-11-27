# 共享 AI 配置：网页管理员设置 + App 自动拉取

## Context（背景）

- 前后端**已共用一个对外端口 8081**（nginx 服务 dist，`/api/` 内部反代 8082），此项无需改动。
- 现状痛点：AI 密钥只存各浏览器 localStorage（[ai.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/lib/ai.js#L6)）；App 完全端侧运行，手机端需单独配置密钥。
- 目标：管理员在网页设置弹窗保存一次共享 AI 配置（baseURL/apiKey/model，密码 **admin123**，用户已确认）；网页本地未配置时与 App 自动使用共享配置；App 仍直接调用 AI 服务商。
- 交付：后端 2 个新接口 + 网页管理员区块 + 云端配置拉取 + 安卓明文放行 + 重建 dist/APK 并更新服务器。

## 一、后端（web/server/）

1. [store.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/server/store.mjs)：末尾补 `export { writeAtomic, enqueue, DATA }`（复用现有原子写 L33-42 与串行队列 L13-17，不重复造）。
2. 新建 `web/server/aiConfig.mjs`：
   - `readSharedConfig()`：读 `DATA/ai-config.json`，ENOENT→null（仿 readAll L19-30）。
   - `saveSharedConfig(cfg)`：`enqueue(() => writeAtomic(...))`。
   - `checkAdminPassword(pwd)`：`env.ADMIN_PASSWORD` > `DATA/admin.json` 的 password > 默认 `'admin123'`。
3. [index.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/server/index.mjs) handle() 兜底 404（L233）前加两条精确路由，复用 readBody/json/HttpError：
   - `GET /api/ai-config` → `{config}`（公开读，App 零配置拉取）。
   - `POST /api/admin/ai-config` → body `{password, baseURL, apiKey, model}`；密码错 `HttpError(401,'ADMIN_AUTH_FAILED')`；三字段须非空字符串≤512 否则 400；成功 `{ok:true}`。密码走 body，CORS 无需改。

## 二、前端（web/src/）

1. 新建 `lib/cloudConfig.js`：`SERVER='http://59.110.70.148:8081'`；`isNative()`（复用 [native.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/lib/native.js#L3-L5)）用绝对地址，否则相对 `/api/ai-config`；缓存键 `offer-catcher-cloud-ai-config`；`fetchCloudConfig()` 8s 超时、失败返回 null 保留旧缓存、成功写缓存；`postAdminConfig()` 仿 [api.js request](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/lib/api.js#L16-L33) 解析错误。
2. [useInterview.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/hooks/useInterview.js#L62-L92)：新增 `cloudConfig` state（初值=缓存）+ 挂载异步 fetch；`effective` = 本地 apiKey 非空→本地，否则共享覆盖 baseURL/apiKey/model、provider:'remote'（保留 enableSearch 等本地项，**只进内存不写 localStorage**）；L92 ref 同步改依赖 effective；返回值新增 `effectiveSettings`、`cloudActive`（`aiSettings` 仍为本地值供设置弹窗编辑）。
3. [SettingsModal.jsx](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/components/SettingsModal.jsx)：新 prop `cloudActive`；远程表单（L85-125）后加"管理员·共享 AI 配置"折叠区：密码+三字段+保存→POST，401 提示密码错误、成功提示已保存；`cloudActive` 且本地 key 空时显示"正在使用管理员共享配置"；L159 保存 disabled 条件追加 `&& !cloudActive`；L145-148 隐私文案补充共享配置存于本项目服务器。
4. [App.jsx](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/App.jsx#L274-L284)：footer engineLabel 与 ResumeAgent 改传 `effectiveSettings`；SettingsModal 透传 `cloudActive`。

## 三、安卓明文 HTTP 放行（关键，否则 App 拉取必失败）

targetSdk 35 默认禁明文，`allowMixedContent:true` 绕不过平台策略。最小修改：
- 新建 `offer_catcher_app/android/app/src/main/res/xml/network_security_config.xml`：`<domain-config cleartextTrafficPermitted="true"><domain>59.110.70.148</domain></domain-config>`（仅放行该 IP）。
- [AndroidManifest.xml](file:///c:/Users/admin/Desktop/Offer%20Catcher/offer_catcher_app/android/app/src/main/AndroidManifest.xml#L4-L10) `<application>` 加 `android:networkSecurityConfig="@xml/network_security_config"`。cap sync 不覆盖 Manifest/res。

## 四、构建与部署

1. 重启本地 dev 后端（后台命令 pgfsiemnjz，旧进程无新路由）；vite dev 自动热更。
2. `offer_catcher_app` 下 `npm run sync`（=vite build→sync-www 排除 apk→cap sync android）；`android\gradlew.bat assembleDebug`（JDK21+SDK35 已就绪）；产物复制为 `web/public/OfferCatcher.apk` 与 `web/dist/OfferCatcher.apk`。
3. 打包 **dist+server+src+scripts+package.json，排除 data/**（保护线上新增简历）；重建临时 SSH/SFTP 助手（上次已删，含凭据用完即删）上传；服务器覆盖解压到 `/www/wwwroot/offer-catcher`（保留 public/templates 符号链接）；`pm2 restart offer-catcher-api`。零新依赖，无需 npm install。

## 验证

- 外网 curl：`GET /api/ai-config`→`{config:null}`；POST 错密码→401；POST admin123+配置→ok 且 GET 回显；服务器生成 data/ai-config.json。
- 首页 index.html 引用新 hash assets；`curl -I /OfferCatcher.apk` Content-Length ≠ 160929820。
- 浏览器实测：设置弹窗管理员保存流程；清空本地 key 后面试/简历 Agent 用共享配置成功。
- 新 APK 真机：无本地配置自动拉共享、AI 面试可用；80 端口福软智答不受影响；服务器旧简历仍在。

## 风险与说明

- `GET /api/ai-config` 公开返回 key 且走明文 HTTP，知 URL 者即可取 key——建议填限额专用 key，后续可升级 HTTPS+域名。
- admin123 为弱口令，可用 env `ADMIN_PASSWORD` 或服务器 `data/admin.json` 覆盖。