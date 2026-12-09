import { assessPracticeAnswer } from './practiceRubric.js'

export function practiceFeedback(legacyReport, rounds) {
  if (legacyReport.insufficient) return legacyReport
  const assessed = rounds.map(({ q, a, practice }, index) => assessPracticeAnswer({ question: q, answer: a, round: index + 1, ...practice }))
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
  return {
    insufficient: false,
    scores: pureConcept ? undefined : legacyReport.scores,
    overview: {
      rounds: rounds.length,
      finalTier: legacyReport.overview?.finalTier,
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
