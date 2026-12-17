// 模板展示目录：保留原始 id 以定位文件，仅统一展示名称并按原始编号自然排序。
function templateNumber(id) {
  return Number(String(id).match(/\d+/)?.[0] || 0)
}

function colorName(hex) {
  const m = String(hex || '').match(/^#([\da-f]{6})$/i)
  if (!m) return '莫兰迪'
  const n = Number.parseInt(m[1], 16)
  const r = n >> 16
  const g = (n >> 8) & 255
  const b = n & 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max - min < 24) {
    if (max < 100) return '曜石黑'
    if (min > 220) return '珍珠白'
    return '高级灰'
  }
  if (r > 175 && g > 125 && b < 150) return '暖阳金'
  if (r > g * 1.3 && r > b * 1.2) return '活力红'
  if (g > r * 1.12 && g >= b * 0.95) return '清新绿'
  if (b > r * 1.12 && g > r * 1.02) return '商务蓝'
  if (r > 110 && g > 75 && b < 120) return '大地棕'
  if (r > 100 && b > 110 && g < 170) return '优雅紫'
  return '莫兰迪'
}

export function catalogTemplates(list) {
  return [...list]
    .sort((a, b) => templateNumber(a.id) - templateNumber(b.id) || a.id.localeCompare(b.id, 'zh-CN'))
    .map((t, index) => {
      const density = t.slots?.length <= 28 ? '简约' : t.slots?.length <= 35 ? '经典' : '专业'
      const colorFamily = colorName(t.color)
      const catalogNo = index + 1
      return {
        ...t,
        name: `${colorFamily}${density} · ${String(catalogNo).padStart(3, '0')}`,
        originalName: t.name,
        catalogNo,
        colorFamily,
        density,
        hasPhotoSlot: !!t.photos?.length,
      }
    })
}

export const TEMPLATE_DOWNLOAD_DIR = '/templates/docx'
export const TEMPLATE_PREVIEW_DIR = '/templates/pdf'

export function templateDownloadUrl(id) {
  return `${TEMPLATE_DOWNLOAD_DIR}/${encodeURIComponent(id)}.docx`
}

export function templateFileName(id) {
  return `${id}.docx`
}

// 模板库是“预览挑选单个下载”：每款模板都有第一页 PDF 预览与 HTML 兼容预览。
export function templatePreviewUrl(id) {
  return `${TEMPLATE_PREVIEW_DIR}/${encodeURIComponent(id)}.pdf`
}

export function templateHtmlUrl(id) {
  return `/templates/${encodeURIComponent(id)}.html`
}

export const TEMPLATE_PREF_KEY = 'offer-catcher-template-preferences'

export function normalizeTemplatePreferences(value, validIds = null) {
  const allowed = (id) => !validIds || validIds.has(id)
  const favorites = [...new Set(Array.isArray(value?.favorites) ? value.favorites.filter((id) => typeof id === 'string') : [])]
  const seen = new Set()
  const recent = (Array.isArray(value?.recent) ? value.recent : [])
    .filter((item) => item && typeof item.id === 'string' && Number.isFinite(item.usedAt) && allowed(item.id))
    .sort((a, b) => b.usedAt - a.usedAt)
    .filter((item) => !seen.has(item.id) && (seen.add(item.id), true))
    .slice(0, 20)
  return {
    favorites: favorites.filter(allowed),
    recent,
  }
}

export function toggleTemplateFavorite(preferences, id) {
  const current = normalizeTemplatePreferences(preferences)
  return {
    ...current,
    favorites: current.favorites.includes(id) ? current.favorites.filter((x) => x !== id) : [...current.favorites, id],
  }
}

export function markTemplateRecent(preferences, id, usedAt = Date.now()) {
  const current = normalizeTemplatePreferences(preferences)
  return normalizeTemplatePreferences({
    ...current,
    recent: [{ id, usedAt }, ...current.recent],
  })
}
