// 安卓 App 版本清单：读取 dist/app-version.json，供 /api/app-version 返回最新版本信息。
import { readFile } from 'node:fs/promises'
import path from 'node:path'

export const DEFAULT_APK_URL = '/OfferCatcher.apk'

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

export function normalizeAppVersion(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const versionCode = Number(value.versionCode)
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) return null
  const versionName = text(value.versionName, 40)
  if (!versionName) return null
  let apkUrl = text(value.apkUrl, 500) || DEFAULT_APK_URL
  // 仅允许站内相对路径（不以 // 开头）或 HTTPS 绝对地址，避免被篡改成任意协议。
  const relative = apkUrl.startsWith('/') && !apkUrl.startsWith('//') && !apkUrl.includes('\\')
  const https = /^https:\/\/[^\s]+$/i.test(apkUrl)
  if (!relative && !https) apkUrl = DEFAULT_APK_URL
  const releaseNotes = (Array.isArray(value.releaseNotes) ? value.releaseNotes : [])
    .map((item) => text(item, 200)).filter(Boolean).slice(0, 8)
  const publishedAt = text(value.publishedAt, 40)
  return {
    versionCode,
    versionName,
    apkUrl,
    releaseNotes,
    force: value.force === true,
    ...(publishedAt ? { publishedAt } : {}),
  }
}

export function createAppVersionReader(file) {
  let cached = null
  let cachedMtime = -1
  return async function readAppVersion() {
    try {
      const { stat } = await import('node:fs/promises')
      const info = await stat(file)
      if (!cached || info.mtimeMs !== cachedMtime) {
        cached = normalizeAppVersion(JSON.parse(await readFile(file, 'utf8')))
        cachedMtime = info.mtimeMs
      }
      return cached
    } catch {
      return null
    }
  }
}

export function resolveAppVersionFile(root, env = process.env) {
  const override = text(env.OFFER_CATCHER_APP_VERSION_FILE, 500)
  return override ? path.resolve(override) : path.join(root, 'dist', 'app-version.json')
}
