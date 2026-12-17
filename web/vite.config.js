import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { isLoopbackAddress, LOCAL_API_PORT, LocalApiError, startLocalDevApi, verifiedLocalAgent } from './scripts/local-dev-api.mjs'

const webRoot = fileURLToPath(new URL('.', import.meta.url))
const privateFiles = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/.offer-catcher-runtime/**']

export function safeApiTarget(value) {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.href !== `${url.origin}/`) return null
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? url.origin : null
  } catch {
    return null
  }
}

export function blockPrivateFiles(req, res, next) {
  let pathname
  try {
    pathname = decodeURIComponent(req.url.split('?', 1)[0]).replace(/\\/g, '/').toLowerCase()
  } catch {
    res.writeHead(400)
    return res.end()
  }
  // 拒绝静态访问；包括 Vite 的 /@fs、?raw/导入及预览服务。
  if (pathname.split('/').map((part) => part.replace(/[ .]+$/, '')).some((part) => part === 'data' || part === '.git'
    || part === '.offer-catcher-runtime' || /^\.env(?:$|\.)/.test(part))) {
    res.writeHead(404)
    return res.end()
  }
  return next()
}

function unreachable(res, error) {
  if (!res?.writeHead || res.writableEnded || res.destroyed) return
  if (res.headersSent) return res.destroy()
  res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ code: 'API_BACKEND_UNREACHABLE', error }))
}

export function apiIntegration(env, start = startLocalDevApi) {
  const explicit = env.API_TARGET !== undefined
  const target = safeApiTarget(explicit ? env.API_TARGET : `http://127.0.0.1:${LOCAL_API_PORT}`)
  const local = target && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(target).hostname)
  const agent = local ? verifiedLocalAgent(target) : undefined
  const connectionError = explicit ? '无法连接 API_TARGET 指定的后端，请检查目标服务、地址和 TLS 配置。'
    : `未连接到本机 Offer Catcher API，请检查端口 ${LOCAL_API_PORT} 和启动终端；开发时可运行 npm run dev。`
  const options = { target, secure: true, agent, configure(proxy) {
    proxy.on('error', (_err, _req, res) => unreachable(res, connectionError))
  } }
  const proxy = target ? {
    ...(local ? { '/api/render-resume': { ...options, changeOrigin: false, proxyTimeout: 90_000 } } : {}),
    '/api': { ...options, changeOrigin: true, proxyTimeout: 20_000 },
  } : {}

  function install(server, preview) {
    const { httpServer, config, middlewares } = server
    let failure = target ? null : 'API_TARGET 无效：请指定 HTTPS 源地址或本机 HTTP 源地址，不含账号、路径、查询和片段。'
    let ready, backend, closed = false
    if (failure) config.logger.error(`[api] ${failure}`)
    const onListening = () => {
      if (explicit || closed) return
      if (!isLoopbackAddress(httpServer?.address()?.address)) {
        failure = '非回环监听不能隐式代理本机 API；请显式设置安全的 API_TARGET 并重启。'
        config.logger.warn(`[api] ${failure}`)
        return
      }
      const localMode = preview ? config.mode === 'desktop-local' && env.NODE_ENV === 'development' : config.mode === 'development'
      if (!localMode || config.isProduction || (env.NODE_ENV !== undefined && env.NODE_ENV !== 'development')) return
      ready = start({ env }).then(async (handle) => {
        backend = handle
        if (closed) await handle.close()
        else config.logger.info(`[api] ${handle.notice}`)
      }).catch((error) => {
        failure = error instanceof LocalApiError ? error.message : '本机 API 启动失败；请检查后端依赖、数据目录与权限，然后重启。'
        config.logger.error(`[api] ${failure}`)
      })
    }
    // 以实际监听地址为准；前端端口冲突、构建和中间件模式不应生成凭据。
    if (!httpServer) { if (!explicit) failure = '中间件模式需要显式设置 API_TARGET。' }
    else {
      if (httpServer.listening) onListening()
      else httpServer.once('listening', onListening)
      httpServer.once('close', () => { closed = true; agent?.destroy(); void backend?.close() })
    }
    middlewares.use(blockPrivateFiles)
    middlewares.use(async (req, res, next) => {
      if (!req.url.startsWith('/api')) return next()
      if (ready) await ready
      if (failure) return unreachable(res, failure)
      if (!local && ['/api/render-resume', '/api/preview'].includes(new URL(req.url, 'http://localhost').pathname)) {
        res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        return res.end(JSON.stringify({ error: '联调代理不会把简历转发到外部渲染器。' }))
      }
      return next()
    })
  }
  return { proxy, plugin: {
    name: 'offer-catcher-local-api',
    configureServer(server) { install(server, false) },
    configurePreviewServer(server) { install(server, true) },
  } }
}

export default defineConfig(() => {
  const { plugin, proxy } = apiIntegration(process.env)
  return {
    plugins: [plugin, react()],
    server: { port: 5174, fs: { strict: true, allow: [webRoot], deny: privateFiles }, proxy },
    preview: { port: 4174, proxy },
  }
})
