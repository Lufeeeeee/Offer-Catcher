import test from 'node:test'
import assert from 'node:assert/strict'
import { splitBlocks, buildResumeText, agentFileName, formatResumeIntake, isResumeIntakeMessage, parseResumeIntake, RESUME_INTAKE_TEMPLATE } from '../src/lib/resumeAgent.js'
import { optimizeResume, organizeResumeIntake } from '../src/lib/resumeOptimize.js'
import { parseResume } from '../src/lib/resumeParse.js'
import { catalogTemplates, markTemplateRecent, normalizeTemplatePreferences, toggleTemplateFavorite } from '../src/lib/templateCatalog.js'

const INFO = {
  name: '林然',
  intent: '软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}

test('填写模板接受中英文冒号、选填年龄和多段经历，空字段不生成假信息', () => {
  const { info } = parseResumeIntake('姓名: 测试稿\r\n年龄（选填）：23 岁\r\n目标岗位：前端\r\n项目经历：示例项目\r\n修正 2 处对齐问题\r\n\r\n另一个项目\r\n- 实现搜索\r\n工作或实习经历：')
  assert.equal(info.name, '测试稿')
  assert.equal(info.age, '23')
  assert.equal(info.intent, '前端')
  assert.equal(info.projectsRaw, '示例项目\n修正 2 处对齐问题\n\n另一个项目\n- 实现搜索')
  assert.equal(info.workRaw, '')
  assert.deepEqual(parseResumeIntake(formatResumeIntake(info)).info, info)
  assert.match(RESUME_INTAKE_TEMPLATE, /^姓名：\n年龄：/)
  assert.equal(isResumeIntakeMessage('怎么填写姓名和年龄？'), false)
  assert.equal(isResumeIntakeMessage(formatResumeIntake(info)), true)
  assert.match(parseResumeIntake(RESUME_INTAKE_TEMPLATE).error, /姓名和求职意向/)
  assert.match(parseResumeIntake('姓名：测试稿\n姓名：另一份稿').error, /出现了两次/)
  assert.match(parseResumeIntake('姓名：测试稿\n求职意向：前端\n年龄：未知').error, /可.*留空/)
  assert.equal(parseResumeIntake('姓名：测试稿\n求职意向：前端').info.age, '')
  assert.equal(parseResumeIntake('姓名：测试稿', { requireIntent: false }).info.intent, '')
  assert.match(parseResumeIntake('x'.repeat(4001)).error, /4000/)
})

test('本机整理保持原有事实和可选空分区，不引用旧优化器的通用扩写', () => {
  const info = organizeResumeIntake({ name: '测试稿', education: '学校 | 专业', skills: '熟悉 React，Git', projectsRaw: '示例项目\n- 修正 2 处错误' })
  assert.equal(info.education, '学校 · 专业')
  assert.equal(info.skills, '熟悉 React、Git')
  assert.equal(info.projectsRaw, '示例项目\n修正 2 处错误')
  assert.equal(info.workRaw, '')
  assert.equal(info.selfEval, '')
  assert.equal(info.sourceFaithful, true)
})

test('splitBlocks：空行分段，首行标题其余描述', () => {
  const blocks = splitBlocks(INFO.projectsRaw)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].title, '高并发订单系统 · 核心开发')
  assert.ok(blocks[0].detail.includes('Redis'))
  assert.equal(blocks[1].title, '活动报名平台 · 前端负责人')
  assert.ok(blocks[1].detail.includes('1.1s'))
})

test('Agent 简历文本往返：parseResume 直接提取姓名/意向/教育/技能/项目/实习', () => {
  const summary = parseResume(buildResumeText(INFO))
  assert.equal(summary.name, '林然')
  assert.equal(summary.targetRole, '软件开发')
  assert.ok(summary.education.includes('福州软件职业技术学院'), summary.education)
  assert.ok(String(summary.skills).includes('React'), String(summary.skills))
  assert.equal(summary.projects.length, 2)
  assert.ok(summary.projects[0].name.includes('高并发订单系统'))
  assert.ok(summary.projects[1].detail.includes('1.1s'))
  assert.ok(summary.work.length >= 1)
  assert.ok(summary.work.some((line) => line.includes('某互联网公司')))
})

test('optimizeResume 润色后往返：分区不丢、用户数字保留', () => {
  const opt = optimizeResume(INFO)
  const summary = parseResume(buildResumeText(opt))
  assert.equal(summary.name, '林然')
  assert.equal(summary.targetRole, '软件开发')
  assert.ok(summary.education.includes('福州软件职业技术学院'))
  assert.ok(String(summary.skills).includes('React'))
  assert.equal(summary.projects.length, 2)
  const detail = summary.projects.map((p) => p.detail).join('')
  assert.ok(detail.includes('1.1s'), detail)
  assert.ok(detail.includes('3.2s'), detail)
  assert.ok(detail.includes('Redis'), detail)
  assert.ok(summary.work.some((line) => line.includes('某互联网公司')))
})

test('可选项跳过：不补造，项目/实习为空', () => {
  const summary = parseResume(buildResumeText({
    name: '林然',
    intent: '前端',
    education: '某某大学 · 软件工程 · 本科 · 2020—2024',
    skills: 'React',
    projectsRaw: '',
    workRaw: '',
    selfEval: '',
  }))
  assert.deepEqual(summary.projects, [])
  assert.deepEqual(summary.work, [])
  assert.equal(summary.name, '林然')
})

test('agentFileName：姓名_意向_Agent简历.docx', () => {
  const fn = agentFileName(INFO)
  assert.ok(fn.endsWith('.docx'), fn)
  assert.ok(fn.includes('林然'), fn)
  assert.ok(fn.includes('软件开发'), fn)
})

test('模板目录：自然排序并生成色系、密度与原始编号', () => {
  const result = catalogTemplates([
    { id: '单页10', name: '原始10', color: '#777777', slots: Array.from({ length: 36 }, () => ({})) },
    { id: '单页2', name: '原始2', color: '#4F81BD', slots: Array.from({ length: 20 }, () => ({})) },
  ])
  assert.deepEqual(result.map((item) => item.id), ['单页2', '单页10'])
  assert.equal(result[0].colorFamily, '商务蓝')
  assert.equal(result[0].density, '简约')
  assert.equal(result[0].originalName, '原始2')
  assert.equal(result[0].catalogNo, 1)
  assert.equal(result[1].colorFamily, '高级灰')
  assert.equal(result[1].density, '专业')
})

test('模板偏好：收藏切换、最近使用去重倒序、无效 ID 清理与 20 条上限', () => {
  const original = { favorites: ['单页2'], recent: [] }
  const added = toggleTemplateFavorite(original, '单页10')
  assert.deepEqual(added.favorites, ['单页2', '单页10'])
  assert.deepEqual(original.favorites, ['单页2'])
  assert.deepEqual(toggleTemplateFavorite(added, '单页2').favorites, ['单页10'])

  let preferences = normalizeTemplatePreferences({
    favorites: ['单页2', '单页2', 42, '无效', '单页10'],
    recent: [
      { id: '单页2', usedAt: 1 },
      { id: '单页2', usedAt: 3 },
      { id: '无效', usedAt: 100 },
      { id: '单页10', usedAt: 2 },
    ],
  }, new Set(['单页2', '单页10']))
  assert.deepEqual(preferences.favorites, ['单页2', '单页10'])
  assert.deepEqual(preferences.recent, [{ id: '单页2', usedAt: 3 }, { id: '单页10', usedAt: 2 }])

  for (let index = 0; index < 25; index += 1) preferences = markTemplateRecent(preferences, `单页${index}`, index + 10)
  assert.equal(preferences.recent.length, 20)
  assert.equal(preferences.recent[0].id, '单页24')
  assert.equal(preferences.recent.at(-1).id, '单页5')
  preferences = markTemplateRecent(preferences, '单页10', 100)
  assert.equal(preferences.recent.length, 20)
  assert.equal(preferences.recent[0].id, '单页10')
  assert.equal(preferences.recent.filter((item) => item.id === '单页10').length, 1)
})
