import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerQuality, CLOSING_QUESTION, scoreSession } from '../src/lib/engine.js'
import { practiceFeedback, readinessTitle } from '../src/lib/practiceFeedback.js'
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

function feedbackFor(rounds, tier = 2, options = {}) {
  const assessed = rounds.map((round) => ({ ...round, quality: answerQuality(round.a, '前端开发工程师', round.q) }))
  return practiceFeedback(scoreSession(assessed, {}, tier, null, options.assessments), assessed, options)
}

const projects = (tier) => ['报名', '搜索', '通知'].map((name) => ({
  q: `你在${name}项目中负责什么，如何验证？`,
  a: `我负责${name}页面。我实现了新表单。上线后重复提交不再发生，我用日志核对结果。`,
  tier,
}))

test('三道不同的同档题给出关键依据才建议下一档，评分不需要虚构数字', () => {
  for (const [tier, name] of [[1, '中等'], [2, '高端'], [3, '地狱']]) {
    const rounds = projects(tier)
    const report = feedbackFor(rounds, tier)
    assert.equal(report.readiness.status, 'ready')
    assert.equal(report.readiness.nextTier, tier + 1)
    assert.match(readinessTitle(report.readiness), new RegExp(name))
    assert.ok(rounds[report.readiness.round - 1].a.includes(report.readiness.quote))
    assert.equal(feedbackFor(rounds, tier, { demo: true }).readiness, undefined)
  }
  assert.equal(feedbackFor(projects(4), 4).readiness.status, 'highest')
})

test('缺关键证据、回避或重复答案时，指出具体短板和原轮次', () => {
  const rounds = projects(2)
  for (const [answer, expected] of [['我负责通知页面。我实现了新表单。', /结果或验证/], ['不知道。', /实质回答/], [rounds[1].a, /相同的回答/]]) {
    const report = feedbackFor([...rounds.slice(0, 2), { ...rounds[2], a: answer }])
    assert.equal(report.readiness.status, 'repeat')
    assert.equal(report.readiness.nextTier, undefined)
    assert.match(report.readiness.reason, expected)
    const source = report.readiness.round === 3 ? answer : rounds[report.readiness.round - 1].a
    if (report.readiness.quote) assert.ok(source.includes(report.readiness.quote))
  }
})

test('收尾、代答、重复题、空回答和其他档位都不能凑够当前档证据', () => {
  const rounds = projects(2)
  for (const other of [
    { ...rounds[2], tier: 1 }, { ...rounds[2], assisted: true }, { ...rounds[2], q: CLOSING_QUESTION },
    { ...rounds[2], q: ` ${rounds[1].q} ` }, { ...rounds[2], a: '   ' },
    { ...rounds[2], practice: { rubricVersion: 99 } },
  ]) {
    const report = feedbackFor([...rounds.slice(0, 2), other])
    assert.equal(report.readiness.status, 'insufficient')
    assert.match(report.readiness.reason, /2 道/)
  }
  const assisted = feedbackFor(rounds.map((round) => ({ ...round, assisted: true })))
  assert.equal(assisted.scores, undefined)
  assert.equal(assisted.readiness.status, 'insufficient')
})

test('概念题需要正确性评估；不给关键词五维分，也不靠单个高分升档', () => {
  const rounds = [
    ['穿透', '缓存和数据库都没有该数据', '短期空值缓存'],
    ['击穿', '热点键失效后并发回源', '互斥重建'],
    ['雪崩', '大量缓存同时失效', '错开过期时间'],
  ].map(([name, definition, method]) => ({
    q: `什么是缓存${name}？`, a: `缓存${name}指的是${definition}。可以通过${method}来减少回源压力。`, tier: 2,
  }))
  assert.equal(feedbackFor(rounds).readiness.status, 'insufficient')
  const assessments = rounds.map(({ a }, i) => ({ round: i + 1, score: 84, correctness: 85, quote: a.slice(0, 12) }))
  const verified = feedbackFor(rounds, 2, { assessments })
  assert.equal(verified.readiness.status, 'ready')
  assert.equal(verified.scores, undefined)
  const low = feedbackFor(rounds, 2, { assessments: assessments.map((item) => item.round === 2 ? { ...item, correctness: 40 } : item) })
  assert.equal(low.readiness.status, 'repeat')
  assert.equal(low.readiness.round, 2)
  assert.match(low.readiness.reason, /正确性/)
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
