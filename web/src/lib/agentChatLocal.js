// 简历 Agent 端侧实现：与 server/agentChat.mjs 同逻辑，直接调用远程模型，无模型时规则兜底。
import { chatRemote, isRemoteReady } from './ai.js'

const EDITABLE_FIELDS = ['name', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw']
const EDITABLE_SET = new Set(EDITABLE_FIELDS)
const FIELD_ALIASES = {
  name: ['name', '姓名', '名字'],
  intent: ['intent', '求职意向', '意向', '目标岗位', '应聘岗位'],
  education: ['education', '教育背景', '教育经历', '学历'],
  skills: ['skills', '技能', '核心技能', '专业技能'],
  projectsRaw: ['projectsraw', '项目经历', '项目'],
  workRaw: ['workraw', '工作经历', '实习经历', '实习工作', '工作'],
  selfEval: ['selfeval', '自我评价', '个人评价'],
  contactRaw: ['contactraw', '联系方式', '联系信息'],
}
const FIELD_LABELS = {
  name: '姓名',
  intent: '求职意向',
  education: '教育背景',
  skills: '技能',
  projectsRaw: '项目经历',
  workRaw: '工作或实习经历',
  selfEval: '自我评价',
  contactRaw: '联系方式',
}
const ALIAS_TO_FIELD = new Map()
for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
  for (const alias of aliases) ALIAS_TO_FIELD.set(alias, field)
}

const fallbackResult = (info, reply, changes = {}) => ({
  reply,
  info: Object.keys(changes).length ? { ...info, ...changes } : info,
  changedFields: Object.keys(changes),
  fallback: true,
})

function validatePayload(payload) {
  if (!payload?.info || typeof payload.info !== 'object' || Array.isArray(payload.info)) return '简历信息格式无效，未做任何修改。'
  const message = payload.message
  if (typeof message !== 'string' || !message.trim() || message.trim().length > 1000) return '修改指令需为 1—1000 字，未做任何修改。'
  const history = payload.history ?? []
  if (!Array.isArray(history) || history.length > 12 || history.some((item) => (
    !item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string'
  ))) return '对话历史最多 12 条，且仅支持 user/assistant 文本消息，未做任何修改。'
  return ''
}

function resolveSettings(settings) {
  const source = settings && typeof settings === 'object' ? settings : {}
  return {
    provider: source.provider || 'remote',
    baseURL: String(source.baseURL || '').trim(),
    apiKey: String(source.apiKey || '').trim(),
    model: String(source.model || '').trim(),
  }
}

function editableInfo(info) {
  return Object.fromEntries(EDITABLE_FIELDS.map((field) => [
    field,
    typeof info[field] === 'string' ? info[field] : '',
  ]))
}

function parseChanges(text) {
  const cleaned = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) return null
  if (!parsed.changes || typeof parsed.changes !== 'object' || Array.isArray(parsed.changes)) return null
  const changes = {}
  for (const [field, value] of Object.entries(parsed.changes)) {
    if (!EDITABLE_SET.has(field) || typeof value !== 'string') return null
    changes[field] = value
  }
  return { reply: parsed.reply.trim(), changes }
}

function fallbackField(message) {
  const edit = message.match(/^把\s*(.+?)\s*改为\s*([\s\S]+)$/)
  const clear = message.match(/^清空\s*(.+?)$/)
  const alias = (edit?.[1] || clear?.[1] || '').trim().replace(/\s+/g, '').toLowerCase()
  const field = ALIAS_TO_FIELD.get(alias)
  if (!field) return null
  if (clear) return { field, value: '' }
  const value = edit[2].trim()
  return value ? { field, value } : null
}

export function runAgentFallback(payload = {}) {
  const info = payload.info
  if (!info || typeof info !== 'object' || Array.isArray(info)) return fallbackResult(info, '简历信息格式无效，未做任何修改。')
  const message = typeof payload.message === 'string' ? payload.message.trim() : ''
  if (!message || message.length > 1000) return fallbackResult(info, '修改指令需为 1—1000 字，未做任何修改。')
  const command = fallbackField(message)
  if (!command) {
    return fallbackResult(info, '尚未配置 AI 模型，目前仅支持“把X改为Y”和“清空X”。开放式修改请在设置中配置模型接口。')
  }
  const reply = command.value
    ? `已将${FIELD_LABELS[command.field]}改为“${command.value}”。`
    : `已清空${FIELD_LABELS[command.field]}。`
  return fallbackResult(info, reply, { [command.field]: command.value })
}

export async function runAgentChat(payload = {}) {
  const validationError = validatePayload(payload)
  if (validationError) return fallbackResult(payload.info, validationError)
  const { info } = payload
  const settings = resolveSettings(payload.settings)
  if (!isRemoteReady(settings)) return runAgentFallback(payload)

  const history = (payload.history ?? []).map(({ role, content }) => ({ role, content }))
  const messages = [
    {
      role: 'system',
      content: `你是简历修改助手。只能根据用户明确提供的信息修改简历，禁止编造经历、技能、公司、学校、数字或成果。仅允许修改 ${EDITABLE_FIELDS.join('、')}，changes 中不得出现其他字段；不修改的字段不要放入 changes。只返回严格 JSON：{"reply":"简短中文回复","changes":{"字段名":"新的字符串值"}}，不要 markdown 或额外解释。当前可编辑简历字段：${JSON.stringify(editableInfo(info))}`,
    },
    ...history,
    { role: 'user', content: payload.message.trim() },
  ]

  let text
  try {
    text = await chatRemote(settings, messages, { temperature: 0.2, timeout: 15000 })
  } catch {
    return fallbackResult(info, 'AI 修改暂时不可用，简历未做任何更改，请稍后重试。')
  }
  const parsed = parseChanges(text)
  if (!parsed) return fallbackResult(info, '模型返回内容无法安全应用，简历未做任何更改，请重试。')
  const changedFields = Object.keys(parsed.changes)
  return {
    reply: parsed.reply,
    info: { ...info, ...parsed.changes },
    changedFields,
    fallback: false,
  }
}
