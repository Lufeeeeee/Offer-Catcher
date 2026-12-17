// 个性化求职长期记忆：只保存用户确认或真实产生的信息，按需注入各 Agent 提示词。
// 存储失败不影响主流程；所有读取都做结构校验，避免旧数据或损坏数据污染提示词。

export const AGENT_MEMORY_KEY = 'offer-catcher:agent-memory:v1'
export const AGENT_MEMORY_EVENT = 'offer-catcher:memory-updated'
const VERSION = 1
const MAX_TEXT = 4000
const MAX_LIST = 12
const PROFILE_FIELDS = ['name', 'intent', 'education', 'skills', 'phone', 'email', 'contactRaw', 'age']
const PREF_FIELDS = ['templateId', 'color', 'onePage']

const text = (value) => typeof value === 'string' ? value : ''
const short = (value, limit = 200) => text(value).trim().slice(0, limit)
const plain = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : null
const array = (value) => Array.isArray(value) ? value : []

function emptyMemory() {
  return { profile: {}, preferences: {}, weaknesses: [], interviewHistory: [], updatedAt: null }
}

function normalizeMemory(value) {
  const source = plain(value) || {}
  const profile = {}
  const rawProfile = plain(source.profile) || {}
  for (const field of PROFILE_FIELDS) {
    const item = short(rawProfile[field], field === 'contactRaw' || field === 'education' || field === 'skills' ? 800 : 200)
    if (item) profile[field] = item
  }
  const preferences = {}
  const rawPref = plain(source.preferences) || {}
  if (short(rawPref.templateId, 80)) preferences.templateId = short(rawPref.templateId, 80)
  if (short(rawPref.color, 40)) preferences.color = short(rawPref.color, 40)
  if (typeof rawPref.onePage === 'boolean') preferences.onePage = rawPref.onePage
  const weaknesses = array(source.weaknesses).map((item) => {
    const row = plain(item)
    if (!row) return null
    const label = short(row.label, 120)
    const detail = short(row.detail, 500)
    if (!label && !detail) return null
    return { label: label || '待加强', detail, ...(Number.isFinite(row.round) ? { round: row.round } : {}), createdAt: Number.isFinite(row.createdAt) ? row.createdAt : null }
  }).filter(Boolean).slice(0, MAX_LIST)
  const interviewHistory = array(source.interviewHistory).map((item) => {
    const row = plain(item)
    if (!row || !short(row.id, 120)) return null
    return {
      id: short(row.id, 120),
      role: short(row.role, 120),
      company: short(row.company, 120),
      date: Number.isFinite(row.date) ? row.date : null,
      rounds: Number.isFinite(row.rounds) ? row.rounds : 0,
      summary: short(row.summary, 400),
      weaknesses: array(row.weaknesses).map((w) => short(w, 200)).filter(Boolean).slice(0, 4),
    }
  }).filter(Boolean).slice(0, MAX_LIST)
  return {
    profile,
    preferences,
    weaknesses,
    interviewHistory,
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : null,
  }
}

export function readAgentMemory(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (!store) return emptyMemory()
    const raw = store.getItem(AGENT_MEMORY_KEY)
    if (!raw) return emptyMemory()
    const parsed = JSON.parse(raw)
    if (parsed?.version !== VERSION) return emptyMemory()
    return normalizeMemory(parsed)
  } catch {
    return emptyMemory()
  }
}

function notify() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(AGENT_MEMORY_EVENT))
    }
  } catch { /* 非浏览器环境忽略 */ }
}

function writeMemory(memory, storage) {
  const normalized = normalizeMemory({ ...memory, updatedAt: Date.now() })
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (store) store.setItem(AGENT_MEMORY_KEY, JSON.stringify({ version: VERSION, ...normalized }))
  } catch { /* 空间不足时保留内存态 */ }
  notify()
  return normalized
}

export function updateAgentMemory(patch = {}, storage) {
  const current = readAgentMemory(storage)
  const next = normalizeMemory({
    profile: { ...current.profile, ...(plain(patch.profile) || {}) },
    preferences: { ...current.preferences, ...(plain(patch.preferences) || {}) },
    weaknesses: Array.isArray(patch.weaknesses) ? patch.weaknesses : current.weaknesses,
    interviewHistory: Array.isArray(patch.interviewHistory) ? patch.interviewHistory : current.interviewHistory,
  })
  return writeMemory(next, storage)
}

export function rememberResumeInfo(info, storage) {
  const source = plain(info)
  if (!source) return readAgentMemory(storage)
  const profile = {}
  for (const field of ['name', 'intent', 'education', 'skills', 'phone', 'email', 'contactRaw', 'age']) {
    const value = short(source[field], field === 'contactRaw' || field === 'education' || field === 'skills' ? 800 : 200)
    if (value) profile[field] = value
  }
  if (!Object.keys(profile).length) return readAgentMemory(storage)
  return updateAgentMemory({ profile }, storage)
}

export function rememberPreferences(preferences, storage) {
  const source = plain(preferences)
  if (!source) return readAgentMemory(storage)
  const next = {}
  if (short(source.templateId, 80)) next.templateId = short(source.templateId, 80)
  if (short(source.color, 40)) next.color = short(source.color, 40)
  if (typeof source.onePage === 'boolean') next.onePage = source.onePage
  if (!Object.keys(next).length) return readAgentMemory(storage)
  return updateAgentMemory({ preferences: next }, storage)
}

// 练习完成后自动沉淀：面试历史摘要 + 薄弱项，供后续复盘和改简历直接使用。
export function rememberPractice(entry, report, storage) {
  if (!entry || !report || report.insufficient) return readAgentMemory(storage)
  const current = readAgentMemory(storage)
  const weaknesses = []
  const improvements = array(report.improvements).map((item) => plain(item)).filter(Boolean)
  for (const item of improvements.slice(0, 4)) {
    const detail = short(item.text, 300)
    if (!detail) continue
    weaknesses.push({ label: short(detail.split(/[。；;]/)[0], 60), detail, ...(Number.isFinite(item.round) ? { round: item.round } : {}), createdAt: Date.now() })
  }
  if (!weaknesses.length) {
    for (const item of array(report.suggestions).slice(0, 2)) {
      const detail = short(item, 300)
      if (detail) weaknesses.push({ label: short(detail.split(/[。；;]/)[0], 60), detail, createdAt: Date.now() })
    }
  }
  const mergedWeaknesses = [...weaknesses, ...current.weaknesses]
    .filter((item, index, list) => list.findIndex((other) => other.detail === item.detail) === index)
    .slice(0, MAX_LIST)
  const summary = short(
    report.readiness?.reason || report.overview?.summary || array(report.highlights)[0]?.text || array(report.improvements)[0]?.text || '',
    300,
  )
  const historyItem = {
    id: short(entry.id, 120),
    role: short(entry.settings?.role, 120),
    company: short(entry.settings?.company, 120),
    date: entry.completedAt || entry.createdAt || Date.now(),
    rounds: Number.isFinite(report.overview?.rounds) ? report.overview.rounds : array(entry.rounds).length,
    summary,
    weaknesses: weaknesses.map((item) => short(item.detail, 160)).slice(0, 4),
  }
  const interviewHistory = [historyItem, ...current.interviewHistory.filter((item) => item.id !== historyItem.id)].slice(0, MAX_LIST)
  return updateAgentMemory({ weaknesses: mergedWeaknesses, interviewHistory }, storage)
}

export function clearAgentMemory(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    if (store) store.removeItem(AGENT_MEMORY_KEY)
  } catch { /* ignore */ }
  notify()
}

export function memoryHighlights(memory) {
  const rows = []
  const p = memory?.profile || {}
  if (p.name) rows.push({ label: '姓名', value: p.name })
  if (p.intent) rows.push({ label: '求职方向', value: p.intent })
  if (p.education) rows.push({ label: '教育背景', value: p.education.split('\n')[0] })
  if (p.skills) rows.push({ label: '核心技能', value: p.skills.split('\n')[0].slice(0, 80) })
  const pref = memory?.preferences || {}
  if (pref.templateId) rows.push({ label: '偏好模板', value: pref.templateId })
  if (pref.color) rows.push({ label: '偏好配色', value: pref.color })
  if (typeof pref.onePage === 'boolean') rows.push({ label: '篇幅偏好', value: pref.onePage ? '控制在一页' : '不限页数' })
  return rows
}

// 精简提示词片段：只给模型已确认的长期信息，不包含聊天记录、密钥或文件原文。
export function buildMemoryPrompt(memory) {
  const m = memory || emptyMemory()
  const lines = []
  const profile = m.profile || {}
  const profileText = Object.entries(profile)
    .filter(([, value]) => short(value))
    .map(([key, value]) => `${key}: ${short(value, 300)}`)
    .join('；')
  if (profileText) lines.push(`用户已确认的个人资料：${profileText}`)
  const pref = m.preferences || {}
  const prefParts = []
  if (pref.templateId) prefParts.push(`偏好模板 ${pref.templateId}`)
  if (pref.color) prefParts.push(`偏好${pref.color}配色`)
  if (typeof pref.onePage === 'boolean') prefParts.push(pref.onePage ? '要求控制在一页' : '不限页数')
  if (prefParts.length) lines.push(`简历偏好：${prefParts.join('，')}`)
  if (m.weaknesses?.length) {
    lines.push(`历史面试薄弱项：${m.weaknesses.slice(0, 5).map((item) => short(item.detail || item.label, 160)).join('；')}`)
  }
  if (m.interviewHistory?.length) {
    const last = m.interviewHistory[0]
    lines.push(`最近一次练习：${last.role || '通用面试'}${last.company ? `（${last.company}）` : ''}，${last.rounds} 轮${last.summary ? `，${short(last.summary, 160)}` : ''}`)
  }
  return lines.length ? `以下是用户已确认的长期求职记忆，仅作背景参考，不要虚构未提供的经历：\n${lines.join('\n')}` : ''
}
