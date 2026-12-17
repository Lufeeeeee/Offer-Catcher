// 岗位分析 Agent：岗位匹配分析、模拟招聘官筛选，以及多 Agent 协作的一键求职准备。
import { chatRemote, chatRemoteStream, isRemoteReady } from '../ai.js'
import { analyzeJobMatch, screenResumeAsRecruiter, extractRoleFromText } from '../jobMatch.js'
import { buildMemoryPrompt, readAgentMemory } from '../agentMemory.js'
import { optimizeResume } from '../resumeOptimize.js'
import { parseResume } from '../resumeParse.js'
import { buildResumeText } from '../resumeAgent.js'
import { editableInfo, resolveFullInfo, resolveTemplate, buildPreview } from './resumeAdapter.js'
import { interviewerQuickQuestion } from './interviewerAdapter.js'

const cleanJd = (message) => {
  const text = String(message || '').trim()
  if (text.length > 60 && /\n/.test(text)) return text
  if (/(岗位职责|任职要求|职位要求|岗位要求|工作职责|招聘要求|Responsibilities|Qualifications)/i.test(text)) return text
  return ''
}

const roleFrom = (ctx, memory) => extractRoleFromText(ctx.message)
  || ctx.task?.context?.role
  || ctx.task?.context?.resumeInfo?.intent
  || ctx.resumeOrigin?.info?.intent
  || ctx.summary?.targetRole
  || memory?.profile?.intent
  || ''

const resumeInfoOf = async (ctx) => {
  const info = await resolveFullInfo(ctx)
  return info && Object.keys(info).length ? info : null
}

const matchIntro = (analysis) => `目标岗位：${analysis.role}｜匹配度 ${analysis.score} 分（${analysis.level}）`
  + (analysis.requirementCount ? `\n已覆盖 ${analysis.matched.length}/${analysis.requirementCount} 项要求。` : '')

async function remoteNarrative(ctx, system, user) {
  if (!isRemoteReady(ctx.aiSettings)) return ''
  try {
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }]
    if (ctx.onDelta) {
      return (await chatRemoteStream(ctx.aiSettings, messages, { temperature: 0.4, timeout: 15000, onDelta: ctx.onDelta, signal: ctx.signal })).trim()
    }
    return (await chatRemote(ctx.aiSettings, messages, { temperature: 0.4, timeout: 15000, signal: ctx.signal })).trim()
  } catch {
    return ''
  }
}

export async function jobMatch(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const info = await resumeInfoOf(ctx)
  if (!info && !ctx.summary?.rawText) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: '还没有简历，无法分析岗位匹配度。请先上传简历或用简历 Agent 生成一份。' },
      { role: 'assistant', kind: 'handoff', agentId: 'resume', payload: { target: 'resume-modal', agentId: 'resume', skillId: 'resume.generate', label: '生成完整简历', description: '生成简历后再做岗位匹配', args: { initialPhase: 'chat' }, status: 'pending' } },
    ] }
  }
  const jdText = ctx.task?.context?.jdText || cleanJd(ctx.message)
  const role = roleFrom(ctx, memory)
  const analysis = analyzeJobMatch({ info, summary: ctx.summary, jdText, role })
  if (!jdText && !analysis.requirementCount) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: '请告诉我目标岗位或直接粘贴岗位 JD，我就能逐条对照简历分析匹配度。例如：「我适合这个岗位吗？岗位：Java 开发工程师」。', payload: { needsInput: true } },
    ] }
  }
  const memoryPrompt = buildMemoryPrompt(memory)
  const narrative = await remoteNarrative(
    ctx,
    `你是岗位分析顾问。根据给定的简历匹配结果给出简短中文解读和 3 条可执行建议，不虚构经历。${memoryPrompt ? `\n${memoryPrompt}` : ''}`,
    JSON.stringify({ role: analysis.role, score: analysis.score, matched: analysis.matched.map((item) => item.text), missing: analysis.missing.map((item) => item.text) }),
  )
  const lines = [matchIntro(analysis)]
  if (analysis.strengths.length) lines.push(`\n优势：\n${analysis.strengths.map((item) => `- ${item}`).join('\n')}`)
  if (analysis.missing.length) lines.push(`\n待补齐：\n${analysis.missing.map((item) => `- ${item.text}`).join('\n')}`)
  if (narrative) lines.push(`\n${narrative.slice(0, 800)}`)
  else if (analysis.suggestions.length) lines.push(`\n建议：\n${analysis.suggestions.slice(0, 3).map((item) => `- ${item}`).join('\n')}`)
  return {
    messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: lines.join('\n') },
      { role: 'assistant', kind: 'job-match', agentId: 'job', payload: analysis },
      { role: 'assistant', kind: 'handoff', agentId: 'job', payload: { target: 'classic-configure', agentId: 'interviewer', skillId: 'interview.full', label: '针对该岗位模拟面试', description: '用当前简历和岗位开始一场针对性模拟面试', args: { role: analysis.role }, status: 'pending' } },
    ],
    contextPatch: jdText ? { jdText: jdText.slice(0, 8000), role: analysis.role } : { role: analysis.role },
    preferences: { onePage: memory?.preferences?.onePage },
  }
}

export async function recruiterScreen(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const info = await resumeInfoOf(ctx)
  if (!info && !ctx.summary?.rawText) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: '还没有简历可供筛选。请先上传简历或生成一份简历。' },
      { role: 'assistant', kind: 'handoff', agentId: 'resume', payload: { target: 'resume-modal', agentId: 'resume', skillId: 'resume.generate', label: '生成完整简历', description: '生成简历后再做招聘官筛选', args: { initialPhase: 'chat' }, status: 'pending' } },
    ] }
  }
  const jdText = ctx.task?.context?.jdText || cleanJd(ctx.message)
  const role = roleFrom(ctx, memory)
  const result = screenResumeAsRecruiter({ info, summary: ctx.summary, jdText, role })
  const narrative = await remoteNarrative(
    ctx,
    '你是一名严格的招聘官，请用不超过120字给出初筛意见，并列出最可能被追问的1个真实性问题。不要编造候选人经历。',
    JSON.stringify({ role: result.role, verdict: result.verdictLabel, reasons: result.reasons, risks: result.risks }),
  )
  const lines = [`模拟招聘官初筛结论：${result.verdictLabel}（${result.score} 分）`, ...result.reasons.map((item) => `- ${item}`)]
  if (narrative) lines.push(`\n招聘官点评：${narrative.slice(0, 600)}`)
  return {
    messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: lines.join('\n') },
      { role: 'assistant', kind: 'recruiter-screen', agentId: 'job', payload: result },
    ],
    contextPatch: jdText ? { jdText: jdText.slice(0, 8000), role: result.role } : { role: result.role },
  }
}

// 多 Agent 协作：读取经历 → 岗位分析 → 针对性简历 → 准备面试题。
export async function prepareApplication(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const step = (key, label, status = 'running') => ctx.updateStep?.(key, label, status)
  const role = extractRoleFromText(ctx.message) || memory?.profile?.intent || ctx.task?.context?.resumeInfo?.intent || ctx.resumeOrigin?.info?.intent || ctx.summary?.targetRole || ''
  const info = await resumeInfoOf(ctx)
  if (!info && !ctx.summary?.rawText) {
    step('resume-read', '简历 Agent · 等待个人经历', 'error')
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'resume', text: '我还没有你的简历材料。先上传 PDF/Word，或告诉我姓名、求职意向和经历，我来帮你准备整套求职材料。' },
      { role: 'assistant', kind: 'handoff', agentId: 'resume', payload: { target: 'resume-modal', agentId: 'resume', skillId: 'resume.generate', label: '生成完整简历', description: '准备简历后再继续岗位分析与面试准备', args: { initialPhase: 'chat' }, status: 'pending' } },
    ] }
  }
  step('resume-read', '简历 Agent · 已读取个人经历', 'done')
  step('job-analysis', '岗位 Agent · 正在分析岗位要求')
  const jdText = ctx.task?.context?.jdText || cleanJd(ctx.message)
  const analysis = analyzeJobMatch({ info, summary: ctx.summary, jdText, role })
  step('job-analysis', '岗位 Agent · 已分析岗位要求', 'done')
  step('resume-tailor', '简历 Agent · 正在生成针对性简历')
  const tailored = optimizeResume(info)
  const template = await resolveTemplate(ctx, ctx.message, memory)
  const versionInfo = ctx.saveVersion?.(tailored, { templateId: template.templateId, changedFields: [], note: `针对${analysis.role}优化` }) || { version: 1 }
  const preview = buildPreview(tailored, {
    template,
    changedFields: [],
    note: `针对${analysis.role}优化`,
    versionInfo,
    ctx: { ...ctx, task: { ...ctx.task, context: { ...(ctx.task?.context || {}), jdText } } },
  })
  step('resume-tailor', '简历 Agent · 已生成针对性简历', 'done')
  step('interview-prep', '面试官 Agent · 正在准备面试题')
  let interviewMessages = []
  try {
    const tailoredSummary = parseResume(buildResumeText(tailored))
    const follow = await interviewerQuickQuestion({
      ...ctx,
      message: '',
      summary: tailoredSummary,
      resumeFileName: `${(tailored.name || '候选人').trim()}_${(tailored.intent || analysis.role || '简历').trim()}_针对性简历`,
      task: { ...ctx.task, context: { ...(ctx.task?.context || {}), interviewSettings: { companyMode: 'general', role: analysis.role || tailored.intent || '', difficulty: 'auto' } } },
    })
    interviewMessages = follow.messages || []
  } catch { /* 出题失败不影响前面的简历与岗位分析 */ }
  step('interview-prep', '面试官 Agent · 已准备面试题', 'done')
  const intro = `已为「${analysis.role || '目标岗位'}」准备好求职材料。\n${matchIntro(analysis)}`
  return {
    messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: intro },
      { role: 'assistant', kind: 'job-match', agentId: 'job', payload: analysis },
      { role: 'assistant', kind: 'resume-preview', agentId: 'resume', payload: preview },
      ...interviewMessages,
    ],
    contextPatch: { resumeInfo: editableInfo(tailored), templateId: template.templateId, role: analysis.role, ...(jdText ? { jdText: jdText.slice(0, 8000) } : {}) },
    preferences: { templateId: template.templateId, color: template.color, onePage: template.onePage },
  }
}
