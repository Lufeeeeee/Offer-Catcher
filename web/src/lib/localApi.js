// 端侧 API 实现：接口形状与 lib/api.js 一致，供原生 App 无服务器运行。
// 模板来自打包内 index.json，Word 生成走浏览器 fillDocx，历史存本机 localStorage。
import { catalogTemplates } from './templateCatalog.js'
import { fillDocx } from './docxFill.js'
import { buildSections, optimizeResume } from './resumeOptimize.js'
import { decodePhotoData } from './photo.js'
import { runAgentChat } from './agentChatLocal.js'
import { listLocalResumes, saveLocalResume, getLocalResumeRecord, getLocalResume, deleteLocalResume } from './localResumes.js'
import { ApiError } from './api.js'

let templatesCache = null
async function allTemplates() {
  if (!templatesCache) {
    const m = await import('../templates/index.json')
    templatesCache = catalogTemplates(m.default)
  }
  return templatesCache
}

async function findTemplate(id) {
  const list = await allTemplates()
  const t = list.find((x) => x.id === id)
  if (!t) throw new ApiError('模板不存在', 404, 'TEMPLATE_NOT_FOUND', true)
  return t
}

export async function listTemplates() {
  return (await allTemplates()).map((t) => ({
    id: t.id,
    name: t.name,
    originalName: t.originalName,
    catalogNo: t.catalogNo,
    colorFamily: t.colorFamily,
    density: t.density,
    pageW: t.pageW,
    pageH: t.pageH,
    color: t.color,
  }))
}

export async function getTemplate(id) {
  return findTemplate(id)
}

export async function optimize(info) {
  return { info: optimizeResume(info), sections: buildSections(info) }
}

export async function agentChat(info, message, history, settings) {
  return runAgentChat({ info, message, history, settings })
}

// 端侧没有 Word COM 渲染：抛 PREVIEW_UNAVAILABLE 让调用方走兼容 HTML 预览。
export async function previewResume() {
  throw new ApiError('Word 预览服务不可用', 503, 'PREVIEW_UNAVAILABLE', true)
}

export async function generateDocx(templateId, info) {
  if (!String(info?.name || '').trim()) throw new ApiError('info.name 不能为空', 400, 'VALIDATION_ERROR', true)
  const t = await findTemplate(templateId)
  const bytes = await fillDocx(t, info, decodePhotoData(info.photoData, info.photoMime) || undefined)
  const rec = saveLocalResume(bytes, {
    name: info.name.trim(),
    intent: info.intent || '',
    templateId,
    sourceInfo: info,
  })
  return { bytes, resumeId: rec.id }
}

export async function listResumes() {
  return listLocalResumes()
}

export async function getResumeMeta(id) {
  const rec = getLocalResumeRecord(id)
  if (!rec) throw new ApiError('简历记录不存在', 404, 'RESUME_NOT_FOUND', true)
  return { id: rec.id, name: rec.name, intent: rec.intent || '', templateId: rec.templateId, size: rec.size, createdAt: rec.createdAt, sourceInfo: rec.sourceInfo || null }
}

export async function downloadResume(id) {
  const got = getLocalResume(id)
  if (!got) throw new ApiError('简历记录不存在', 404, 'RESUME_NOT_FOUND', true)
  return got.bytes
}

export async function deleteResume(id) {
  if (!deleteLocalResume(id)) throw new ApiError('简历记录不存在', 404, 'RESUME_NOT_FOUND', true)
}
