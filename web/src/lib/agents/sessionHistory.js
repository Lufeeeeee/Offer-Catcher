// 历史会话的纯函数：分类、搜索、置顶与按时间分组。可在 node --test 中直接验证。

export const HISTORY_FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'qa', label: '问答' },
  { id: 'resume', label: '简历' },
  { id: 'interview', label: '面试' },
  { id: 'coach', label: '复盘' },
  { id: 'job', label: '岗位' },
]

export const HISTORY_GROUPS = [
  { id: 'today', label: '今天' },
  { id: 'yesterday', label: '昨天' },
  { id: 'week', label: '最近七天' },
  { id: 'earlier', label: '更早' },
]

const MODE_CATEGORY = { qa: 'qa', resume: 'resume', interviewer: 'interview', coach: 'coach', job: 'job', basic: 'qa' }
const AGENT_CATEGORY = { qa: 'qa', basic: 'qa', resume: 'resume', interviewer: 'interview', coach: 'coach', job: 'job' }

const text = (value) => typeof value === 'string' ? value : ''
const timestampOf = (task) => {
  const value = typeof task?.updatedAt === 'string' ? Date.parse(task.updatedAt) : task?.updatedAt
  if (Number.isFinite(value)) return value
  const created = typeof task?.createdAt === 'string' ? Date.parse(task.createdAt) : task?.createdAt
  return Number.isFinite(created) ? created : 0
}

export function taskCategory(task) {
  const forced = task?.context?.mode || task?.context?.forcedAgent
  if (forced && MODE_CATEGORY[forced]) return MODE_CATEGORY[forced]
  const messages = Array.isArray(task?.messages) ? task.messages : []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    const category = AGENT_CATEGORY[message?.agentId]
    if (category) return category
    const target = message?.payload?.target
    if (typeof target === 'string') {
      if (target.startsWith('resume')) return 'resume'
      if (target.includes('interview') || target.includes('configure') || target === 'classic-upload') return 'interview'
      if (target.includes('report')) return 'coach'
    }
    if (message?.kind === 'question') return 'interview'
    if (message?.kind === 'job-match' || message?.kind === 'recruiter-screen') return 'job'
    if (message?.kind === 'resume-preview' || message?.kind === 'file-change' || message?.kind === 'document') return 'resume'
    if (message?.kind === 'coach-summary') return 'coach'
  }
  return 'other'
}

export function taskSearchText(task) {
  const parts = [text(task?.title)]
  for (const message of Array.isArray(task?.messages) ? task.messages : []) {
    parts.push(text(message?.text))
    const payload = message?.payload
    if (payload && typeof payload === 'object') {
      parts.push(text(payload.question), text(payload.label), text(payload.fileName), text(payload.description), text(payload.role))
      if (Array.isArray(payload.attachments)) parts.push(payload.attachments.map(text).join(' '))
    }
  }
  return parts.join('\n').toLowerCase()
}

export function taskMatchesQuery(task, query) {
  const q = text(query).trim().toLowerCase()
  if (!q) return true
  return taskSearchText(task).includes(q)
}

export function taskMatchesFilter(task, filter) {
  if (!filter || filter === 'all') return true
  return taskCategory(task) === filter
}

function startOfDay(value) {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function groupOf(updatedAt, now) {
  const today = startOfDay(now)
  const yesterdayDate = new Date(today)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const weekDate = new Date(today)
  weekDate.setDate(weekDate.getDate() - 6)
  if (updatedAt >= today) return 'today'
  if (updatedAt >= yesterdayDate.getTime()) return 'yesterday'
  if (updatedAt >= weekDate.getTime()) return 'week'
  return 'earlier'
}

function newestFirst(a, b) {
  const delta = timestampOf(b) - timestampOf(a)
  if (delta) return delta
  return String(a?.id || '').localeCompare(String(b?.id || ''))
}

export function filterAndGroupTasks(tasks, { query = '', filter = 'all', now = Date.now() } = {}) {
  const visible = (Array.isArray(tasks) ? tasks : [])
    .filter((task) => taskMatchesFilter(task, filter) && taskMatchesQuery(task, query))
    .slice()
    .sort(newestFirst)
  const pinned = visible.filter((task) => task?.pinned === true)
  const buckets = new Map(HISTORY_GROUPS.map((group) => [group.id, []]))
  for (const task of visible) {
    if (task?.pinned === true) continue
    buckets.get(groupOf(timestampOf(task), now)).push(task)
  }
  const groups = HISTORY_GROUPS
    .map((group) => ({ ...group, tasks: buckets.get(group.id) }))
    .filter((group) => group.tasks.length > 0)
  return { pinned, groups, total: visible.length }
}
