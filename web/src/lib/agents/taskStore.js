// 工作台任务持久化：镜像 practiceHistory.js 的 envelope + cap + normalize + quota 裁剪模式。
// 与 offer-catcher-session（面试快照）、offer-catcher:practice-history:v1 三键并存互不写入。
// 所有 API 接受可选 storage 参数，便于 node --test 注入内存存储。

export const WORKSPACE_TASKS_KEY = 'offer-catcher:workspace-tasks:v1'
export const WORKSPACE_TASK_LIMIT = 20
const VERSION = 1
const MAX_SERIALIZED_LENGTH = 1_000_000
const MAX_MESSAGES = 200
const MAX_TEXT = 4000
const MAX_TITLE = 60
const MAX_FIELD = 16000
const EDITABLE_FIELDS = ['name', 'age', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw']
const KINDS = new Set(['text', 'document', 'file-change', 'handoff', 'coach-summary', 'question', 'router-error', 'context', 'resume-preview', 'resume-templates', 'job-match', 'recruiter-screen'])
const ROLES = new Set(['user', 'assistant', 'system'])
const STATUS = new Set(['pending', 'done', 'error'])

const array = (value) => Array.isArray(value) ? value : []
const text = (value) => typeof value === 'string' ? value : ''
const shortText = (value, limit = MAX_TEXT) => text(value).slice(0, limit)
const timestamp = (value) => (typeof value === 'string' && Number.isFinite(Date.parse(value))) || Number.isFinite(value) ? value : null
const ms = (value) => typeof value === 'string' ? Date.parse(value) : value
const plainObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : null

function normalizeResumeInfo(info) {
  const source = plainObject(info)
  if (!source) return undefined
  const out = {}
  for (const field of EDITABLE_FIELDS) {
    if (typeof source[field] === 'string' && source[field]) out[field] = source[field].slice(0, MAX_FIELD)
  }
  return Object.keys(out).length ? out : undefined
}

function normalizeContext(context) {
  const source = plainObject(context) || {}
  const settings = plainObject(source.interviewSettings)
  const out = {}
  if (text(source.resumeFileName)) out.resumeFileName = shortText(source.resumeFileName, 200)
  if (text(source.resumeSourceId)) out.resumeSourceId = shortText(source.resumeSourceId, 200)
  const resumeInfo = normalizeResumeInfo(source.resumeInfo)
  if (resumeInfo) out.resumeInfo = resumeInfo
  if (settings) {
    out.interviewSettings = {
      companyMode: settings.companyMode === 'company' ? 'company' : 'general',
      company: shortText(settings.company, 160),
      role: shortText(settings.role, 160),
      difficulty: shortText(settings.difficulty, 80),
    }
  }
  if (text(source.forcedAgent)) out.forcedAgent = shortText(source.forcedAgent, 80)
  if (text(source.templateId)) out.templateId = shortText(source.templateId, 80)
  if (text(source.role)) out.role = shortText(source.role, 160)
  if (text(source.jdText)) out.jdText = shortText(source.jdText, 8000)
  if (text(source.mode)) out.mode = shortText(source.mode, 40)
  if (Array.isArray(source.attachments)) {
    out.attachments = source.attachments.map((item) => {
      const file = plainObject(item)
      const name = shortText(file?.name, 200)
      return name ? { name, type: shortText(file?.type, 120), size: Number.isFinite(file?.size) ? file.size : 0 } : null
    }).filter(Boolean).slice(-6)
  }
  return out
}

function normalizeMessage(message) {
  const source = plainObject(message)
  if (!source) return null
  const id = shortText(source.id, 200)
  if (!id.trim() || !ROLES.has(source.role) || !KINDS.has(source.kind)) return null
  const out = { id, role: source.role, kind: source.kind, createdAt: timestamp(source.createdAt) ?? Date.now() }
  if (text(source.agentId)) out.agentId = shortText(source.agentId, 80)
  if (text(source.text)) out.text = shortText(source.text, MAX_TEXT)
  const payload = plainObject(source.payload)
  if (payload) out.payload = payload
  if (STATUS.has(source.status)) out.status = source.status
  if (source.streaming === true) out.streaming = true
  return out
}

export function normalizeTask(value) {
  const source = plainObject(value)
  if (!source) return null
  const id = shortText(source.id, 200)
  const createdAt = timestamp(source.createdAt)
  if (!id.trim() || createdAt === null) return null
  const messages = array(source.messages).map(normalizeMessage).filter(Boolean).slice(-MAX_MESSAGES)
  return {
    id,
    title: shortText(source.title, MAX_TITLE),
    createdAt,
    updatedAt: timestamp(source.updatedAt) ?? createdAt,
    context: normalizeContext(source.context),
    messages,
    ...(source.pinned === true ? { pinned: true } : {}),
  }
}

function readSnapshot(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return { tasks: [], activeTaskId: null, reason: 'unavailable' }
    const raw = store.getItem(WORKSPACE_TASKS_KEY)
    if (!raw) return { store, tasks: [], activeTaskId: null }
    let envelope
    try { envelope = JSON.parse(raw) } catch { return { store, tasks: [], activeTaskId: null } }
    if (typeof envelope?.version === 'number' && envelope.version !== VERSION) {
      return { tasks: [], activeTaskId: null, reason: 'unsupported-version' }
    }
    const tasks = new Map()
    for (const candidate of array(envelope?.tasks).slice(0, WORKSPACE_TASK_LIMIT)) {
      const task = normalizeTask(candidate)
      if (task && !tasks.has(task.id)) tasks.set(task.id, task)
    }
    const list = [...tasks.values()]
    const activeTaskId = text(envelope?.activeTaskId) && tasks.has(envelope.activeTaskId) ? envelope.activeTaskId : null
    return { store, tasks: list, activeTaskId }
  } catch {
    return { tasks: [], activeTaskId: null, reason: 'unavailable' }
  }
}

export function readWorkspaceTasks(storage) {
  const { tasks, activeTaskId } = readSnapshot(storage)
  return { tasks, activeTaskId }
}

function writeSnapshot(store, tasks, activeTaskId, previous) {
  try {
    store.setItem(WORKSPACE_TASKS_KEY, JSON.stringify({ version: VERSION, activeTaskId, tasks }))
    return { ok: true, tasks, activeTaskId }
  } catch (error) {
    const quota = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error?.name) || error?.code === 22 || error?.code === 1014
    return { ok: false, tasks: previous, activeTaskId, reason: quota ? 'quota' : 'unavailable' }
  }
}

export function upsertWorkspaceTask(task, storage) {
  const { store, tasks, activeTaskId, reason } = readSnapshot(storage)
  const next = normalizeTask(task)
  if (!next) return { ok: false, tasks, activeTaskId, reason: 'invalid' }
  if (!store) return { ok: false, tasks, activeTaskId, reason }
  const previous = tasks.find((item) => item.id === next.id)
  if (previous) next.createdAt = previous.createdAt
  const sorted = [next, ...tasks.filter((item) => item.id !== next.id)]
    .sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let bounded = sorted.slice(0, WORKSPACE_TASK_LIMIT)
  if (!bounded.includes(next)) return { ok: false, tasks, activeTaskId, reason: 'tasks-full' }
  // 保护活跃任务：若被数量上限挤出，则替换 bounded 中最旧的非本次任务。
  if (activeTaskId && !bounded.some((item) => item.id === activeTaskId)) {
    const activeTask = tasks.find((item) => item.id === activeTaskId)
    if (activeTask) {
      for (let i = bounded.length - 1; i >= 0; i -= 1) {
        if (bounded[i] !== next) { bounded[i] = activeTask; break }
      }
    }
  }
  while (true) {
    const fits = JSON.stringify({ version: VERSION, activeTaskId, tasks: bounded }).length <= MAX_SERIALIZED_LENGTH
    const result = fits ? writeSnapshot(store, bounded, activeTaskId, tasks) : { ok: false, tasks, activeTaskId, reason: 'too-large' }
    if (result.ok || !['quota', 'too-large'].includes(result.reason)) return result
    if (bounded.length === 1) return result
    // 只裁剪最旧的非活跃、非本次任务；活跃任务与本次任务永不被剪。
    let index = -1
    for (let i = bounded.length - 1; i >= 0; i -= 1) {
      if (bounded[i] !== next && bounded[i].id !== activeTaskId) { index = i; break }
    }
    if (index === -1) return result
    bounded = bounded.filter((_, i) => i !== index)
  }
}

export function deleteWorkspaceTask(id, storage) {
  const { store, tasks, activeTaskId, reason } = readSnapshot(storage)
  if (!store) return { ok: false, tasks, activeTaskId, reason }
  const next = tasks.filter((task) => task.id !== id)
  const nextActive = activeTaskId === id ? null : activeTaskId
  if (next.length === tasks.length && nextActive === activeTaskId) return { ok: true, tasks, activeTaskId }
  return writeSnapshot(store, next, nextActive, tasks)
}

export function setActiveTaskId(id, storage) {
  const { store, tasks, activeTaskId, reason } = readSnapshot(storage)
  if (!store) return { ok: false, tasks, activeTaskId, reason }
  const nextActive = text(id) && tasks.some((task) => task.id === id) ? id : null
  if (nextActive === activeTaskId) return { ok: true, tasks, activeTaskId }
  return writeSnapshot(store, tasks, nextActive, tasks)
}
