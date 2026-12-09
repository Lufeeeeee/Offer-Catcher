import { assessPracticeAnswer } from './practiceRubric.js'

const HYPOTHETICAL = /(?:假设|如果|假如|计划|打算|设想|我会|我想|我将|可能|估计|有望|(?:目标|预计)(?:是|为|达到)|将来|未来|\b(?:would|might|assume|plan to|will)\b)/i

export function buildResumeSuggestions(rounds, redos, resumeText = '') {
  const suggestions = []
  const seen = new Set()
  for (const [index, round] of rounds.entries()) {
    const number = index + 1
    const redoAnswer = redos?.[number]?.answer
    for (const [source, answer] of [['redo', redoAnswer], ['original', round.a]]) {
      if (!answer) continue
      const practice = assessPracticeAnswer({ question: round.q, answer, round: number, ...round.practice })
      if (practice.type !== 'project') continue
      for (const item of practice.items.filter((candidate) => ['ownership', 'action', 'result'].includes(candidate.id))) {
        const quote = item.quote
        if (!quote || quote.length > 240 || HYPOTHETICAL.test(quote) || !answer.includes(quote) || resumeText.includes(quote) || seen.has(quote)) continue
        seen.add(quote)
        suggestions.push({ id: `${round.id || number}:${source}:${item.id}`, round: number, label: item.label, quote, source })
        break
      }
      if (suggestions.length >= 3) return suggestions
    }
  }
  return suggestions
}
