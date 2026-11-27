import test from 'node:test'
import assert from 'node:assert/strict'
import templates from '../src/templates/index.json' with { type: 'json' }
import { associateSlots } from '../src/lib/slotAssociate.js'
import { planFill } from '../src/lib/fillPlan.js'
import { buildSections } from '../src/lib/resumeOptimize.js'

const INFO = {
  name: '林然',
  intent: '软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}
const sec = buildSections(INFO)

test('157 模板：body 槽位零未分配（inject/list/hide/nameKeep 全覆盖）', () => {
  assert.equal(templates.length, 157)
  for (const t of templates) {
    const assoc = associateSlots(t.slots)
    const plan = planFill(assoc, sec)
    const unassigned = assoc.filter((s) => s.kind === 'body'
      && !plan.inject.has(s) && !plan.list.has(s) && !plan.hide.has(s) && !plan.nameKeep.has(s))
    assert.equal(unassigned.length, 0, `${t.id} 未分配: ${unassigned.map((s) => s.text).join('|')}`)
  }
})

test('157 模板：教育全文与技能词全部落位', () => {
  for (const t of templates) {
    const assoc = associateSlots(t.slots)
    const plan = planFill(assoc, sec)
    let placed = ''
    for (const paras of plan.inject.values()) placed += paras.map((p) => p.text).join('')
    for (const v of plan.list.values()) placed += v
    for (const line of sec.education) {
      const parts = line.split('·').map((part) => part.trim()).filter(Boolean)
      assert.ok(placed.includes(line) || parts.every((part) => placed.includes(part)), `${t.id} 教育未落位`)
    }
    for (const tok of sec.skillItems) assert.ok(placed.includes(tok), `${t.id} 技能 ${tok} 未落位`)
  }
})

test('单页02：项目、自评、工作不串栏，教育复用空白分区并改写标题', () => {
  const t = templates.find((item) => item.id === '单页02')
  const assoc = associateSlots(t.slots)
  const plan = planFill(assoc, sec)
  const byText = (prefix) => assoc.find((s) => s.text.startsWith(prefix))
  assert.match(plan.inject.get(byText('20xx.03'))[0].text, /高并发订单系统/)
  assert.doesNotMatch(plan.inject.get(byText('20xx.03')).map((p) => p.text).join(''), /教育背景|自我评价/)
  assert.match(plan.inject.get(byText('良好的公共关系'))[0].text, /求职意向/)
  assert.doesNotMatch(plan.inject.get(byText('良好的公共关系')).map((p) => p.text).join(''), /福州软件职业技术学院/)
  assert.match(plan.inject.get(byText('20xx.7-今'))[0].text, /某互联网公司/)
  const educationSlot = [...plan.inject.keys()].find((s) => s.section === 'education')
  assert.ok(educationSlot)
  assert.match(plan.inject.get(educationSlot)[0].text, /福州软件职业技术学院/)
  const educationHead = assoc.find((s) => s.kind === 'head' && plan.relabel.get(s) === '教育背景')
  assert.ok(educationHead)
  assert.equal(plan.hide.has(educationHead), false)
})

test('单页44：基本信息保留学校专业学历，技能与工作经历标题不丢失', () => {
  const t = templates.find((item) => item.id === '单页44')
  const assoc = associateSlots(t.slots)
  const plan = planFill(assoc, sec)
  const values = [...plan.list.values()].join('\n')
  assert.match(values, /毕业院校：福州软件职业技术学院/)
  assert.match(values, /专业：软件技术/)
  assert.match(values, /学历：专科/)
  for (const title of ['基本信息', '工作经历', '我的技能']) {
    const head = assoc.find((s) => s.kind === 'head' && s.text === title)
    assert.ok(head, `${title} 标题存在`)
    assert.equal(plan.hide.has(head), false, `${title} 不隐藏`)
  }
  const workSlot = assoc.find((s) => s.text.startsWith('安排学生上课'))
  assert.match(plan.inject.get(workSlot).map((p) => p.text).join(''), /某互联网公司/)
  assert.doesNotMatch(plan.inject.get(workSlot).map((p) => p.text).join(''), /福州软件职业技术学院|前端开发：React|自我评价/)
  const selfSlot = [...plan.inject.keys()].find((s) => s.section === 'selfEval')
  assert.ok(selfSlot, '自评使用独立空余正文框')
  assert.notEqual(selfSlot, workSlot, '自评不与工作挤在同一正文框')
  assert.match(plan.inject.get(selfSlot).map((p) => p.text).join(''), /自我评价|求职意向/)
})
