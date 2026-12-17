// 安卓 App 检查更新：版本比较、地址解析与更新结果判定。纯函数，便于 node --test 直接验证。

export const APP_VERSION_PATH = '/api/app-version'
export const DEFAULT_APK_PATH = '/OfferCatcher.apk'

const text = (value) => typeof value === 'string' ? value.trim() : ''

export function parseVersionInfo(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const versionCode = Number(value.versionCode)
  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) return null
  const versionName = text(value.versionName)
  if (!versionName) return null
  const notes = (Array.isArray(value.releaseNotes) ? value.releaseNotes : []).map((item) => text(item)).filter(Boolean).slice(0, 8)
  const apkUrl = text(value.apkUrl) || DEFAULT_APK_PATH
  return {
    versionCode,
    versionName,
    apkUrl,
    releaseNotes: notes,
    force: value.force === true,
    publishedAt: text(value.publishedAt),
  }
}

// 判断远端版本是否比当前版本新；只有 versionCode 更大才算有新版本。
export function hasUpdate(currentVersion, latest) {
  const current = Number(currentVersion?.versionCode)
  const target = Number(latest?.versionCode)
  if (!Number.isFinite(current) || current <= 0 || !Number.isFinite(target) || target <= 0) return false
  return target > current
}

export function resolveApkUrl(apkUrl, origin) {
  const raw = text(apkUrl) || DEFAULT_APK_PATH
  if (/^https:\/\//i.test(raw)) return raw
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) {
    const base = text(origin).replace(/\/+$/, '')
    if (!base) return raw
    return `${base}${raw}`
  }
  return null
}

export function updateCheckMessage(result) {
  if (!result) return ''
  if (result.status === 'update') return `发现新版本 ${result.latest.versionName}`
  if (result.status === 'latest') return '当前已是最新版本'
  if (result.status === 'error') return result.message || '检查更新失败，请稍后重试'
  if (result.status === 'unsupported') return '当前环境不支持应用内更新'
  return ''
}

// 同一会话内用户点击「稍后」后，除非强制更新，否则不再自动弹窗。
export function shouldPromptUpdate(result, { dismissedVersionCode = null, manual = false } = {}) {
  if (!result || result.status !== 'update') return false
  if (result.latest?.force) return true
  if (manual) return true
  return dismissedVersionCode !== result.latest.versionCode
}
