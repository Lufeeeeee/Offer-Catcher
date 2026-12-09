import test from 'node:test'
import assert from 'node:assert/strict'
import { assessPracticeAnswer, comparePracticeAnswers, practiceQuestionType, PRACTICE_RUBRIC_VERSION } from '../src/lib/practiceRubric.js'

const cases = [
  ['project', '这个项目是做什么的、你负责哪一部分？', '当时报名页首屏要 3.2s，用户因而离开。我负责报名页。我用  Webpack 分包。优化后首屏 1.1s。', ['context', 'ownership', 'action', 'result']],
  ['concept', '什么是幂等？', '幂等是指同一个操作执行多次，效果不变。通过记录请求 ID 来避免重复扣款。前提是请求 ID 保持一致。', ['definition', 'mechanism', 'boundary']],
  ['scenario', '如果上线后出现大面积故障，你会怎么处理？', '我会先查日志。优先止损而不是继续发布，以免扩大故障。检查错误率。如果错误率不降就回滚。', ['action', 'reason', 'validation', 'fallback']],
  ['general', '你更愿意加入什么样的团队？', '我倾向于有定期复盘的团队。这样可以在交付之前发现协作问题。', ['point', 'support']],
]

for (const [type, question, answer, expected] of cases) {
  test(`v1 identifies ${type} practice coverage and only quotes exact answer text`, () => {
    assert.equal(PRACTICE_RUBRIC_VERSION, 1)
    assert.equal(practiceQuestionType(question), type)
    const result = assessPracticeAnswer({ question, answer, round: 2 })
    assert.equal(result.type, type)
    assert.equal(result.round, 2)
    assert.equal(result.proficiency, 'unassessed')
    assert.deepEqual(result.items.map((item) => item.id), expected)
    for (const item of result.items) {
      assert.equal(item.status, 'quoted', item.id)
      assert.equal(item.correctness, 'unverified')
      assert.ok(item.quote && answer.includes(item.quote), item.id)
    }
  })
}

test('no answered evidence on blank, uncertain, or keyword-only inputs', () => {
  const question = '什么是幂等？'
  const blank = assessPracticeAnswer({ question, answer: ' \r\n。' })
  assert.equal(blank.status, 'unassessed')
  assert.ok(blank.items.every((item) => item.status === 'unknown' && item.quote === null))
  const unsure = assessPracticeAnswer({ question, answer: '不太确定，可能幂等是一种缓存。' })
  assert.ok(unsure.items.every((item) => item.status === 'unknown' && item.quote === null))
  const keywords = assessPracticeAnswer({ question, answer: 'Redis 幂等 限流 分布式 98% 并发 p99 连接'.repeat(5) })
  assert.equal(keywords.proficiency, 'unassessed')
  assert.ok(keywords.items.every((item) => item.status === 'not-observed' && item.quote === null))
})

test('concise and incorrect claims may both provide wording, neither establishes correctness', () => {
  const question = 'What is idempotence?'
  const correct = assessPracticeAnswer({ question, answer: 'Idempotence is a property where repeating an operation leaves its effect unchanged.' })
  const incorrect = assessPracticeAnswer({ question, answer: 'Idempotence is a database.' })
  assert.equal(correct.items[0].correctness, 'unverified')
  assert.equal(incorrect.items[0].correctness, 'unverified')
  assert.equal(incorrect.proficiency, 'unassessed')
})

test('an answer-only comparison is deterministic and anchored to the exact prompt and one rubric', () => {
  const question = '这个项目里你做了什么？ '
  const originalAnswer = '我负责报名页。 我用  Webpack 分包。 '
  const redoAnswer = '我负责报名页。优化后首屏降到 1.1s。'
  const input = { question, originalAnswer, redoAnswer, round: 3 }
  const first = comparePracticeAnswers(input)
  assert.deepEqual(comparePracticeAnswers(input), first)
  assert.equal(first.comparable, true)
  assert.equal(first.question, question)
  assert.equal(first.round, 3)
  assert.equal(first.original.question, first.redo.question)
  assert.equal(first.original.rubricVersion, first.redo.rubricVersion)
  assert.equal(first.added.id, 'result')
  assert.equal(first.added.quote, '优化后首屏降到 1.1s')
  assert.equal(first.missing.id, 'action')
  assert.equal(first.missing.quote, '我用  Webpack 分包')
  assert.equal(first.redo.proficiency, 'unassessed')
})

test('an old Q/A without metadata uses v1; unsupported versions and missing original do not create deltas', () => {
  const input = { question: '这个项目里你做了什么？', originalAnswer: '我做了报名页。', redoAnswer: '我用日志验证结果。' }
  assert.equal(comparePracticeAnswers(input).rubricVersion, 1)
  for (const changed of [{ rubricVersion: 99 }, { originalAnswer: '' }, { question: '', type: 'project' }]) {
    const comparison = comparePracticeAnswers({ ...input, ...changed })
    assert.equal(comparison.comparable, false)
    assert.equal(comparison.added, null)
    assert.equal(comparison.missing, null)
  }
  const sameCoverage = comparePracticeAnswers({ ...input, redoAnswer: '我写了报名页。' })
  assert.equal(sameCoverage.comparable, true)
  assert.equal(sameCoverage.added, null)
  assert.equal(sameCoverage.missing, null)
})
