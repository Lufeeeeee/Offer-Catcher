import { chatRemote, chatRemoteStream, coachSystemPrompt, isRemoteReady } from '../ai.js'
import { buildMemoryPrompt, readAgentMemory } from '../agentMemory.js'
import { tierLabel } from '../engine.js'
import { reportForHistoryEntry } from '../practiceFeedback.js'
import { readPracticeHistory } from '../practiceHistory.js'
import { assessPracticeAnswer } from '../practiceRubric.js'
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
    rounds: (entry.rounds || []).map((round) => ({ q: round.q, a: round.a, tier: round.tier, quality: round.quality, practice: round.practice, assisted: round.assisted === true })),
    redos: entry.redos || {},
  } })
  messages.push({ role: 'assistant', kind: 'handoff', agentId: 'coach', payload: {
    target: 'history-report', agentId: 'coach', skillId: 'coach.report', label: '查看完整报告',
    description: '打开该次练习的完整复盘报告', args: { entryId: entry.id }, status: 'pending',
  } })
  return { messages }
}

// STAR 回答优化：按情境、任务、行动、结果重排回答，只标注缺失要点，不编造事实。
export async function coachStar(ctx) {
  const answer = String(ctx.message || '').trim()
  if (!answer) return { messages: [{ role: 'assistant', kind: 'text', agentId: 'coach', text: '请把你的回答发给我，我会按 STAR 结构帮你重新组织，并标出还缺少的要点。' }] }
  const question = ctx.currentQuestion || ctx.rounds?.at(-1)?.q || ''
  const rubric = assessPracticeAnswer({ question: question || answer, answer })
  const items = rubric.items || []
  const find = (id) => items.find((item) => item.id === id)
  const context = find('context')
  const ownership = find('ownership')
  const action = find('action')
  const result = find('result')
  const pick = (item, fallback) => item?.status === 'quoted' ? `原话中已体现：${item.quote || '（见原回答）'}` : fallback
  const lines = [
    'STAR 结构优化',
    '',
    `S 情境：${pick(context, '原回答没有交代背景与目标，建议补充「当时在什么项目/场景下、要解决什么问题」。')}`,
    `T 任务：${pick(ownership, '原回答没有明确你负责的部分，建议补充「我负责……」并区分团队成果。')}`,
    `A 行动：${pick(action, '原回答缺少具体动作，建议用「我做了……、用了什么方法、为什么这样选」展开。')}`,
    `R 结果：${pick(result, '原回答没有给出结果或验证方式，建议补充真实数据或可核实的反馈；没有数字就如实说明。')}`,
    '',
    '优化建议：',
    '- 先说结论，再按 S→T→A→R 展开，控制在 1—2 分钟。',
    '- 多说你本人采取的行动和关键取舍，少用「我们」代替个人贡献。',
    '- 没有可核实的数据不要编造，用具体结果或验证方式说明。',
  ]
  return { messages: [{ role: 'assistant', kind: 'text', agentId: 'coach', text: lines.join('\n') }] }
}

// 薄弱项专项训练：汇总长期记忆与最近练习的薄弱项，给出训练动作与练习题。
export async function coachWeakness(ctx) {
  const memory = ctx.memory || readAgentMemory()
  const entries = readPracticeHistory()
  const latest = entries[0]
  const report = latest ? reportForHistoryEntry(latest) : null
  const fromMemory = (memory.weaknesses || []).map((item) => item.detail || item.label).filter(Boolean)
  const fromReport = [...(report?.improvements || []).map((item) => item?.text).filter(Boolean), ...(report?.suggestions || [])]
  const seen = new Set()
  const weaknesses = [...fromReport, ...fromMemory].filter((item) => {
    const key = item.trim()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 5)
  if (!weaknesses.length) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'coach', text: '还没有可用的薄弱项记录。先完成一场模拟面试，或让我复盘最近练习，我会根据真实回答定位需要加强的地方。' },
      startInterviewHandoff(),
    ] }
  }
  const lines = ['薄弱项专项训练', '']
  weaknesses.forEach((item, index) => {
    lines.push(`${index + 1}. ${item}`)
    if (/个人贡献|个人|职责/.test(item)) lines.push('   训练：用「我负责……、我做了……、结果是……」重写一段经历，标出团队与个人边界。')
    else if (/量化|数据|结果/.test(item)) lines.push('   训练：挑一条经历补充真实指标（性能、效率、转化等），没有数字就写清验证方式。')
    else if (/结构|条理|逻辑/.test(item)) lines.push('   训练：用 STAR 或「结论—理由—例子」重答同一道题，先写提纲再说。')
    else if (/取舍|权衡|深入|原理/.test(item)) lines.push('   训练：针对一个决策写出「方案 A/B、代价、为什么选它、如何验证」。')
    else lines.push('   训练：用一段 1 分钟回答重答对应问题，并对照复盘建议逐条检查。')
  })
  lines.push('', '练习顺序：先挑第 1 条重练 2 遍，再进入「模拟面试」用完整流程验证。')
  return { messages: [{ role: 'assistant', kind: 'text', agentId: 'coach', text: lines.join('\n') }] }
}

// 练习进步分析：对比最近两场练习的五维评分、轮数与重练情况。
export async function coachTrend(ctx) {
  const entries = readPracticeHistory()
  if (!entries.length) {
    return { messages: [
      { role: 'assistant', kind: 'text', agentId: 'coach', text: '还没有可分析的练习记录。完成至少一场模拟面试后，我会对比你的表现变化。' },
      startInterviewHandoff(),
    ] }
  }
  const labels = { technical: '专业能力', expression: '表达逻辑', resilience: '抗压韧性', quantification: '量化证据', structure: '结构条理' }
  const summarize = (entry) => {
    const report = reportForHistoryEntry(entry)
    const scores = report.scores || null
    const rounds = entry.rounds?.length || 0
    const redos = Object.keys(entry.redos || {}).length
    return { entry, report, scores, rounds, redos }
  }
  const latest = summarize(entries[0])
  const previous = entries[1] ? summarize(entries[1]) : null
  const formatDate = (value) => {
    const time = typeof value === 'string' ? Date.parse(value) : value
    if (!Number.isFinite(time)) return ''
    const date = new Date(time)
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }
  const labelOf = (entry) => [entry.settings?.companyMode === 'company' ? entry.settings?.company : '', entry.settings?.role].filter(Boolean).join(' · ') || '通用面试'
  const lines = ['练习进步分析', '']
  lines.push(`最近一场：${labelOf(latest.entry)}（${formatDate(latest.entry.completedAt || latest.entry.createdAt)}），${latest.rounds} 轮，重练 ${latest.redos} 题`)
  if (latest.scores) lines.push(`五维评分：${Object.entries(labels).map(([key, name]) => `${name} ${Math.round(latest.scores[key] ?? 0)}`).join('，')}`)
  else lines.push('五维评分：本场为纯概念/证据不足记录，未生成五维分。')
  if (previous) {
    lines.push('', `上一场：${labelOf(previous.entry)}（${formatDate(previous.entry.completedAt || previous.entry.createdAt)}），${previous.rounds} 轮，重练 ${previous.redos} 题`)
    if (latest.scores && previous.scores) {
      const deltas = Object.entries(labels).map(([key, name]) => ({ name, delta: Math.round((latest.scores[key] ?? 0) - (previous.scores[key] ?? 0)) }))
      lines.push('', '评分变化：')
      for (const item of deltas) lines.push(`· ${item.name}：${item.delta > 0 ? `+${item.delta}` : item.delta} ${item.delta > 0 ? '↑' : item.delta < 0 ? '↓' : '→'}`)
      const improved = deltas.filter((item) => item.delta > 0).sort((a, b) => b.delta - a.delta)
      const declined = deltas.filter((item) => item.delta < 0).sort((a, b) => a.delta - b.delta)
      if (improved.length) lines.push(`进步最明显：${improved.slice(0, 2).map((item) => `${item.name} +${item.delta}`).join('、')}`)
      if (declined.length) lines.push(`需要关注：${declined.slice(0, 2).map((item) => `${item.name} ${item.delta}`).join('、')}`)
      if (!improved.length && !declined.length) lines.push('两场评分持平，可以尝试提升难度档位或增加练习轮数。')
    } else {
      lines.push('', '其中一场缺少五维评分，无法逐项对比；可以先查看两场的复盘详情。')
    }
  } else {
    lines.push('', '目前只有一场练习记录，再完成一场即可对比进步趋势。')
  }
  if (latest.report?.readiness?.reason) lines.push('', `本场判断：${latest.report.readiness.reason}`)
  return { messages: [{ role: 'assistant', kind: 'text', agentId: 'coach', text: lines.join('\n') }] }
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
