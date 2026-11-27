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
import { listResumes, saveResume, getResumeRecord, getResume, deleteResume } from './store.mjs'
import { renderWordPdf, WordPdfError } from './wordPdf.mjs'
import { decodePhotoData } from '../src/lib/photo.js'
import { runAgentChat } from './agentChat.mjs'
import { readSharedConfig, saveSharedConfig, checkAdminPassword } from './aiConfig.mjs'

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
const INFO_FIELDS = ['name', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw', 'phone', 'email', 'photoData', 'photoMime']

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
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        tooLarge = true
        chunks.length = 0
      } else if (!tooLarge) chunks.push(c)
    })
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体不能超过 2 MiB'))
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
  return Object.fromEntries(INFO_FIELDS.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]))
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

async function makeResume(req) {
  const body = await readBody(req)
  if (!isObject(body) || typeof body.templateId !== 'string' || !body.templateId.trim()) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'templateId 不能为空')
  }
  const info = validateInfo(body.info, true)
  const t = templates.find((x) => x.id === body.templateId)
  if (!t) throw new HttpError(404, 'TEMPLATE_NOT_FOUND', '模板不存在')
  let photoBytes
  try {
    photoBytes = decodePhotoData(info.photoData, info.photoMime) || undefined
  } catch (e) {
    throw new HttpError(400, 'INVALID_PHOTO', e.message)
  }
  const bytes = await fillDocx(t, info, photoBytes, diskFetch)
  return { bytes, info, templateId: t.id }
}

async function handle(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Expose-Headers', 'X-Resume-Id, Content-Disposition')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }
  const route = new URL(req.url, 'http://localhost').pathname
  try {
    if (route === '/api/health') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, { ok: true, service: 'offer-catcher-api', templates: templates.length })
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

    if (route === '/api/preview') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const { bytes } = await makeResume(req)
      const pdf = await renderWordPdf(bytes)
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' })
      return res.end(Buffer.from(pdf))
    }

    if (route === '/api/generate') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const { bytes, info, templateId } = await makeResume(req)
      const rec = await saveResume(bytes, {
        name: info.name.trim(),
        intent: info.intent || '',
        templateId,
        sourceInfo: info,
      })
      return sendDocx(res, bytes, agentFileName(info), rec.id)
    }

    if (route === '/api/resumes') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, (await listResumes()).map(publicResume))
    }
    const meta = route.match(/^\/api\/resumes\/([^/]+)\/meta$/)
    if (meta) {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      const rec = await getResumeRecord(routeId(meta[1]))
      if (!rec) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
      return json(res, 200, { ...publicResume(rec), sourceInfo: rec.sourceInfo || null })
    }
    const rm = route.match(/^\/api\/resumes\/([^/]+)$/)
    if (rm) {
      const id = routeId(rm[1])
      if (req.method === 'GET') {
        const got = await getResume(id)
        if (!got) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
        return sendDocx(res, got.buf, `${got.rec.name || '简历'}.docx`)
      }
      if (req.method === 'DELETE') {
        const removed = await deleteResume(id)
        if (!removed) return errorJson(res, 404, 'RESUME_NOT_FOUND', '简历记录不存在')
        res.writeHead(204)
        return res.end()
      }
      return methodNotAllowed(res, 'GET, DELETE')
    }

    if (route === '/api/ai-config') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET')
      return json(res, 200, { config: await readSharedConfig() })
    }

    if (route === '/api/admin/ai-config') {
      if (req.method !== 'POST') return methodNotAllowed(res, 'POST')
      const body = await readBody(req)
      if (!(await checkAdminPassword(body.password))) throw new HttpError(401, 'ADMIN_AUTH_FAILED', '管理员密码错误')
      const cfg = {}
      for (const key of ['baseURL', 'apiKey', 'model']) {
        const value = body[key]
        if (typeof value !== 'string' || !value.trim() || value.length > 512) {
          throw new HttpError(400, 'VALIDATION_ERROR', `${key} 须为不超过 512 字符的非空字符串`)
        }
        cfg[key] = value.trim()
      }
      await saveSharedConfig({ ...cfg, updatedAt: new Date().toISOString() })
      return json(res, 200, { ok: true })
    }

    return errorJson(res, 404, 'NOT_FOUND', '接口不存在')
  } catch (e) {
    if (e instanceof HttpError || e instanceof WordPdfError) {
      if (e.status === 429) res.setHeader('Retry-After', '3')
      return errorJson(res, e.status, e.code, e.message)
    }
    console.error('[api]', e)
    return errorJson(res, 500, 'INTERNAL_ERROR', '服务器内部错误')
  }
}

export function createApiServer() {
  return http.createServer((req, res) => {
    handle(req, res)
  })
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  const port = Number(process.env.PORT || 8081)
  createApiServer().listen(port, () => console.log(`[api] listening on http://localhost:${port}`))
}
