// 岗位分析 Agent：岗位匹配分析、模拟招聘官筛选，以及多 Agent 协作的一键求职准备。
import { chatRemote, chatRemoteStream, isRemoteReady } from '../ai.js'
import { analyzeJobMatch, screenResumeAsRecruiter, extractRoleFromText } from '../jobMatch.js'
import { extractJdRequirements } from '../jobRequirements.js'
import { buildMemoryPrompt, readAgentMemory } from '../agentMemory.js'
import { optimizeResume } from '../resumeOptimize.js'
import { parseResume } from '../resumeParse.js'
import { buildResumeText } from '../resumeAgent.js'
import { matchRoleKnowledge, formatRoleBrief } from '../roleKnowledge.js'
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

// JD 岗位解析：提取岗位要求、核心职责、技能与面试考察点，并保存 JD 供后续匹配使用。
export async function jobParseJd(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const raw = cleanJd(ctx.message) || ctx.task?.context?.jdText || ''
  const role = roleFrom(ctx, memory) || (raw.match(/(?:岗位|职位|招聘)[：:\s]*([一-龥A-Za-z0-9+#./· -]{2,24})/)?.[1]?.trim() || '')
  if (!raw.trim() && !role) {
    return { messages: [{ role: 'assistant', kind: 'text', agentId: 'job', text: '请粘贴完整的岗位 JD，或告诉我岗位名称，例如：「帮我解析这份 JD：岗位职责……任职要求……」。', payload: { needsInput: true } }] }
  }
  const requirements = raw.trim() ? extractJdRequirements(raw) : []
  const brief = matchRoleKnowledge(role)
  const label = role || brief.name || '目标岗位'
  const lines = [`「${label}」岗位解析`, '']
  if (requirements.length) {
    lines.push('岗位要求提取：')
    requirements.forEach((item, index) => lines.push(`${index + 1}. ${item.text}`))
    lines.push('')
  }
  lines.push(formatRoleBrief(brief))
  if (!raw.trim()) lines.push('', '提示：粘贴完整 JD 可以提取更准确的岗位要求。')
  return {
    messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: lines.join('\n') },
      { role: 'assistant', kind: 'handoff', agentId: 'job', payload: { target: 'classic-configure', agentId: 'interviewer', skillId: 'interview.full', label: '针对该岗位模拟面试', description: '用当前简历和岗位开始一场针对性模拟面试', args: { role: label }, status: 'pending' } },
    ],
    contextPatch: raw.trim() ? { jdText: raw.slice(0, 8000), role: label } : { role: label },
  }
}

// 能力差距与提升计划：对照目标岗位列出待补齐能力，并生成四周提升计划。
export async function jobGap(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const info = await resumeInfoOf(ctx)
  if (!info && !ctx.summary?.rawText) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: '还没有简历，无法分析能力差距。请先上传简历或生成一份简历。' },
      { role: 'assistant', kind: 'handoff', agentId: 'resume', payload: { target: 'resume-modal', agentId: 'resume', skillId: 'resume.generate', label: '生成完整简历', description: '生成简历后再做能力差距分析', args: { initialPhase: 'chat' }, status: 'pending' } },
    ] }
  }
  const jdText = ctx.task?.context?.jdText || cleanJd(ctx.message)
  const role = roleFrom(ctx, memory)
  const analysis = analyzeJobMatch({ info, summary: ctx.summary, jdText, role })
  if (!jdText && !analysis.requirementCount) {
    return { messages: [{ role: 'assistant', kind: 'text', agentId: 'job', text: '请告诉我目标岗位或粘贴岗位 JD，我会对照简历列出能力差距和提升计划。', payload: { needsInput: true } }] }
  }
  const gaps = analysis.missing.slice(0, 5)
  const lines = [`「${analysis.role}」能力差距分析`, '', matchIntro(analysis)]
  if (analysis.matched.length) lines.push('', `已具备：${analysis.matched.slice(0, 5).map((item) => item.text.slice(0, 28)).join('、')}`)
  if (!gaps.length) {
    lines.push('', '当前简历已覆盖主要岗位要求，没有明显能力缺口。建议把精力放在面试表达与量化成果上。')
  } else {
    lines.push('', '待补齐能力：')
    gaps.forEach((item, index) => lines.push(`${index + 1}. ${item.text}（${item.suggestion}）`))
    lines.push('', '四周提升计划：')
    lines.push(`第 1 周：围绕「${gaps[0]?.text?.slice(0, 24) || '核心缺口'}」系统学习基础，并整理 1 个可展示的小练习。`)
    if (gaps[1]) lines.push(`第 2 周：针对「${gaps[1].text.slice(0, 24)}」做实践项目或课程作业，记录过程与结果。`)
    if (gaps[2]) lines.push(`第 3 周：补齐「${gaps[2].text.slice(0, 24)}」，把本周成果写成简历要点，并请人检查。`)
    lines.push('第 4 周：把新补的能力写进简历，完成一次岗位匹配复测和针对性模拟面试。')
  }
  return {
    messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: lines.join('\n') },
      { role: 'assistant', kind: 'job-match', agentId: 'job', payload: analysis },
    ],
    contextPatch: jdText ? { jdText: jdText.slice(0, 8000), role: analysis.role } : { role: analysis.role },
  }
}

// 求职打招呼语：根据简历与目标岗位生成简短版和正式版开场白。
export async function jobGreeting(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const info = await resumeInfoOf(ctx)
  const summary = ctx.summary || {}
  if (!info && !summary.rawText) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'job', text: '还没有简历信息，无法生成针对性的打招呼语。请先上传简历，或告诉我你的姓名、求职意向和核心经历。' },
      { role: 'assistant', kind: 'handoff', agentId: 'resume', payload: { target: 'resume-modal', agentId: 'resume', skillId: 'resume.generate', label: '生成完整简历', description: '生成简历后再生成打招呼语', args: { initialPhase: 'chat' }, status: 'pending' } },
    ] }
  }
  const role = roleFrom(ctx, memory) || info?.intent || summary.targetRole || '目标岗位'
  const name = info?.name || summary.name || '候选人'
  const skills = String(info?.skills || (summary.skills || []).join('、'))
    .split(/[、,，;；\n/|]+/).map((item) => item.trim()).filter(Boolean).slice(0, 3)
  const highlight = String(info?.projectsRaw || info?.workRaw || '').split(/\n+/).map((line) => line.trim()).filter(Boolean)[1]
    || String(info?.projectsRaw || '').split(/\n+/).map((line) => line.trim()).filter(Boolean)[0] || ''
  const short = `您好，我是${name}，应聘${role}。${skills.length ? `熟悉${skills.join('、')}，` : ''}${highlight ? `${highlight.slice(0, 42)}。` : ''}期待与您进一步沟通，谢谢！`
  const formal = `尊敬的招聘负责人，您好！\n我是${name}，现应聘贵司${role}岗位。${skills.length ? `我具备${skills.join('、')}等专业能力；` : ''}${highlight ? `过往经历中，${highlight.slice(0, 60)}。` : ''}随信附上我的简历，期待有机会与您进一步交流，感谢您的时间！`
  const lines = ['求职打招呼语', '', '【简短版】', short, '', '【正式版】', formal]
  return { messages: [{ role: 'assistant', kind: 'text', agentId: 'job', text: lines.join('\n') }] }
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
