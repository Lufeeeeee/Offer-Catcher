// 仅发布构建产物；不托管源码、运行目录或任意文件路径。
import { open, realpath } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

const ROOT_FILES = new Set(['index.html', 'favicon.ico', 'apple-touch-icon.png', 'offer-catcher-icon.svg', 'OfferCatcher.apk'])
const ASSET_DIRS = new Set(['assets', 'templates', 'pdfjs', 'avatars', 'robot'])
const TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pfb': 'application/x-font-type1',
  '.bcmap': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.apk': 'application/vnd.android.package-archive',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
}))

function staticAsset(url) {
  let pathname
  try { pathname = decodeURIComponent(url.split('?', 1)[0]) } catch { return null }
  if (pathname === '/') pathname = '/index.html'
  if (!pathname.startsWith('/')) return null
  const parts = pathname.slice(1).split('/')
  if (parts.some((s) => !s || /^[.]|[. ]$|[\\:\x00-\x1f]/.test(s)
    || /^(?:data|owners|node_modules)$/i.test(s)
    || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s))) return null
  if (parts.length === 1 ? !ROOT_FILES.has(parts[0]) : !ASSET_DIRS.has(parts[0])) return null
  const mime = TYPES.get(path.extname(parts.at(-1)).toLowerCase())
  return mime ? { parts, mime } : null
}

export function createStaticWeb(dist) {
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false
    const asset = staticAsset(req.url)
    if (!asset) return false
    let file
    try {
      const root = await realpath(dist)
      if (path.relative(path.join(await realpath(path.dirname(dist)), path.basename(dist)), root)) return false
      const target = path.join(root, ...asset.parts)
      // Reject symlinks (including nested ones) rather than following a build path outside dist.
      if (path.relative(target, await realpath(target))) return false
      file = await open(target, 'r')
      const stats = await file.stat()
      if (!stats.isFile()) return false
      res.writeHead(200, {
        'Content-Type': asset.mime,
        'Content-Length': stats.size,
        // index.html 禁止缓存：重建后哈希 chunk 名变化，旧 html 引用已删除 chunk 会导致动态导入 404
        'Cache-Control': asset.mime.startsWith('text/html') ? 'no-store' : 'no-cache',
      })
      if (req.method === 'HEAD') res.end()
      else await pipeline(file.createReadStream({ autoClose: false }), res)
      return true
    } catch (e) {
      if (!res.headersSent && ['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP', 'EISDIR'].includes(e.code)) return false
      throw e
    } finally {
      await file?.close()
    }
  }
}
