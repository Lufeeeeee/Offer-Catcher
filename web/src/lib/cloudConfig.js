// 客户端只查询共享服务状态；管理员凭据仅随显式保存发送，不缓存、回读或展示错误原文。
import { isNative } from './native.js'

const LEGACY_CACHE_KEY = 'offer-catcher-cloud-ai-config'
export function clearLegacyCloudConfig() {
  try { localStorage.removeItem(LEGACY_CACHE_KEY) } catch { /* 存储可能被禁用 */ }
}

export function parseSharedOrigin(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (url.protocol === 'https:' && !url.username && !url.password && url.href === `${url.origin}/`) return url.origin
  } catch { /* 无效配置保持离线 */ }
  return null
}

const nativeOrigin = parseSharedOrigin(import.meta.env?.VITE_SHARED_API_ORIGIN)
const loopback = (host) => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host)
const trustedLocalHost = () => {
  const host = typeof window !== 'undefined' ? window.location?.hostname || '' : ''
  if (loopback(host) || host.endsWith('.local')) return true
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return false
  const [a, b] = parts.map(Number)
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}
const secureWeb = () => typeof window === 'undefined' || window.isSecureContext === true || trustedLocalHost()
export const sharedApiAvailable = () => isNative() ? !!nativeOrigin : secureWeb()
// 局域网 HTTP 可以使用现有代理，不在明文网络上传管理员密码和供应商密钥。
export const sharedAdminAvailable = () => !isNative() && (typeof window === 'undefined' || window.location?.protocol === 'https:' || loopback(window.location?.hostname))
export function sharedApiUrl(path) {
  if (!sharedApiAvailable()) return null
  return isNative() ? `${nativeOrigin}${path}` : path
}

export async function fetchSharedStatus() {
  clearLegacyCloudConfig()
  const url = sharedApiUrl('/api/ai-config')
  if (!url) return 'unsupported'
  try {
    const res = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!res.ok) return 'unreachable'
    const data = await res.json()
    if (data?.config?.available === true) return 'ready'
    return data?.config === null ? 'unconfigured' : 'unreachable'
  } catch { return 'unreachable' }
}

export async function fetchCloudConfig() {
  return await fetchSharedStatus() === 'ready' ? { available: true } : null
}

const offline = '无法连接 Offer Catcher 后端。请确认本地启动服务或部署的 API 代理正在运行，再刷新服务状态。'
export function sharedErrorMessage(code, status, admin = false) {
  const messages = {
    API_BACKEND_UNREACHABLE: offline,
    SHARED_AI_UNAVAILABLE: '后端已连接，但尚无可用的共享模型。请先由管理员保存共享配置。',
    ADMIN_DISABLED: '此后端未启用管理功能。请在后端设置至少 12 个字符的 ADMIN_PASSWORD，重启后再保存。',
    ADMIN_AUTH_FAILED: '管理员密码不正确。请输入这个后端使用的管理员密码（不是供应商 API Key）。',
    SHARED_AI_ORIGIN_DENIED: '该接口域名不在服务端许可名单。请让部署管理员核对 AI_SHARED_ALLOWED_ORIGINS 并重启后端。',
    SHARED_AI_UPSTREAM: '共享配置已找到，但模型供应商未能完成请求。请核对接口地址、API Key、模型名称和供应商状态。',
    SHARED_AI_TIMEOUT: '后端已连接，模型供应商响应超时。请稍后重试。',
    RATE_LIMITED: '请求过于频繁，请稍后重试。',
  }
  if (typeof code === 'string' && Object.hasOwn(messages, code)) return messages[code]
  if (status === 401 && admin) return messages.ADMIN_AUTH_FAILED
  if (status === 429) return messages.RATE_LIMITED
  if (status === 400 && admin) return '配置格式不正确。请填写获准的 HTTPS Base URL、有效的 API Key 和供应商的模型 ID。'
  if ([404, 502, 503, 504].includes(status)) return offline
  return `共享服务请求失败（HTTP ${status}）。请检查后端状态。`
}

export function missingAdminFields(draft) {
  return [['password', '管理员密码'], ['baseURL', '接口地址'], ['apiKey', 'API Key'], ['model', '模型名称']]
    .filter(([key]) => typeof draft[key] !== 'string' || !draft[key].trim()).map(([, label]) => label)
}

export async function postAdminConfig(password, cfg) {
  if (isNative()) throw new Error('请在网页端配置')
  if (!sharedAdminAvailable()) throw new Error('请通过 HTTPS 或本机 localhost 打开网页再保存共享配置。')
  const missing = missingAdminFields({ ...cfg, password })
  if (missing.length) throw new Error(`还需填写：${missing.join('、')}。`)
  let res
  try {
    res = await fetch('/api/admin/ai-config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, baseURL: cfg.baseURL.trim(), apiKey: cfg.apiKey.trim(), model: cfg.model.trim() }),
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
    })
  } catch { throw new Error(offline) }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(sharedErrorMessage(data?.code, res.status, true))
  if (data?.ok !== true) throw new Error('后端未确认保存。请确认 /api 指向 Offer Catcher 后端，而不是静态网页或模型供应商。')
}
