// 简历 Agent 后端：原生 node:http，零新增依赖。
// 功能点：模板服务 / 内容优化 / Word 生成（复用 docxFill）/ 简历历史与下载（JSON 持久化）。
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fillDocx } from '../src/lib/docxFill.js'
import { buildSections, optimizeResume } from '../src/lib/resumeOptimize.js'
import { agentFileName } from '../src/lib/resumeAgent.js'
import { catalogTemplates } from '../src/lib/templateCatalog.js'
import { createResumeStore, ownerHash, resolveDataDir } from './store.mjs'
import { createPreviewRenderer, renderWordPdf, WordPdfError } from './wordPdf.mjs'
import { createStaticWeb } from './staticWeb.mjs'
import { createAppVersionReader, normalizeAppVersion, resolveAppVersionFile } from './appVersion.mjs'
import { decodePhotoData } from '../src/lib/photo.js'
import { runAgentChat } from './agentChat.mjs'
import { createSharedAI, SharedAiError } from './aiConfig.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const templates = catalogTemplates(JSON.parse(await readFile(path.join(ROOT, 'src/templates/index.json'), 'utf8')))

// 仅注入给 fillDocx 的磁盘资源读取器，不覆盖 Node 原生 fetch。
async function diskFetch(url) {
  const p = String(url)
  if (!p.startsWith('/templates/')) throw new Error('unsupported asset: ' + p)
  const buf = await readFile(path.join(ROOT, 'public', decodeURIComponent(p)))
  return new Response(buf)
}

const MAX_BODY = 2 * 1024 * 1024
const INFO_FIELDS = ['name', 'age', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw', 'phone', 'email', 'photoData', 'photoMime']
const RENDER_INFO_FIELDS = new Set([...INFO_FIELDS, 'sourceFaithful'])
const MAX_RENDER_TEXT_BYTES = 64 * 1024

class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
function errorJson(res, status, code, message) {
  return json(res, status, { error: message, code })
}
function methodNotAllowed(res, allow) {
  res.setHeader('Allow', allow)
  return errorJson(res, 405, 'METHOD_NOT_ALLOWED', '请求方法不允许')
}
function sendDocx(res, bytes, filename, resumeId) {
  res.writeHead(200, {
    'Content-Type': DOCX,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    ...(resumeId ? { 'X-Resume-Id': resumeId } : {}),
  })
  res.end(Buffer.from(bytes))
}
function readBody(req, limit = MAX_BODY) {
  const tooLarge = () => new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体超过大小限制')
  if (req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    req.resume()
    throw new HttpError(415, 'INVALID_CONTENT_TYPE', '请求体必须使用 application/json')
  }
  if (Number(req.headers['content-length']) > limit) {
    req.resume()
    throw tooLarge()
  }
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      if (size > limit) return
      size += chunk.length
      if (size > limit) {
        chunks.length = 0
        reject(tooLarge())
      } else chunks.push(chunk)
    })
    req.on('end', () => {
      if (size > limit) return
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(new HttpError(400, 'INVALID_JSON', '请求体必须是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function requireOwner(req) {
  const owner = ownerHash(req.headers['x-resume-owner'])
  if (!owner) throw new HttpError(401, 'RESUME_OWNER_REQUIRED', '需要有效的简历所有者凭据')
  return owner
}

function rateLimit(perIP, total) {
  let resetAt = 0
  let count = 0
  const callers = new Map()
  return (req) => {
    const now = Date.now()
    if (now >= resetAt) {
      resetAt = now + 60_000
      count = 0
      callers.clear()
    }
    // 仅信任套接字连接；不要读取可伪造的转发报头。
    const ip = req.socket.remoteAddress
    const prior = callers.get(ip) || 0
    if (count >= total || prior >= perIP) throw new HttpError(429, 'RATE_LIMITED', '操作过于频繁，请稍后重试')
    count += 1
    callers.set(ip, prior + 1)
  }
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function validateInfo(value, requireName = false) {
  if (!isObject(value)) throw new HttpError(400, 'VALIDATION_ERROR', 'info 必须是对象')
  for (const key of INFO_FIELDS) {
    if (value[key] !== undefined && typeof value[key] !== 'string') {
      throw new HttpError(400, 'VALIDATION_ERROR', `info.${key} 必须是字符串`)
    }
  }
  if (requireName && !String(value.name || '').trim()) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'info.name 不能为空')
  }
  if (value.sourceFaithful !== undefined && typeof value.sourceFaithful !== 'boolean') {
    throw new HttpError(400, 'VALIDATION_ERROR', 'info.sourceFaithful 必须是布尔值')
  }
  const info = Object.fromEntries(INFO_FIELDS.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]))
  if (value.sourceFaithful === true) info.sourceFaithful = true
  return info
}
function publicResume(rec) {
  return {
    id: rec.id,
    name: rec.name,
    intent: rec.intent || '',
    templateId: rec.templateId,
    size: rec.size,
    createdAt: rec.createdAt,
  }
}
function routeId(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new HttpError(400, 'VALIDATION_ERROR', '资源 ID 编码无效')
  }
}

function validateRenderInput(body, info) {
  if (body.templateId.length > 64 || Object.keys(body).some((key) => key !== 'templateId' && key !== 'info')
    || Object.keys(body.info).some((key) => !RENDER_INFO_FIELDS.has(key))) {
    throw new HttpError(400, 'VALIDATION_ERROR', '渲染仅接受内置模板 ID 与简历填写字段')
  }
  const text = INFO_FIELDS.filter((key) => key !== 'photoData').map((key) => info[key] || '').join('')
  if (Buffer.byteLength(text) > MAX_RENDER_TEXT_BYTES) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '简历文字超过大小限制')
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\u{FFFE}\u{FFFF}]/u.test(text)) {
    throw new HttpError(400, 'VALIDATION_ERROR', '简历文字包含无效字符')
  }
}

function validateRenderPhoto(bytes) {
  if (!bytes) return
  // 在交给排版进程之前限制解码像素数，兼容现有浏览器生成的 PNG 头像。
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length >= 33 && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
    const width = view.getUint32(16)
    const height = view.getUint32(20)
    if (width > 0 && height > 0 && width <= 4096 && height <= 4096 && width * height <= 4 * 1024 * 1024) return
  }
  throw new HttpError(400, 'INVALID_PHOTO', '头像 PNG 尺寸无效或过大')
}

function requireFirstParty(req) {
  const { origin, host, 'sec-fetch-site': site } = req.headers
  if (!site || site === 'same-origin') {
    if (origin === undefined) return
    try {
      const parsed = new URL(origin)
      if (['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin
        && new URL(`${parsed.protocol}//${host}`).origin === origin) return
    } catch { /* 无效的 Origin 一律拒绝 */ }
  }
  throw new HttpError(403, 'CROSS_ORIGIN_PREVIEW', '简历渲染仅支持同源请求')
}

async function makeResume(req, { exact = false } = {}) {
  const body = await readBody(req)
  if (!isObject(body) || typeof body.templateId !== 'string' || !body.templateId.trim()) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'templateId 不能为空')
  }
  const info = validateInfo(body.info, true)
  if (exact) {
    validateRenderInput(body, info)
    info.sourceFaithful = true
  }
  const t = templates.find((x) => x.id === body.templateId)
  if (!t) throw new HttpError(404, 'TEMPLATE_NOT_FOUND', '模板不存在')
  let photoBytes
  try {
    photoBytes = decodePhotoData(info.photoData, info.photoMime) || undefined
  } catch (e) {
    throw new HttpError(400, 'INVALID_PHOTO', e.message)
  }
  if (exact) validateRenderPhoto(photoBytes)
  const bytes = await fillDocx(t, info, photoBytes, diskFetch)
  return { bytes, info, templateId: t.id }
}

async function previewResume(req, res, services, exact) {
  if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
  if (exact) {
    if (!services.renderResume) throw new HttpError(503, 'PREVIEW_DISABLED', '服务器未启用简历渲染')
    requireFirstParty(req)
    services.limitPreview(req)
  }
  const renderer = services.previewRenderer
  // 生成 Word 也消耗资源，在读取和解包前限制在途作业数量。
  if (services.activePreview >= 3) throw new WordPdfError(429, 'PREVIEW_BUSY', '', renderer.name)
  services.activePreview += 1
  try {
    const { bytes } = await makeResume(req, { exact })
    if (res.destroyed) return
    const pdf = await renderer.render(bytes)
    if (res.destroyed) return
    if (exact) return json(res, 200, {
      docx: Buffer.from(bytes).toString('base64'),
      pdf: Buffer.from(pdf).toString('base64'),
      renderer: renderer.name,
    })
    res.writeHead(200, { 'Content-Type': 'application/pdf' })
    return res.end(Buffer.from(pdf))
  } finally {
    services.activePreview -= 1
  }
}

async function handle(req, res, services) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  try {
    const route = new URL(req.url, 'http://localhost').pathname
    const sharedRoute = route === '/api/ai-config' || route === '/api/ai/chat' || route === '/api/app-version'
    if (sharedRoute) {
      res.setHeader('Vary', 'Origin')
      if (['https://localhost', 'capacitor://localhost'].includes(req.headers.origin)) {
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          return res.end()
        }
      }
    }
    if (route === '/api/health') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, { ok: true, service: 'offer-catcher-api', templates: templates.length })
    }

    if (route === '/api/app-version') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      const latest = await services.appVersion()
      if (!latest) return errorJson(res, 503, 'APP_VERSION_UNAVAILABLE', '暂时无法获取版本信息')
      return json(res, 200, { ok: true, ...latest })
    }

    if (route === '/api/templates') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, templates.map((t) => ({
        id: t.id,
        name: t.name,
        originalName: t.originalName,
        catalogNo: t.catalogNo,
        colorFamily: t.colorFamily,
        density: t.density,
        pageW: t.pageW,
        pageH: t.pageH,
        color: t.color,
        downloadUrl: `/templates/docx/${encodeURIComponent(t.id)}.docx`,
        fileName: `${t.id}.docx`,
        previewUrl: `/templates/pdf/${encodeURIComponent(t.id)}.pdf`,
        htmlUrl: `/templates/${encodeURIComponent(t.id)}.html`,
      })))
    }
    const tm = route.match(/^\/api\/templates\/([^/]+)$/)
    if (tm) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      const t = templates.find((x) => x.id === routeId(tm[1]))
      if (!t) return errorJson(res, 404, 'TEMPLATE_NOT_FOUND', '模板不存在')
      return json(res, 200, t)
    }

    if (route === '/api/agent/chat') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const result = await runAgentChat(await readBody(req))
      return json(res, 200, result)
    }

    if (route === '/api/optimize') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const info = validateInfo(await readBody(req))
      return json(res, 200, { info: optimizeResume(info), sections: buildSections(info) })
    }

    if (route === '/api/preview' || route === '/api/render-resume') {
      return await previewResume(req, res, services, route === '/api/render-resume')
    }

    if (route === '/api/generate') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const owner = requireOwner(req)
      const { bytes, info, templateId } = await makeResume(req)
      const rec = await services.resumes.saveResume(owner, bytes, {
        name: info.name.trim(),
        intent: info.intent || '',
        templateId,
        sourceInfo: info,
      })
      return sendDocx(res, bytes, agentFileName(info), rec.id)
    }

    if (route === '/api/resumes') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, (await services.resumes.listResumes(requireOwner(req))).map(publicResume))
    }
    const meta = route.match(/^\/api\/resumes\/([^/]+)\/meta$/)
    if (meta) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      const rec = await services.resumes.getResumeRecord(requireOwner(req), routeId(meta[1]))
      if (!rec) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
      return json(res, 200, { ...publicResume(rec), sourceInfo: rec.sourceInfo || null })
    }
    const rm = route.match(/^\/api\/resumes\/([^/]+)$/)
    if (rm) {
      const id = routeId(rm[1])
      if (req.method === 'GET') {
        const got = await services.resumes.getResume(requireOwner(req), id)
        if (!got) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
        return sendDocx(res, got.buf, `${got.rec.name || '简历'}.docx`)
      }
      if (req.method === 'DELETE') {
        const removed = await services.resumes.deleteResume(requireOwner(req), id)
        if (!removed) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
        res.writeHead(204)
        return res.end()
      }
      return methodNotAllowed(res, 'GET, DELETE')
    }

    if (route === '/api/ai-config') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, { config: await services.ai.metadata() })
    }

    if (route === '/api/ai/chat') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      services.limitChat(req)
      if (services.activeChat >= 8) throw new HttpError(429, 'RATE_LIMITED', '操作过于频繁，请稍后重试')
      services.activeChat += 1
      const abort = new AbortController()
      res.once('close', () => abort.abort())
      try {
        const body = await readBody(req, 128 * 1024)
        const text = await services.ai.chat(body, abort.signal)
        return json(res, 200, { text })
      } finally {
        services.activeChat -= 1
      }
    }

    if (route === '/api/admin/ai-config') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      services.limitAdmin(req)
      await services.ai.updateConfig(await readBody(req, 8 * 1024))
      return json(res, 200, { ok: true })
    }

    if (services.staticWeb && await services.staticWeb(req, res)) return
    return errorJson(res, 404, 'NOT_FOUND', '接口不存在')
  } catch (e) {
    if (res.destroyed) return
    if (res.headersSent) { res.destroy(); return }
    if (e instanceof WordPdfError) {
      if (e.status === 429) res.setHeader('Retry-After', '3')
      const renderer = ['Word', 'LibreOffice'].includes(e.renderer) ? e.renderer : 'PDF'
      const message = { PREVIEW_BUSY: `${renderer} 预览排队已满，请稍后重试`, PREVIEW_TIMEOUT: `${renderer} 渲染超时` }[e.code]
        || `${renderer} 预览服务不可用`
      return errorJson(res, e.status, e.code, message)
    }
    if (e instanceof HttpError || e instanceof SharedAiError) {
      if (e.status === 429) res.setHeader('Retry-After', '60')
      return errorJson(res, e.status, e.code, e.message)
    }
    // 请求、上游响应与磁盘错误可能含密码或简历内容，不写入日志。
    console.error('[api] request failed')
    return errorJson(res, 500, 'INTERNAL_ERROR', '服务器内部错误')
  }
}

export function createApiServer({
  dataDir,
  renderResume = process.env.OFFER_CATCHER_RENDER_RESUME === '1',
  previewRenderer = renderResume ? createPreviewRenderer() : { name: 'Word', render: renderWordPdf },
  serveWeb = process.env.OFFER_CATCHER_SERVE_WEB === '1',
  appVersion,
  appVersionFile,
  ...aiOptions
} = {}) {
  const dir = resolveDataDir(dataDir)
  const fixedVersion = appVersion ? normalizeAppVersion(appVersion) : null
  const readAppVersion = appVersionFile ? createAppVersionReader(appVersionFile) : createAppVersionReader(resolveAppVersionFile(ROOT))
  const services = {
    resumes: createResumeStore(dir),
    ai: createSharedAI(dir, aiOptions),
    appVersion: async () => fixedVersion || await readAppVersion(),
    limitChat: rateLimit(24, 120),
    limitAdmin: rateLimit(8, 40),
    limitPreview: rateLimit(12, 60),
    activeChat: 0,
    activePreview: 0,
    renderResume,
    previewRenderer,
    staticWeb: serveWeb ? createStaticWeb(path.join(ROOT, 'dist')) : null,
  }
  return http.createServer({ requestTimeout: 20_000, headersTimeout: 10_000, connectionsCheckingInterval: 1000 }, (req, res) => {
    handle(req, res, services)
  })
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const port = Number(process.env.PORT || 8081)
  const host = process.env.HOST || '127.0.0.1'
  let adminPassword = process.env.ADMIN_PASSWORD
  // 本机开发/一键启动：未显式设置时复用与 Vite 插件相同的自动密码文件，避免「未启用管理功能」
  if (adminPassword === undefined && process.env.NODE_ENV !== 'production') {
    try {
      const { devPassword } = await import('../scripts/local-dev-api.mjs')
      adminPassword = await devPassword(path.resolve(ROOT, '..', '.offer-catcher-runtime'))
      console.log('[api] 管理员密码见项目根目录 .offer-catcher-runtime/dev-admin-password.txt')
    } catch (error) {
      console.error('[api] 无法读取本机管理员密码文件：' + error.message)
    }
  }
  createApiServer({ adminPassword }).listen(port, host, () => console.log(`[api] listening on port ${port}`))
}
