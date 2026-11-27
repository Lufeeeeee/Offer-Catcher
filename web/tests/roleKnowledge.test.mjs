import test from 'node:test'
import assert from 'node:assert/strict'
import { ROLE_KNOWLEDGE, matchRoleKnowledge, normalizeRoleBrief, formatRoleBrief } from '../src/lib/roleKnowledge.js'
import { firstQuestion } from '../src/lib/engine.js'

test('岗位匹配：文员/行政/前端/产品运营，技术词优先', () => {
  assert.equal(matchRoleKnowledge('文员').id, 'clerical')
  assert.ok(matchRoleKnowledge('文员').duties.some((d) => d.includes('归档')))
  assert.equal(matchRoleKnowledge('行政专员').id, 'admin')
  assert.equal(matchRoleKnowledge('行政文员').id, 'clerical')
  assert.equal(matchRoleKnowledge('前端开发工程师').id, 'frontend')
  assert.equal(matchRoleKnowledge('Java后端开发').id, 'backend')
  assert.equal(matchRoleKnowledge('算法工程师').id, 'algorithm')
  assert.equal(matchRoleKnowledge('软件测试工程师').id, 'testing')
  assert.equal(matchRoleKnowledge('运维工程师').id, 'ops')
  // 技术词优先：含工程信号的产品/设计岗不落入非技术条目
  assert.equal(matchRoleKnowledge('产品研发工程师').id, 'genericTech')
  assert.equal(matchRoleKnowledge('芯片设计工程师').id, 'genericTech')
  // 运营在 product 之前：产品运营归运营
  assert.equal(matchRoleKnowledge('产品运营').id, 'operations')
  assert.equal(matchRoleKnowledge('产品经理').id, 'product')
  assert.equal(matchRoleKnowledge('产品助理').id, 'product')
  assert.equal(matchRoleKnowledge('人力资源专员').id, 'hr')
  assert.equal(matchRoleKnowledge('会计').id, 'finance')
  assert.equal(matchRoleKnowledge('小学语文教师').id, 'teacher')
  assert.equal(matchRoleKnowledge('销售代表').id, 'sales')
  assert.equal(matchRoleKnowledge('UI设计师').id, 'design')
})

test('通用兜底：空岗位与未收录岗位仍有结构化 brief', () => {
  const empty = matchRoleKnowledge('')
  assert.equal(empty.id, 'generic')
  assert.ok(empty.duties.length >= 3)
  const unknown = matchRoleKnowledge('宇航员')
  assert.equal(unknown.id, 'generic')
  assert.equal(unknown.role, '宇航员')
  assert.ok(unknown.duties[0].includes('宇航员'))
  assert.ok(unknown.points.length >= 3)
})

test('知识库条目结构完整：职责/技能/任务/考察点均非空', () => {
  for (const entry of ROLE_KNOWLEDGE) {
    assert.ok(entry.duties.length >= 3, entry.id)
    assert.ok(entry.skills.length >= 4, entry.id)
    assert.ok(entry.tasks.length >= 3, entry.id)
    assert.ok(entry.points.length >= 3, entry.id)
  }
})

test('normalizeRoleBrief：合法归一化、非法返回 null、条数长度受限', () => {
  const ok = normalizeRoleBrief({ duties: [' 起草文件 ', '数据报表'], skills: ['Word', 'Excel'], tasks: ['做报表'], points: ['细致'] }, '文员')
  assert.equal(ok.source, 'remote')
  assert.deepEqual(ok.duties, ['起草文件', '数据报表'])
  assert.equal(normalizeRoleBrief(null, '文员'), null)
  assert.equal(normalizeRoleBrief({ duties: [], skills: ['Word'] }, '文员'), null)
  assert.equal(normalizeRoleBrief({ duties: ['x'], skills: [] }, '文员'), null)
  assert.equal(normalizeRoleBrief({ duties: [123], skills: ['Word'] }, '文员'), null)
  const long = normalizeRoleBrief({ duties: Array(20).fill('职责'.repeat(40)), skills: Array(20).fill('技能'.repeat(20)) }, 'x')
  assert.equal(long.duties.length, 6)
  assert.ok(long.duties[0].length <= 60)
  assert.equal(long.skills.length, 8)
  assert.ok(long.skills[0].length <= 30)
})

test('formatRoleBrief：含来源与职责文本，空 brief 返回空串', () => {
  const text = formatRoleBrief(matchRoleKnowledge('文员'))
  assert.ok(text.includes('本地岗位知识库'))
  assert.ok(text.includes('核心职责'))
  assert.ok(text.includes('归档'))
  const remote = formatRoleBrief(normalizeRoleBrief({ duties: ['联网职责'], skills: ['技能'] }, '文员'))
  assert.ok(remote.includes('联网检索'))
  assert.equal(formatRoleBrief(null), '')
})

test('本地首问注入岗位职责要点（无项目简历）', () => {
  const summary = { education: '本科', skills: ['Excel', 'Word'], projects: [], work: [], targetRole: '文员', rawText: '' }
  const settings = { companyMode: 'general', company: '', role: '文员', difficulty: 'auto' }
  const brief = matchRoleKnowledge('文员')
  const q = firstQuestion(summary, settings, 2, brief)
  assert.ok(q.includes('这个岗位日常涉及'))
  assert.ok(q.includes('归档'))
  const qNoBrief = firstQuestion(summary, settings, 2)
  assert.ok(!qNoBrief.includes('这个岗位日常涉及'))
})
