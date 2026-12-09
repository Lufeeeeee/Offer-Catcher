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

## 3. 验收和回滚

1. 先在服务器本机核对 `/api/health`、首页和预览 API，再用 HTTPS 从浏览器验证。
2. 用测试简历生成同源预览，确认每页都显示、Word 与 PDF 都能下载；更换模板后请重新生成预览。
3. 保留旧版本目录，回滚只切换 Offer Catcher 服务自己的工作目录，不修改其他站点或删除状态目录。不要把旧 `web/data/` 放进发布目录或开放静态访问。
