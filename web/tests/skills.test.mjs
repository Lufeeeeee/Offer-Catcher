import test from 'node:test'
import assert from 'node:assert/strict'
import { extractSkills } from '../src/lib/skills.js'

test('JavaScript 不再带出 Java', () => {
  const skills = extractSkills(null, '精通 JavaScript 与 TypeScript')
  assert.ok(skills.includes('JavaScript'))
  assert.ok(!skills.includes('Java'))
})

test('MongoDB / Django 不再带出 Go', () => {
  const skills = extractSkills(null, '熟悉 MongoDB、Django 与 Python')
  assert.ok(skills.includes('MongoDB'))
  assert.ok(skills.includes('Django'))
  assert.ok(!skills.includes('Go'))
})

test('独立的 Go 与 Golang 仍可识别', () => {
  assert.ok(extractSkills(null, '使用 Go 开发微服务').includes('Go'))
  assert.ok(extractSkills(null, '使用 Golang 开发微服务').includes('Golang'))
})

test('中文技能保持子串匹配', () => {
  const skills = extractSkills(null, '熟悉微服务与高并发架构')
  assert.ok(skills.includes('微服务'))
  assert.ok(skills.includes('高并发'))
})

test('技能区切分补充关键词库之外的技能', () => {
  const skills = extractSkills(['React、TypeScript、Node.js'], 'React、TypeScript、Node.js')
  assert.ok(skills.includes('React'))
  assert.ok(skills.includes('TypeScript'))
})

test('办公技能提取：剥离熟练掌握前缀，文员简历保留办公软件', () => {
  const skills = extractSkills(['熟练掌握办公软件、Python'], '熟练掌握办公软件、Python')
  assert.ok(skills.includes('办公软件'), `应提取办公软件：${skills}`)
  assert.ok(skills.includes('Python'))
  assert.ok(extractSkills(null, '精通 Excel 与 Word').includes('Excel'))
})

test('技能 token 清洗：剥离「专业技能/办公技能」标签前缀与短括号等级标注', () => {
  const iot = extractSkills(['专业技能：物联网(中级)、局域网(中级)等'], '专业技能：物联网(中级)、局域网(中级)等')
  assert.ok(iot.includes('物联网'), `应提取物联网：${iot}`)
  assert.ok(iot.includes('局域网'), `应提取局域网：${iot}`)
  assert.ok(!iot.some((s) => s.includes('专业技能') || s.includes('中级')), `不应残留标签/等级：${iot}`)
  const office = extractSkills(['办公技能：办公软件（高级\\中级）'], '办公技能：办公软件（高级\\中级）')
  assert.ok(office.includes('办公软件'), `应提取办公软件：${office}`)
  assert.ok(!office.some((s) => s.includes('办公技能') || s.includes('高级')), `不应残留标签/等级：${office}`)
  const tail = extractSkills(['熟练掌握 Word、Excel、PPT 等日常办公软件'], '熟练掌握 Word、Excel、PPT 等日常办公软件')
  assert.ok(!tail.some((s) => /^等/.test(s)), `不应保留「等…」连接词尾串：${tail}`)
})
