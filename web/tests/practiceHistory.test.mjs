import test from 'node:test'
import assert from 'node:assert/strict'
import { deletePracticeHistory, PRACTICE_HISTORY_KEY, PRACTICE_HISTORY_LIMIT, readPracticeHistory, upsertPracticeHistory } from '../src/lib/practiceHistory.js'

function memoryStorage({ limit = Infinity } = {}) {
  const values = new Map()
  return {
    get limit() { return limit },
    set limit(value) { limit = value },
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) {
      if (value.length > limit) throw new DOMException('mock quota', 'QuotaExceededError')
      values.set(key, value)
    },
  }
}

function entry(id, createdAt, more = {}) {
  return {
    id, createdAt, eligible: true,
    settings: { role: '界面开发', companyMode: 'general' },
    rounds: [{ q: '你在这个项目里负责什么？', a: '我负责报名页。', requirementId: 'frontend' }],
    report: { overview: { rounds: 1, finalTier: 2 }, suggestions: ['补充实际做法。'] },
    ...more,
  }
}

test('history is empty on missing/corrupt/blocked storage and protects newer schemas', () => {
  const store = memoryStorage()
  assert.deepEqual(readPracticeHistory(store), [])
  store.setItem(PRACTICE_HISTORY_KEY, '{broken')
  assert.deepEqual(readPracticeHistory(store), [])
  assert.equal(upsertPracticeHistory(entry('real', 200), store).ok, true)
  const future = JSON.stringify({ version: 99, entries: [] })
  store.setItem(PRACTICE_HISTORY_KEY, future)
  assert.deepEqual(readPracticeHistory(store), [])
  assert.equal(upsertPracticeHistory(entry('real', 200), store).reason, 'unsupported-version')
  assert.equal(store.getItem(PRACTICE_HISTORY_KEY), future)

  const blocked = { getItem() { throw new DOMException('blocked', 'SecurityError') } }
  assert.deepEqual(readPracticeHistory(blocked), [])
  assert.equal(upsertPracticeHistory(entry('real', 200), blocked).reason, 'unavailable')
  assert.equal(deletePracticeHistory('real', blocked).reason, 'unavailable')
})

test('only explicitly completed, non-demo interviews with actual answers archive', () => {
  const store = memoryStorage()
  const cases = [
    { eligible: undefined }, { eligible: false }, { settings: { demo: true } }, { report: { insufficient: true } },
    { rounds: [] }, { rounds: [{ q: 'A question?', a: '   ' }] }, { rounds: [{ a: 'No question' }] },
  ]
  for (const invalid of cases) assert.equal(upsertPracticeHistory(entry('not-a-real-interview', 200, invalid), store).reason, 'ineligible')
  assert.deepEqual(readPracticeHistory(store), [])
  assert.equal(upsertPracticeHistory(entry('real', 200), store).ok, true)
})

test('stable upsert and idempotent deletion keep history separate from active session', () => {
  const store = memoryStorage()
  store.setItem('offer-catcher:active-session', 'checkpoint')
  upsertPracticeHistory(entry('same', 100, { completedAt: 110 }), store)
  upsertPracticeHistory(entry('newer', 200), store)
  const result = upsertPracticeHistory(entry('same', 500, {
    completedAt: 510,
    redos: { 1: { answer: '我负责报名页。我用日志确认结果。' } },
  }), store)
  assert.deepEqual(result.entries.map((item) => item.id), ['newer', 'same'])
  assert.equal(result.entries[1].createdAt, 100)
  assert.equal(result.entries[1].completedAt, 110)
  assert.equal(result.entries[1].redos[1].comparison.added.id, 'action')
  assert.deepEqual(readPracticeHistory(store), JSON.parse(JSON.stringify(result.entries)))
  assert.deepEqual(deletePracticeHistory('same', store).entries.map((item) => item.id), ['newer'])
  assert.equal(deletePracticeHistory('same', store).ok, true)
  assert.equal(store.getItem('offer-catcher:active-session'), 'checkpoint')
})

test('history snapshots only requested fields and ground JD answer excerpts to linked rounds', () => {
  const store = memoryStorage()
  const e = entry('entry', '2026-02-03T04:05:06Z', {
    settings: { role: '开发', apiKey: 'not archived', demo: false },
    summary: { email: 'not archived' },
    requirementCoverage: [
      { id: 'frontend', text: '相关项目经验', roundNumbers: [1, 2], status: 'answered', answerExcerpt: '我负责报名页' },
      { id: 'backend', text: '服务端经验', roundNumbers: [1], status: 'answered', answerExcerpt: '我负责报名页' },
    ],
  })
  const saved = upsertPracticeHistory(e, store).entries[0]
  assert.deepEqual(saved.rounds[0].practice, { type: 'project', rubricVersion: 1 })
  assert.equal(saved.rounds[0].a, e.rounds[0].a)
  assert.deepEqual(saved.requirementCoverage.map(({ status, answerExcerpt, roundNumbers }) => [status, answerExcerpt, roundNumbers]), [
    ['answered', '我负责报名页', [1]], ['unanswered', '', []],
  ])
  assert.ok(!store.getItem(PRACTICE_HISTORY_KEY).includes('not archived'))
})

test('the archived report preserves canonical scores and readiness without ungrounded evidence', () => {
  const store = memoryStorage()
  const scores = { technical: 90, expression: 78, resilience: 84, quantification: 59, structure: 77 }
  const readiness = { status: 'repeat', currentTier: 2, reason: '说明怎样验证结果。', round: 1, quote: '我负责报名页' }
  const e = entry('entry', 200)
  e.rounds.push({ q: '你如何测试？', a: 'AI 代答。', assisted: true })
  e.report = { ...e.report, scores, readiness, overview: { ...e.report.overview, roundScores: [80, 60], avgQuality: 80, semanticRounds: 1 } }
  upsertPracticeHistory(e, store)
  const [saved] = readPracticeHistory(store)
  assert.deepEqual(saved.report.scores, scores)
  assert.deepEqual(saved.report.readiness, readiness)
  assert.equal(saved.report.overview.avgQuality, 80)
  assert.equal(saved.report.overview.semanticRounds, 1)
  assert.equal(saved.report.overview.assistedRounds, 1)
  assert.equal(saved.rounds[1].assisted, true)
  e.report.readiness = { ...readiness, quote: '不是回答原话' }
  e.report.scores.technical = 120
  upsertPracticeHistory(e, store)
  const [updated] = readPracticeHistory(store)
  assert.equal(updated.report.scores, undefined)
  assert.equal(updated.report.readiness.quote, undefined)
})

test('a redo with a different question or rubric version cannot attach to the stored round', () => {
  const store = memoryStorage()
  const redo = { answer: '我负责报名页。', comparison: { question: '你在这个项目里负责什么？', rubricVersion: 1, type: 'project' } }
  for (const comparison of [{ ...redo.comparison, question: '不同的问题' }, { ...redo.comparison, rubricVersion: 99 }]) {
    const saved = upsertPracticeHistory(entry('entry', 200, { redos: { 1: { ...redo, comparison } } }), store)
    assert.deepEqual(saved.entries[0].redos, {})
  }
  const saved = upsertPracticeHistory(entry('entry', 200, { redos: { 1: redo } }), store)
  assert.equal(saved.entries[0].redos[1].comparison.comparable, true)
})

test('newest entries are bounded; quota pressure evicts oldest other entries but an impossible write preserves last good data', () => {
  const store = memoryStorage()
  for (let i = 0; i <= PRACTICE_HISTORY_LIMIT; i++) {
    assert.equal(upsertPracticeHistory(entry(`entry-${i}`, i + 1), store).ok, true)
  }
  const all = readPracticeHistory(store)
  assert.equal(all.length, PRACTICE_HISTORY_LIMIT)
  assert.equal(all.at(-1).id, 'entry-1')
  const previousLength = store.getItem(PRACTICE_HISTORY_KEY).length
  store.limit = previousLength / 2
  const evicted = upsertPracticeHistory(entry('newest', 100), store)
  assert.equal(evicted.ok, true)
  assert.ok(evicted.entries.length < PRACTICE_HISTORY_LIMIT)
  assert.equal(evicted.entries[0].id, 'newest')
  const lastGood = store.getItem(PRACTICE_HISTORY_KEY)
  store.limit = 10
  const impossible = upsertPracticeHistory(entry('too-large', 200), store)
  assert.equal(impossible.ok, false)
  assert.equal(impossible.reason, 'quota')
  assert.equal(store.getItem(PRACTICE_HISTORY_KEY), lastGood)
  assert.deepEqual(impossible.entries.map((item) => item.id), readPracticeHistory(store).map((item) => item.id))
})
