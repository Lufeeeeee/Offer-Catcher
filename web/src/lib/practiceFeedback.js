import { answerQuality, CLOSING_QUESTION, difficultyById, scoreSession, tierLabel } from './engine.js'
import { assessPracticeAnswer } from './practiceRubric.js'

const coreItems = {
  project: ['ownership', 'action', 'result'],
  scenario: ['action', 'reason', 'validation'],
  general: ['point', 'support'],
  concept: ['definition', 'mechanism'],
}

function assessReadiness(rounds, assessed, currentTier, assessments) {
  const outcome = (status, reason, evidence = {}) => ({ status, currentTier, reason, ...evidence })
  if (![1, 2, 3, 4].includes(currentTier)) return outcome('insufficient', '没有记录本场的实际难度，请完成一场新的练习。')
  if (currentTier === 4) return outcome('highest', '已经在最高难度。继续用本场追问检验推理和表达是否稳定。')

  const seen = new Set()
  const recent = assessed.filter(({ round, status, question }) => {
    const { tier, assisted } = rounds[round - 1]
    return tier === currentTier && !assisted && status === 'coverage-only' && question !== CLOSING_QUESTION
  }).reverse().filter(({ question }) => {
    const key = question.trim().replace(/\s+/g, ' ')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 3)
  if (recent.length < 3) return outcome('insufficient', `当前档位有 ${recent.length} 道符合条件的题。至少亲自回答 3 道不同的题后再评估，收尾题和 AI 代答不计入。`)

  const remoteByRound = new Map((assessments || []).map((item) => [item.round, item]))
  const answered = new Set()
  for (const { round, type, items } of recent) {
    const { a, quality } = rounds[round - 1]
    if (quality?.evasive || quality?.stuffing) {
      return outcome('repeat', quality.evasive ? '这一轮没有给出实质回答。先说出你的结论，再补一条能支持它的理由。'
        : '这一轮主要在列术语。先用一句完整的话说明你做了什么，或者为什么这样做。', { round, quote: a.trim().slice(0, 180) })
    }
    const answerKey = a.trim().replace(/\s+/g, ' ')
    if (answered.has(answerKey)) return outcome('repeat', '多道题使用了相同的回答。先对准这道题的要求，补上对应的细节。', { round, quote: a.trim().slice(0, 180) })
    answered.add(answerKey)
    const remote = remoteByRound.get(round)
    if (remote && (remote.correctness < 70 || remote.score < 65)) {
      const reason = remote.correctness < 70 ? '模型评估提示这一轮的正确性仍需核对。先核实关键结论，再重答这道题。'
        : '模型评估认为这一轮回答还有明显不足。先核对结论是否直接回应原题，再补上依据。'
      return outcome('repeat', reason, { round, quote: a.includes(remote.quote) ? remote.quote : undefined })
    }
    const missing = items.find(({ id, status }) => coreItems[type].includes(id) && status !== 'quoted')
    if (missing) return outcome('repeat', `${missing.label}还不明确。${missing.prompt}`, { round, quote: items.find(({ quote }) => quote)?.quote?.slice(0, 180) })
  }
  const unverified = recent.find(({ round, type }) => type === 'concept' && !remoteByRound.has(round))
  if (unverified) return outcome('insufficient', '最近的概念题只能核对是否说到了要点，尚未评估正确性，暂不据此建议升档。', { round: unverified.round })
  const { round, items } = recent[0]
  return outcome('ready', '最近三道同档题都给出了关键要点。可以试试下一档，再看在更深入的追问下是否稳定。', {
    nextTier: currentTier + 1, round, quote: items.find(({ quote }) => quote)?.quote?.slice(0, 180),
  })
}

export function readinessTitle({ status, nextTier }) {
  if (status === 'ready') return `可以挑战${tierLabel(nextTier)}模式`
  if (status === 'repeat') return '建议同档重练'
  if (status === 'highest') return '已是最高档'
  return '证据不足，暂不判断'
}

export function practiceFeedback(legacyReport, rounds, { assessments, demo = false } = {}) {
  if (legacyReport.insufficient) return legacyReport
  const assessed = rounds.map(({ q, a, practice }, index) => assessPracticeAnswer({ ...practice, question: q, answer: a, round: index + 1 }))
  const examples = assessed.flatMap(({ round, items }) => {
    const observed = items.find(({ status }) => status === 'quoted')
    return observed ? [{ round, text: `原回答里能找到「${observed.label}」的表述，可以从这一点继续展开。` }] : []
  })
  const needs = assessed.flatMap(({ round, items }) => {
    const missing = items.find(({ status }) => status !== 'quoted')
    return missing ? [{ round, text: `${missing.label}还不明确。${missing.prompt}` }] : []
  })
  const starRound = legacyReport.star?.round
  // 纯概念练习仍不给关键词式评分（易误导）；混合/项目/情境练习保留五维评分与概览供复盘雷达图
  const pureConcept = assessed.length > 0 && assessed.every((item) => item.type === 'concept')
  const assistedRounds = rounds.filter(({ assisted }) => assisted).length
  const finalTier = legacyReport.overview?.finalTier
  return {
    insufficient: false,
    scores: pureConcept || (!demo && assistedRounds === rounds.length) ? undefined : legacyReport.scores,
    readiness: demo ? undefined : assessReadiness(rounds, assessed, finalTier, assessments),
    overview: {
      rounds: rounds.length,
      finalTier,
      assistedRounds,
      topics: legacyReport.overview?.topics,
      avgQuality: legacyReport.overview?.avgQuality,
      roundScores: legacyReport.overview?.roundScores,
      semanticRounds: legacyReport.overview?.semanticRounds,
    },
    evidence: legacyReport.evidence,
    star: assessed[starRound - 1]?.type === 'project' ? legacyReport.star : null,
    highlights: examples.slice(0, 4),
    improvements: needs.slice(0, 4),
    suggestions: ['重答时先补一个要点。对照两版原话，不必凑字数或补没有依据的数据。'],
  }
}

export function reportForHistoryEntry({ rounds, settings, report }) {
  if (report.readiness || report.scores) return report
  const finalTier = report.overview?.finalTier ?? rounds.at(-1)?.tier ?? difficultyById(settings.difficulty).tier
  const scored = rounds.map((round) => ({ ...round, tier: round.tier ?? finalTier, quality: answerQuality(round.a, settings.role, round.q) }))
  const local = practiceFeedback(scoreSession(scored, settings, finalTier), scored, { demo: true })
  return {
    ...report,
    scores: local.scores,
    overview: { ...local.overview, ...report.overview, finalTier },
    readiness: { status: 'insufficient', currentTier: finalTier, reason: '这条旧记录未保存升档判断的依据。请完成一次新的同档练习。' },
  }
}
