import { chatRemote, chatRemoteStream, coachSystemPrompt, isRemoteReady } from '../ai.js'
import { buildMemoryPrompt, readAgentMemory } from '../agentMemory.js'
import { tierLabel } from '../engine.js'
import { reportForHistoryEntry } from '../practiceFeedback.js'
import { readPracticeHistory } from '../practiceHistory.js'
import { basicReply } from './basicAdapter.js'

const stripFences = (text) => String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

function pickEntry(ctx) {
  const entries = readPracticeHistory()
  const id = ctx.args?.entryId
  return id == null ? entries[0] : entries.find((entry) => entry.id === id)
}

const missingEntry = () => ({ messages: [{
  role: 'assistant', kind: 'text', agentId: 'coach',
  text: '本机练习历史中找不到指定的记录。请重新选择一场练习，或先完成一次模拟面试。',
}] })

const transcriptOf = (rounds) => rounds
  .map((r, i) => `第${i + 1}轮（强度：${tierLabel(r.tier)}）\n面试官：${r.q}\n候选人：${r.a}`)
  .join('\n\n')

const startInterviewHandoff = () => ({
  role: 'assistant', kind: 'handoff', agentId: 'coach',
  payload: { target: 'classic-configure', agentId: 'interviewer', skillId: 'interview.full', label: '开始模拟面试', description: '完成一次面试后即可复盘', status: 'pending' },
})

async function remoteComment(ctx, entry) {
  const settingsLabel = entry.settings.companyMode === 'company' ? `${entry.settings.company} · ${entry.settings.role}` : '通用面试'
  const messages = [
    { role: 'system', content: coachSystemPrompt() },
    { role: 'user', content: `面试设置：${settingsLabel}\n问答记录：\n${transcriptOf(entry.rounds)}\n\n请用不超过120字给出总评，并给1-3条可执行改进建议。只评价已回答的内容，不给出升档或录用结论。输出严格 JSON：{"comment":"总评","suggestions":["建议"]}，不要 markdown。` },
  ]
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let text
    try {
      text = await chatRemote(ctx.aiSettings, messages, { temperature: 0.4, timeout: 15000 })
    } catch {
      return null
    }
    try {
      const parsed = JSON.parse(stripFences(text))
      if (typeof parsed?.comment === 'string' && parsed.comment.trim()) return parsed.comment.trim().slice(0, 400)
    } catch { /* 解析失败重试一次 */ }
    if (attempt === 0) {
      messages.push({ role: 'assistant', content: text })
      messages.push({ role: 'user', content: '输出不合格。只输出严格 JSON：{"comment":"不超过120字总评","suggestions":["建议"]}，不要 markdown。' })
    }
  }
  return null
}

export async function coachReview(ctx) {
  const entry = pickEntry(ctx)
  if (!entry) {
    if (ctx.args?.entryId != null) return missingEntry()
    return { messages: [...basicReply({ args: { topic: 'no-practice' } }).messages, startInterviewHandoff()] }
  }
  const report = reportForHistoryEntry(entry)
  const messages = []
  if (isRemoteReady(ctx.aiSettings)) {
    const comment = await remoteComment(ctx, entry)
    if (comment) messages.push({ role: 'assistant', kind: 'text', agentId: 'coach', text: comment })
  }
  messages.push({ role: 'assistant', kind: 'coach-summary', agentId: 'coach', payload: {
    id: `report-${entry.id}`, entryId: entry.id,
    scores: report.scores,
    overview: report.overview,
    readiness: report.readiness,
    highlights: report.highlights || [],
    improvements: report.improvements || [],
    suggestions: report.suggestions || [],
    star: report.star,
    settings: entry.settings,
  } })
  messages.push({ role: 'assistant', kind: 'handoff', agentId: 'coach', payload: {
    target: 'history-report', agentId: 'coach', skillId: 'coach.report', label: '查看完整报告',
    description: '打开该次练习的完整复盘报告', args: { entryId: entry.id }, status: 'pending',
  } })
  return { messages }
}

export async function coachAdvice(ctx) {
  const entry = pickEntry(ctx)
  if (!entry) return ctx.args?.entryId != null ? missingEntry() : basicReply({ args: { topic: 'no-practice' } })
  if (!isRemoteReady(ctx.aiSettings)) return basicReply({ args: { topic: 'coach-unavailable' } })
  const transcript = transcriptOf(entry.rounds)
  const memory = ctx.memory || readAgentMemory()
  const memoryPrompt = buildMemoryPrompt(memory)
  const system = `${coachSystemPrompt().replace('输出严格 JSON，不要 markdown 代码块。', '输出自然中文建议，不要 markdown。')}${memoryPrompt ? `\n${memoryPrompt}` : ''}`
  try {
    const messages = [
      { role: 'system', content: system },
      { role: 'user', content: `练习问答记录：\n${transcript}\n\n候选人问题：${ctx.message}\n请给出温和、具体、可执行的改进建议。` },
    ]
    const text = ctx.onDelta
      ? await chatRemoteStream(ctx.aiSettings, messages, { temperature: 0.5, timeout: 15000, onDelta: ctx.onDelta, signal: ctx.signal })
      : await chatRemote(ctx.aiSettings, messages, { temperature: 0.5, timeout: 15000, signal: ctx.signal })
    return { messages: [{ role: 'assistant', kind: 'text', agentId: 'coach', text: text.slice(0, 2000) }] }
  } catch {
    return basicReply({ args: { topic: 'coach-unavailable' } })
  }
}
