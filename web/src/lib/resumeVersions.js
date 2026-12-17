// 简历历史版本管理：按任务保存每次对话修改后的版本，支持对比与撤销。
import { FIELD_LABELS } from './agentChatLocal.js'

export const RESUME_VERSIONS_KEY = 'offer-catcher:resume-versions:v1'
const VERSION = 1
const MAX_PER_KEY = 20
const MAX_TOTAL = 40
const MAX_FIELD = 16000
const FIELDS = ['name', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw']

const text = (value) => typeof value === 'string' ? value : ''
const array = (value) => Array.isArray(value) ? value : []

function sanitizeInfo(info) {
  const out = {}
  for (const field of FIELDS) {
    const value = text(info?.[field])
    if (value) out[field] = value.slice(0, MAX_FIELD)
  }
  return out
}

function readAll(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return []
    const raw = store.getItem(RESUME_VERSIONS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (parsed?.version !== VERSION || !Array.isArray(parsed.versions)) return []
    return parsed.versions.filter((item) => item && typeof item.id === 'string' && typeof item.key === 'string' && item.info && typeof item.info === 'object')
  } catch {
    return []
  }
}

function writeAll(versions, storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (store) store.setItem(RESUME_VERSIONS_KEY, JSON.stringify({ version: VERSION, versions }))
  } catch { /* 空间不足时忽略，不阻塞对话 */ }
}

export function listResumeVersions(key, storage) {
  return readAll(storage).filter((item) => item.key === key).sort((a, b) => (b.version || 0) - (a.version || 0))
}

export function getResumeVersion(id, storage) {
  return readAll(storage).find((item) => item.id === id) || null
}

export function saveResumeVersion(key, snapshot = {}, storage) {
  if (!key) return null
  const all = readAll(storage)
  const existing = all.filter((item) => item.key === key)
  const nextVersion = existing.reduce((max, item) => Math.max(max, item.version || 0), 0) + 1
  const info = sanitizeInfo(snapshot.info)
  if (!Object.keys(info).length) return null
  const record = {
    id: `rv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    key,
    version: nextVersion,
    label: snapshot.label || `V${nextVersion}`,
    info,
    templateId: typeof snapshot.templateId === 'string' ? snapshot.templateId : null,
    changedFields: array(snapshot.changedFields).filter((field) => FIELDS.includes(field)),
    note: text(snapshot.note).slice(0, 200),
    createdAt: Date.now(),
  }
  const nextAll = [record, ...all.filter((item) => item.key !== key), ...existing.slice(0, MAX_PER_KEY - 1)]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, MAX_TOTAL)
  writeAll(nextAll, storage)
  const previous = existing.sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null
  return { ...record, previousVersionId: previous?.id || null, previousVersion: previous?.version || null }
}

export function diffResumeInfo(before, after) {
  const a = before || {}
  const b = after || {}
  return FIELDS.filter((field) => text(a[field]).trim() !== text(b[field]).trim()).map((field) => ({
    field,
    label: FIELD_LABELS[field] || field,
    before: text(a[field]),
    after: text(b[field]),
  }))
}
