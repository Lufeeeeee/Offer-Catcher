// 快速提问从首问开始；显式追问只取本任务的所选题和本次回答。远程出题不可用时复用本地引擎。
import { chatRemote, isRemoteReady, remoteHint, remoteQuestion } from '../ai.js'
import { buildMemoryPrompt, readAgentMemory } from '../agentMemory.js'
import { CLOSING_QUESTION, answerQuality, autoTierRange, difficultyById, firstQuestion, followUp, resolveRole } from '../engine.js'
import { basicReply } from './basicAdapter.js'

function resolveSettings(ctx) {
  return ctx.task?.context?.interviewSettings || ctx.lockedSettings || { companyMode: 'general', difficulty: 'auto' }
}

function resolveTier(settings, summary) {
  const id = settings?.difficulty
  if (!id || id === 'auto') return autoTierRange(summary).start
  return difficultyById(id).tier
}

const textReply = (text) => ({ messages: [{ role: 'assistant', kind: 'text', agentId: 'interviewer', text }] })
const missingQuestion = () => textReply('当前任务中找不到指定的题卡。请重新选择题目，或先让我出一道新题。')
const wrongSource = () => textReply('这道题不属于当前版本的简历。请用当前材料出一道新题，再回答或获取提示。')

function taskQuestionCard(task, questionId) {
  const cards = (task?.messages || []).filter((m) => m?.kind === 'question' && typeof m.payload?.question === 'string' && m.payload.question.trim())
  return questionId == null ? cards.at(-1) : cards.find((m) => m.id === questionId)
}

// 远程校验有时会把两段式原题截成第一问。截短、改标点或重新索要自我介绍，都不算追问。
const questionKey = (text) => text.replace(/[\s，。！？；：、,.!?;:]/g, '')
const introRequest = /(?:请你?[先再]?|先)(?:用.{1,4}分钟)?(?:做(?:一?个|一下)?)?(?:简[单短]的?)?(?:自我介绍|介绍一下你?自己)/
const isFreshFollowUp = (original, next) => !questionKey(original).includes(questionKey(next)) && !introRequest.test(next)

const uploadHandoff = () => ({
  role: 'assistant', kind: 'handoff', agentId: 'interviewer',
  payload: { target: 'classic-upload', agentId: 'interviewer', skillId: 'interview.full', label: '上传简历', description: '上传简历后开始面试准备', status: 'pending' },
})

const fullInterviewHandoff = () => ({
  role: 'assistant', kind: 'handoff', agentId: 'interviewer',
  payload: { target: 'classic-configure', agentId: 'interviewer', skillId: 'interview.full', label: '开始完整模拟面试', description: '进入完整面试流程（语音 / 满意度 / 逐轮追问）', status: 'pending' },
})

export async function interviewerQuickQuestion(ctx) {
  const questionId = ctx.args?.questionId
  const card = questionId == null ? null : taskQuestionCard(ctx.task, questionId)
  if (questionId != null && !card) return missingQuestion()
  if (card && card.payload.resumeSourceId !== ctx.resumeSourceId) return wrongSource()
  if (!ctx.summary) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'interviewer', text: '还没有简历，无法定向出题。请先上传简历或用简历Agent生成一份。' },
      uploadHandoff(),
    ] }
  }
  // 简历审阅自动接力与普通出题不绑定旧题；显式追问也不拼接聊天全文或其他练习场次。
  const answer = typeof ctx.message === 'string' ? ctx.message.trim() : ''
  if (card && !answer) return textReply('请先写下你对这道题的回答，我会根据你的回答追问。')
  if (card && card.payload.question === CLOSING_QUESTION) return textReply('这一组追问已结束。你可以开始完整模拟面试，留下可复盘的逐轮回答。')
  const round = card ? { q: card.payload.question.trim(), a: answer } : null
  const history = round ? [round] : []
  const asked = new Set()
  if (card) {
    const byId = new Map((ctx.task?.messages || []).filter((m) => m.kind === 'question').map((m) => [m.id, m]))
    const seen = new Set()
    for (let ancestor = card; ancestor && !seen.has(ancestor.id); ancestor = byId.get(ancestor.payload?.replyTo)) {
      seen.add(ancestor.id)
      if (typeof ancestor.payload?.question === 'string') asked.add(ancestor.payload.question.trim())
    }
  }
  const settings = resolveSettings(ctx)
  const tier = resolveTier(settings, ctx.summary)
  let question = null
  let source = 'local'
  try {
    const remote = await remoteQuestion({ aiSettings: ctx.aiSettings, summary: ctx.summary, settings, tier, history, asked })
    if (remote?.question && (!round || [...asked].every((old) => isFreshFollowUp(old, remote.question)))) {
      question = remote.question
      source = 'remote'
    }
  } catch { /* 远程失败回退本地引擎 */ }
  if (!question) {
    if (round) {
      const quality = answerQuality(answer, resolveRole(ctx.summary, settings), round.q)
      const options = { summary: ctx.summary, settings, tier, answer, quality, asked }
      question = followUp(options).text
      if (!isFreshFollowUp(round.q, question)) {
        asked.add(question)
        question = followUp(options).text
      }
    } else {
      question = firstQuestion(ctx.summary, settings, tier)
    }
  }
  const payload = { question, source, tier }
  if (ctx.resumeSourceId) payload.resumeSourceId = ctx.resumeSourceId
  if (card) payload.replyTo = card.id
  if (typeof ctx.resumeFileName === 'string' && ctx.resumeFileName.trim()) payload.resumeFileName = ctx.resumeFileName
  return { messages: [
    { role: 'assistant', kind: 'question', agentId: 'interviewer', payload },
    fullInterviewHandoff(),
  ] }
}

// 真实性深度追问：围绕回答里的细节、个人贡献和可核实结果继续追问，避免泛泛而谈。
export async function interviewerDeepFollowUp(ctx) {
  const questionId = ctx.args?.questionId
  const task = ctx.task || { messages: [] }
  const cards = (task.messages || []).filter((m) => m?.kind === 'question' && typeof m.payload?.question === 'string')
  const card = questionId != null ? cards.find((m) => m.id === questionId) : cards.at(-1)
  if (questionId != null && !card) return textReply('当前任务中找不到指定的题卡。请重新选择题目。')
  if (card && card.payload.resumeSourceId !== ctx.resumeSourceId) return wrongSource()
  const question = card?.payload.question?.trim()
  if (!question) return textReply('当前还没有可追问的题目。请先让我出一道面试题。')
  const answer = typeof ctx.message === 'string' ? ctx.message.trim() : ''
  if (!answer) return textReply('请先写下你对这道题的回答，我会针对细节和真实性继续追问。')
  const memory = ctx.memory || readAgentMemory()
  let next = ''
  let source = 'local'
  if (isRemoteReady(ctx.aiSettings)) {
    try {
      const memoryPrompt = buildMemoryPrompt(memory)
      const text = await chatRemote(ctx.aiSettings, [
        { role: 'system', content: `你是严格的面试官，负责真实性深度追问。根据候选人的回答，挑一个最需要核实的细节（个人贡献、具体做法、数据来源、结果真实性）提出一个追问，只输出追问问题本身，不要解释。${memoryPrompt ? `\n${memoryPrompt}` : ''}` },
        { role: 'user', content: `原题：${question}\n候选人回答：${answer}` },
      ], { temperature: 0.4, timeout: 15000, signal: ctx.signal })
      const cleaned = String(text || '').trim().replace(/^追问[:：]\s*/, '').replace(/^["“]|["”]$/g, '')
      if (cleaned && cleaned.length >= 6 && cleaned.length <= 240) { next = cleaned; source = 'remote' }
    } catch { /* 远程失败使用本地深度追问 */ }
  }
  if (!next) {
    const focus = answer.replace(/\s+/g, '').slice(0, 36)
    next = `你说到「${focus}${answer.replace(/\s+/g, '').length > 36 ? '…' : ''}」，请具体说明：这部分哪些是你亲自做的？关键取舍是什么？结果有哪些可核实的依据？`
  }
  const payload = { question: next, source, tier: resolveTier(resolveSettings(ctx), ctx.summary), deep: true }
  if (ctx.resumeSourceId) payload.resumeSourceId = ctx.resumeSourceId
  if (card) payload.replyTo = card.id
  if (typeof ctx.resumeFileName === 'string' && ctx.resumeFileName.trim()) payload.resumeFileName = ctx.resumeFileName
  return { messages: [
    { role: 'assistant', kind: 'question', agentId: 'interviewer', payload },
    fullInterviewHandoff(),
  ] }
}

export async function interviewerHint(ctx) {
  const questionId = ctx.args?.questionId
  const card = taskQuestionCard(ctx.task, questionId)
  if (questionId != null && !card) return missingQuestion()
  if (card && card.payload.resumeSourceId !== ctx.resumeSourceId) return wrongSource()
  const question = card?.payload.question.trim() || ctx.rounds?.at(-1)?.q || ctx.currentQuestion
  if (!question) return basicReply({ args: { topic: 'no-question' } })
  if (!ctx.summary) return basicReply({ args: { topic: 'hint-unavailable' } })
  let hint = null
  try {
    hint = await remoteHint({ aiSettings: ctx.aiSettings, summary: ctx.summary, question, history: [] })
  } catch { /* 提示失败仅返回 null，由下方提示 */ }
  return hint ? textReply(hint) : basicReply({ args: { topic: 'hint-unavailable' } })
}
