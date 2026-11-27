import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeIntent, normalizeEducation, splitSkillTokens, groupSkills, buildSections, optimizeResume } from '../src/lib/resumeOptimize.js'

const INFO = {
  name: '林然',
  intent: '求职意向：软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}

test('normalizeIntent：去掉求职意向/应聘岗位前缀', () => {
  assert.equal(normalizeIntent('求职意向：软件开发'), '软件开发')
  assert.equal(normalizeIntent('应聘岗位: 前端开发'), '前端开发')
  assert.equal(normalizeIntent(' 软件开发 '), '软件开发')
})

test('normalizeEducation：保留学校/专业/学历/时间', () => {
  const lines = normalizeEducation(INFO.education)
  assert.equal(lines.length, 1)
  assert.ok(lines[0].includes('福州软件职业技术学院'))
  assert.ok(lines[0].includes('2023—2026'))
})

test('splitSkillTokens：去熟练度前缀、按分隔符切词', () => {
  assert.deepEqual(splitSkillTokens('熟练掌握React、精通 TypeScript'), ['React', 'TypeScript'])
})

test('groupSkills：前端/后端/工具/设计四类归类', () => {
  const { lines, tokens } = groupSkills('React、TypeScript、Node.js、Redis、Docker、Photoshop')
  assert.equal(tokens.length, 6)
  assert.ok(lines.some((l) => l.startsWith('前端开发：') && l.includes('React') && l.includes('TypeScript')), lines.join('|'))
  assert.ok(lines.some((l) => l.startsWith('后端开发：') && l.includes('Node.js') && l.includes('Redis')))
  assert.ok(lines.some((l) => l.startsWith('工具与运维：') && l.includes('Docker')))
  assert.ok(lines.some((l) => l.startsWith('设计与办公：') && l.includes('Photoshop')))
})

test('buildSections：每条经历 bullet≥2，保留用户数字与关键词', () => {
  const sec = buildSections(INFO)
  assert.equal(sec.intent, '软件开发')
  assert.equal(sec.projects.length, 2)
  for (const e of sec.projects) assert.ok(e.bullets.length >= 2, e.title)
  const projText = sec.projects.flatMap((e) => e.bullets).join('')
  assert.ok(projText.includes('1.1s'), projText)
  assert.ok(projText.includes('3.2s'), projText)
  assert.ok(projText.includes('Redis'), projText)
  assert.equal(sec.work.length, 1)
  assert.ok(sec.work[0].bullets.length >= 2)
  assert.ok(sec.work[0].bullets.join('').includes('单元测试'))
})

test('buildSections：自我评价 80–160 字，含意向与用户原话', () => {
  const sec = buildSections(INFO)
  const t = sec.selfEval[0]
  assert.ok(t.length >= 80 && t.length <= 160, String(t.length))
  assert.ok(t.includes('求职意向为软件开发'), t)
  assert.ok(t.includes('关注工程效率与用户体验'), t)
})

test('optimizeResume：润色不编造公司/学校，不残留样张 token', () => {
  const opt = optimizeResume(INFO)
  assert.ok(opt.education.includes('福州软件职业技术学院'))
  assert.ok(opt.workRaw.includes('某互联网公司'))
  assert.ok(opt.projectsRaw.includes('高并发订单系统'))
  assert.ok(!/XXXX|素颜堂|王冰冰/.test(opt.workRaw + opt.projectsRaw + opt.selfEval))
})
