// 共享密钥只保存在服务器；客户端仅查询状态或代理发送请求。
import { isNative } from './native.js'

const LEGACY_CACHE_KEY = 'offer-catcher-cloud-ai-config'

export function clearLegacyCloudConfig() {
  try { localStorage.removeItem(LEGACY_CACHE_KEY) } catch { /* 存储可能被禁用 */ }
}

export function parseSharedOrigin(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (url.protocol === 'https:' && !url.username && !url.password && url.href === `${url.origin}/`) return url.origin
  } catch { /* 未配置或无效：保持离线 */ }
  return null
}

const nativeOrigin = parseSharedOrigin(import.meta.env?.VITE_SHARED_API_ORIGIN)
const secureWeb = () => typeof window === 'undefined' || window.isSecureContext === true
export const sharedApiAvailable = () => isNative() ? !!nativeOrigin : secureWeb()

export function sharedApiUrl(path) {
  if (!sharedApiAvailable()) return null
  return isNative() ? `${nativeOrigin}${path}` : path
}

export async function fetchCloudConfig() {
  clearLegacyCloudConfig()
  const url = sharedApiUrl('/api/ai-config')
  if (!url) return null
  try {
    const res = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const data = await res.json()
    return data.config?.available === true ? { available: true } : null
  } catch {
    return null
  }
}

export async function postAdminConfig(password, cfg) {
  if (isNative()) throw new Error('请在网页端配置')
  if (!secureWeb()) throw new Error('请通过 HTTPS 或本机地址打开网页再保存共享配置')
  let res
  try {
    res = await fetch('/api/admin/ai-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, baseURL: cfg.baseURL, apiKey: cfg.apiKey, model: cfg.model }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new Error('共享配置服务不可用')
  }
  if (res.ok) return
  const messages = {
    400: '请填写有效的 HTTPS 接口地址、密钥和模型名称；地址必须在服务端许可名单中。',
    401: '管理员密码错误',
    429: '操作过于频繁，请稍后重试',
    503: '管理员配置未启用，请联系部署管理员',
  }
  throw new Error(messages[res.status] || '保存失败')
}
