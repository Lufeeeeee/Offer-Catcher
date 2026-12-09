import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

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

const apiTarget = safeApiTarget(process.env.API_TARGET ?? 'http://127.0.0.1:8081')
const localTarget = apiTarget && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(apiTarget).hostname)
const proxy = apiTarget ? {
  ...(localTarget ? { '/api/render-resume': { target: apiTarget, changeOrigin: false, secure: true, proxyTimeout: 90_000 } } : {}),
  '/api': { target: apiTarget, changeOrigin: true, secure: true, proxyTimeout: 20_000 },
} : {}

function keepDocumentRenderingLocal(req, res, next) {
  if (!localTarget && req.url.split('?', 1)[0] === '/api/render-resume') {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(JSON.stringify({ error: '联调代理不会把简历转发到外部渲染器。' }))
  }
  return next()
}

export default defineConfig({
  plugins: [{
    name: 'private-runtime-files',
    configureServer(server) { server.middlewares.use(blockPrivateFiles); server.middlewares.use(keepDocumentRenderingLocal) },
    configurePreviewServer(server) { server.middlewares.use(blockPrivateFiles); server.middlewares.use(keepDocumentRenderingLocal) },
  }, react()],
  server: {
    port: 5174,
    fs: { strict: true, allow: [webRoot], deny: privateFiles },
    proxy,
  },
  preview: {
    port: 4174,
    proxy,
  },
})
