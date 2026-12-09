import assert from 'node:assert/strict'
import test from 'node:test'
import { buildJdCoverage, buildJdQuestion, extractJdRequirements, isExactResumeExcerpt, MAX_JD_REQUIREMENTS, suggestResumeExcerpt } from '../src/lib/jobRequirements.js'

test('extracts verbatim, distinct JD requirements with stable IDs', () => {
  const source = '岗位名称：系统工程师\r\n任职要求：\r\n1. 熟悉 React；了解单元测试。\r\n2、具备接口测试经验\r\n3. 熟悉 React\r\n福利待遇：\r\n1. 年度预算\r\n'
  const rows = extractJdRequirements(source)
  assert.deepEqual(rows.map((row) => row.text), ['熟悉 React', '了解单元测试', '具备接口测试经验'])
  assert.ok(rows.every((row) => row.text === row.source && source.includes(row.source) && !row.excerpt))
  const reordered = extractJdRequirements('Requirements:\n- 具备接口测试经验\n- 熟悉 React\n- 了解单元测试\n- Experience with Node.js')
  for (const row of rows) assert.equal(reordered.find((other) => other.text === row.text)?.id, row.id)
  assert.equal(reordered[3].source, 'Experience with Node.js')
  assert.deepEqual(extractJdRequirements('福利待遇：\n有团建经验'), [])
  assert.equal(extractJdRequirements(`任职资格：\n${Array.from({ length: 9 }, (_, i) => `- 技能 ${i}`).join('\n')}`).length, MAX_JD_REQUIREMENTS)
})

test('matching offers only exact excerpts; keeps negation and observes technology boundaries', () => {
  const text = '工作经历\n使用 JavaScript 编写可视化界面。\n没有使用过 Java，但维护过 C++ 工具。\n负责单元测试与接口测试。'
  assert.equal(suggestResumeExcerpt('熟悉 Java', text), '没有使用过 Java，但维护过 C++ 工具。')
  assert.equal(suggestResumeExcerpt('了解 C++', text), '没有使用过 Java，但维护过 C++ 工具。')
  assert.equal(suggestResumeExcerpt('具备单元测试和接口测试经验', text), '负责单元测试与接口测试。')
  assert.equal(suggestResumeExcerpt('了解 Rust', text), '')
  assert.equal(isExactResumeExcerpt('熟练使用 Java', text), false)
  assert.equal(isExactResumeExcerpt('  没有使用过 Java，  ', text), true)
})

test('JD coverage distinguishes asked, answered and unasked, with separate originals', () => {
  const [react, rust, testing] = extractJdRequirements('任职要求：熟悉 React；了解 Rust；会做测试')
  const edited = { ...react, text: '可以说明 React 实战', excerpt: '使用 React 做了原型。' }
  const question = buildJdQuestion(edited)
  assert.equal(question.requirementId, react.id)
  assert.ok(question.text.includes(edited.text))
  assert.ok(question.text.includes(edited.excerpt))
  assert.ok(buildJdQuestion(rust).text.includes('如果没有直接经验'))
  assert.equal(buildJdQuestion({ ...react, text: ' ' }), null)
  const coverage = buildJdCoverage([edited, rust, testing], [
    { q: question.text, a: '不绑定需求的普通回答。' },
    { requirementId: react.id, excerpt: question.excerpt, a: '我用 React 实现了标签页。' },
  ], new Set([react.id, rust.id]))
  assert.deepEqual(coverage[0], {
    id: react.id, text: edited.text, source: react.source, covered: true, status: 'answered',
    roundNumbers: [2], excerpt: edited.excerpt, answerExcerpt: '我用 React 实现了标签页。',
  })
  assert.equal(coverage[1].status, 'unanswered')
  assert.equal(coverage[1].answerExcerpt, '')
  assert.equal(coverage[2].status, 'unasked')
  assert.equal(coverage[2].covered, false)
})
