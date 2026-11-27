// 云端共享 AI 配置：网页走同源 /api/ai-config；App 内走服务器绝对地址。
import { isNative } from './native'

const SERVER = 'http://59.110.70.148:8081'
const CACHE_KEY = 'offer-catcher-cloud-ai-config'

export function loadCachedCloudConfig() {
  try {
    const cfg = JSON.parse(localStorage.getItem(CACHE_KEY))
    return cfg && cfg.apiKey ? cfg : null
  } catch {
    return null
  }
}

export async function fetchCloudConfig() {
  const url = isNative() ? `${SERVER}/api/ai-config` : '/api/ai-config'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return loadCachedCloudConfig()
    const { config } = await res.json()
    if (config && config.apiKey) {
      localStorage.setItem(CACHE_KEY, JSON.stringify(config))
      return config
    }
    localStorage.removeItem(CACHE_KEY)
    return null
  } catch {
    return loadCachedCloudConfig()
  } finally {
    clearTimeout(timer)
  }
}

export async function postAdminConfig(password, cfg) {
  const url = isNative() ? `${SERVER}/api/admin/ai-config` : '/api/admin/ai-config'
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, ...cfg }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || '保存失败')
    err.status = res.status
    err.code = data.code
    throw err
  }
  return data
}