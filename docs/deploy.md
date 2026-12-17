# 独立部署 Offer Catcher

生产服务用一个 Node 进程在同一个端口提供网页和 API。发布包不包含旧简历目录、运行数据库、环境文件、密钥或测试文件。

## 1. 服务器预检

先用已经验证主机指纹的 SSH 密钥登录。检查 `node --version`（推荐 Node 22 及以上）、`command -v soffice`（需要 PDF 同源预览时）以及目标端口：

```sh
ss -ltn 'sport = :8081'
```

如果有任何监听记录，停止部署，确认现有服务归属。不停止现有进程，不覆盖已有站点目录、默认虚拟主机、代理或防火墙配置，也不自动改用其他端口。

## 2. 从独立目录启动

在项目根目录构建网页，再运行 `node web/scripts/package-release.mjs`。上传 `release/offer-catcher-web.tar.gz`，解包到 Offer Catcher 自己的空版本目录。不要解包到现有网站根目录。选择一个仅此服务账号可写的状态目录，且不要放在解包目录或任一静态目录下。

服务启动示例（参数为示例路径，按实际环境设置）：

```sh
HOST=127.0.0.1 PORT=8081 OFFER_CATCHER_SERVE_WEB=1 OFFER_CATCHER_RENDER_RESUME=1 OFFER_CATCHER_DATA_DIR=/var/lib/offer-catcher node server/index.mjs
```

生产可把该命令放到专用进程服务中，以非 root 账号运行。同源 HTTPS 反向代理只为 Offer Catcher 配置独立域名或已有代理中的专属入口，并保留浏览器的 `Host` 请求头。不要改其他站点配置。若启用同源预览，给渲染请求至少 90 秒的代理超时；安装 LibreOffice Writer 和项目模板所需字体（至少应有中文字体）。本机不具备渲染器时可关闭 `OFFER_CATCHER_RENDER_RESUME`，本机内容预览和 Word 导出仍可使用。共享 AI 是另一个可选配置，部署网站不需要把任何密钥打进发布包。

## 配置共享远程模型（可选）

网页「AI 引擎设置」里的**服务器配置**和**本机使用模式**是两回事。正式部署请先在实际运行 Node 后端的进程环境中设置 `ADMIN_PASSWORD`（至少 12 个字符），然后重启后端；不要使用 `VITE_` 前缀、写进前端源码或把密码发给使用者。生产服务不会自动生成管理员密码。

1. 网页与后端使用同源 HTTPS。`GET /api/health` 应返回 `service: "offer-catcher-api"`；`GET /api/ai-config` 返回 `{"config":null}` 表示后端已连接、尚未配置，**不是网络故障**。
2. 在「共享远程模型 → 管理员 · 共享 AI 配置」填**管理员密码、供应商 Base URL、API Key、模型 ID**，点击「保存共享配置」。这是替换服务器配置的操作；初次保存和替换都要填实际密钥，不能取回原密钥。
3. 保存成功不等于上游可用。再点「测试连接」；只发送一条固定测试消息，不发送简历。其他设备只需选择「本机启用共享模型」，不需要输入管理员密码或 API Key。

默认允许 OpenAI、DeepSeek 和 DashScope 的内置 HTTPS 服务源；使用其他兼容供应商时，在后端设置 `AI_SHARED_ALLOWED_ORIGINS`，值为逗号分隔的**确切 HTTPS 源**（域名及可选端口，不含路径），然后重启。该变量替换默认列表，不是追加；网页中的 Base URL 则可以包含版本路径或完整的 `/chat/completions`。`API_TARGET` 指向 Offer Catcher 后端，不是供应商接口。

如果界面显示“未连接到共享后端”，先检查反向代理和 API 进程；“未启用管理功能”表示这个后端没有有效的 `ADMIN_PASSWORD`；“管理员密码不正确”与“接口域名不在许可名单”分别是鉴权和地址限制，不应通过放开所有域名或关闭鉴权来解决。

## 3. 验收和回滚

1. 先在服务器本机核对 `/api/health`、首页和预览 API，再用 HTTPS 从浏览器验证。
2. 用测试简历生成同源预览，确认每页都显示、Word 与 PDF 都能下载；更换模板后请重新生成预览。
3. 保留旧版本目录，回滚只切换 Offer Catcher 服务自己的工作目录，不修改其他站点或删除状态目录。不要把旧 `web/data/` 放进发布目录或开放静态访问。
