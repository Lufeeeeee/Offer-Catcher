// 共享 AI 配置只落在私有运行目录。公开接口只返回可用状态，不返回 URL、模型或密钥。
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { writeAtomic } from './store.mjs'

const DEFAULT_ORIGINS = 'https://api.openai.com,https://dashscope.aliyuncs.com,https://dashscope-intl.aliyuncs.com,https://api.deepseek.com'
const MAX_MESSAGES = 64
const MAX_INPUT_CHARS = 40_000
const MAX_UPSTREAM_BYTES = 128 * 1024

export class SharedAiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const invalidInput = () => new SharedAiError(400, 'VALIDATION_ERROR', '共享模型请求格式无效或输入过长')
const unavailable = () => new SharedAiError(503, 'SHARED_AI_UNAVAILABLE', '共享模型尚未配置')
const upstreamError = () => new SharedAiError(502, 'SHARED_AI_UPSTREAM', '共享模型暂不可用')
const hash = (value) => createHash('sha256').update(value).digest()

function parseHttps(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash ? url : null
  } catch {
    return null
  }
}

function validateConfig(value, allowedOrigins) {
  const base = parseHttps(value?.baseURL)
  if (!base || !allowedOrigins.has(base.origin)) return null
  const apiKey = typeof value.apiKey === 'string' ? value.apiKey.trim() : ''
  const model = typeof value.model === 'string' ? value.model.trim() : ''
  if (!/^[!-~]{1,512}$/.test(apiKey) || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model)) return null
  return { baseURL: `${base.origin}${base.pathname.replace(/\/+$/, '')}`, apiKey, model }
}

function validateChatInput(body) {
  if (!Array.isArray(body?.messages) || body.messages.length < 1 || body.messages.length > MAX_MESSAGES) throw invalidInput()
  let chars = 0
  const messages = body.messages.map((msg) => {
    if (!['system', 'user', 'assistant'].includes(msg?.role) || typeof msg?.content !== 'string') throw invalidInput()
    chars += msg.content.length
    if (chars > MAX_INPUT_CHARS) throw invalidInput()
    return { role: msg.role, content: msg.content }
  })
  const temperature = body.temperature === undefined ? 0.7 : body.temperature
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) throw invalidInput()
  return { messages, temperature }
}

async function readUpstream(res) {
  if (!res.ok || !res.body) {
    await res.body?.cancel()
    throw upstreamError()
  }
  const reader = res.body.getReader()
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_UPSTREAM_BYTES) {
        await reader.cancel()
        throw upstreamError()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'))
}

export function createSharedAI(dataDir, {
  adminPassword = process.env.ADMIN_PASSWORD,
  allowedOrigins = process.env.AI_SHARED_ALLOWED_ORIGINS ?? DEFAULT_ORIGINS,
  fetchUpstream = fetch,
} = {}) {
  const configPath = path.join(dataDir, 'shared-ai-v2.json')
  const origins = new Set(String(allowedOrigins).split(',').flatMap((value) => {
    const url = parseHttps(value)
    return url && url.href === `${url.origin}/` ? [url.origin] : []
  }))
  const admin = typeof adminPassword === 'string' && adminPassword.trim().length >= 12 ? hash(adminPassword) : null

  async function readConfig() {
    try {
      return validateConfig(JSON.parse(await readFile(configPath, 'utf8')), origins)
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }

  async function updateConfig(body) {
    if (!admin) throw new SharedAiError(503, 'ADMIN_DISABLED', '未启用管理员配置')
    if (typeof body?.password !== 'string' || !timingSafeEqual(admin, hash(body.password))) {
      throw new SharedAiError(401, 'ADMIN_AUTH_FAILED', '管理员密码错误')
    }
    const base = parseHttps(body?.baseURL)
    if (base && !origins.has(base.origin)) throw new SharedAiError(400, 'SHARED_AI_ORIGIN_DENIED', '接口地址不在许可名单')
    const config = validateConfig(body, origins)
    if (!config) throw new SharedAiError(400, 'VALIDATION_ERROR', '共享模型配置格式无效')
    await writeAtomic(configPath, JSON.stringify(config))
  }

  async function metadata() {
    return (await readConfig()) ? { available: true } : null
  }

  async function chat(body, clientSignal) {
    const input = validateChatInput(body)
    const config = await readConfig()
    if (!config) throw unavailable()
    const timeout = AbortSignal.timeout(60_000)
    const signal = clientSignal ? AbortSignal.any([clientSignal, timeout]) : timeout
    try {
      const base = new URL(config.baseURL)
      const root = base.pathname.replace(/\/+$/, '') || '/v1'
      const endpoint = `${base.origin}${root.endsWith('/chat/completions') ? root : `${root}/chat/completions`}`
      const res = await fetchUpstream(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
        redirect: 'error',
        signal,
        body: JSON.stringify({ ...input, model: config.model, stream: false, max_tokens: 2048 }),
      })
      const content = (await readUpstream(res))?.choices?.[0]?.message?.content
      if (typeof content !== 'string' || !content.trim() || content.length > 24_000) throw upstreamError()
      return content.trim().replaceAll(config.apiKey, '[已隐藏]')
    } catch {
      if (timeout.aborted) throw new SharedAiError(504, 'SHARED_AI_TIMEOUT', '共享模型响应超时')
      throw upstreamError()
    }
  }

  return { metadata, updateConfig, chat }
}
