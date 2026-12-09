import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceFeedback } from '../src/lib/practiceFeedback.js'
import { buildResumeSuggestions } from '../src/lib/resumeSuggestions.js'

const question = '这个项目你负责什么，如何验证效果？'

test('concept practice stops old scores, metric prompts and STAR guesses at the report boundary', () => {
  const feedback = practiceFeedback({
    scores: { technical: 45, expression: 72, resilience: 69 },
    star: { round: 1, R: '请补充指标' },
    improvements: [{ text: '缺少量化结果', round: 1 }],
  }, [{ q: '什么是缓存穿透？', a: '缓存穿透指请求绕过缓存访问不存在的数据。' }])
  assert.equal(feedback.scores, undefined)
  assert.equal(feedback.star, null)
  assert.match(feedback.improvements[0].text, /原理|边界/)
  assert.doesNotMatch(feedback.improvements[0].text, /量化|指标/)
})

test('mixed practice preserves five-dimension scores and overview for the report radar', () => {
  const scores = { technical: 45, expression: 72, resilience: 69, quantification: 40, structure: 60 }
  const feedback = practiceFeedback({
    scores,
    overview: { rounds: 2, finalTier: 2, avgQuality: 66, topics: ['限流'], roundScores: [60, 72], semanticRounds: 2 },
    star: null,
    improvements: [],
  }, [
    { q: '什么是缓存穿透？', a: '缓存穿透指请求绕过缓存访问不存在的数据。' },
    { q: '这个项目你负责什么？', a: '我负责限流，首先用 Redis，然后压测验证，QPS 从 800 提升到 5000。' },
  ])
  assert.deepEqual(feedback.scores, scores)
  assert.equal(feedback.overview.avgQuality, 66)
  assert.equal(feedback.overview.semanticRounds, 2)
})

test('resume suggestions preserve the exact attempt, skip duplicates and exclude hypotheses', () => {
  const original = '我负责页面。'
  const newQuote = '优化后首屏时间从 3.2 秒降到 1.8 秒'
  const redo = `${original}${newQuote}。`
  const suggestions = buildResumeSuggestions([
    { id: 'one', q: question, a: original },
    { id: 'two', q: question, a: '如果有机会我会实现新的缓存方案。' },
  ], { 1: { answer: redo } }, original)
  assert.equal(suggestions.length, 1)
  assert.equal(suggestions[0].source, 'redo')
  assert.equal(suggestions[0].quote, newQuote)
})
