// AI 简历自动排版与质量自检（纯函数，可在 Node 测试中直接使用）。
// 只检查可核实的结构、篇幅与表达问题，不编造经历或数字。
import { buildResumeText, splitBlocks } from './resumeAgent.js'
import { extractSkills } from './skills.js'

const ACTION_VERBS = /^(负责|主导|独立|参与|完成|实现|设计|开发|搭建|优化|推进|组织|协助|使用|通过|根据|针对|重构|编写|维护|分析|解决|提升|降低|减少|增长|推动|落地|制定|管理|协调)/
const QUANTIFIED = /(?:\d+(?:\.\d+)?\s*(?:%|％|万|千|倍|个|条|人|次|ms|毫秒|秒|s|天|小时|元|w|k)|\d+(?:\.\d+)?倍|提升|降低|减少|增长|优化了?\s*\d|从\s*\d+\s*(?:到|至)\s*\d+)/i

const fieldText = (info, key) => typeof info?.[key] === 'string' ? info[key].trim() : ''

function bulletsOf(info) {
  const entries = [...splitBlocks(info?.projectsRaw), ...splitBlocks(info?.workRaw)]
  return entries.flatMap((entry) => entry.detail.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))
}

export function estimateResumePages(info, { density } = {}) {
  const text = buildResumeText(info || {})
  const chars = text.replace(/\s+/g, '').length
  // 简约模板容量稍大；其余按约 950 字/页估算，保留余量。
  const perPage = density === '简约' ? 1050 : density === '专业' ? 900 : 950
  const entries = splitBlocks(info?.projectsRaw).length + splitBlocks(info?.workRaw).length
  const extra = Math.max(0, entries - 2) * 80
  return Math.max(1, Math.ceil((chars + extra) / perPage))
}

export function checkResumeQuality(info, { templateId, jdText, density, onePage } = {}) {
  const issues = []
  const passed = []
  const data = info || {}
  const name = fieldText(data, 'name')
  const intent = fieldText(data, 'intent')
  const education = fieldText(data, 'education')
  const skills = fieldText(data, 'skills')
  const projects = splitBlocks(data.projectsRaw)
  const works = splitBlocks(data.workRaw)
  const contact = fieldText(data, 'contactRaw') || `${fieldText(data, 'phone')} ${fieldText(data, 'email')}`.trim()

  if (name) passed.push('已填写姓名')
  else issues.push({ id: 'name', level: 'error', label: '缺少姓名', detail: '请补充姓名，便于投递和面试识别。' })
  if (intent) passed.push('已明确求职意向')
  else issues.push({ id: 'intent', level: 'error', label: '缺少求职意向', detail: '写明目标岗位，让招聘方一眼知道你要应聘什么。' })
  if (education) passed.push('已填写教育背景')
  else issues.push({ id: 'education', level: 'warn', label: '缺少教育背景', detail: '补充学校、专业、学历或在校时间。' })
  if (skills) passed.push('已填写专业技能')
  else issues.push({ id: 'skills', level: 'warn', label: '缺少专业技能', detail: '列出与目标岗位相关的真实技能。' })
  if (!projects.length && !works.length) {
    issues.push({ id: 'experience', level: 'error', label: '缺少项目或工作经历', detail: '至少写一段真实项目、实习或工作经历。' })
  } else {
    passed.push('已包含经历描述')
  }
  if (contact) passed.push('已填写联系方式')
  else issues.push({ id: 'contact', level: 'warn', label: '缺少联系方式', detail: '补充手机号或邮箱，方便招聘方联系。' })

  const bullets = bulletsOf(data)
  if (bullets.length) {
    const actionCount = bullets.filter((line) => ACTION_VERBS.test(line)).length
    const quantified = bullets.filter((line) => QUANTIFIED.test(line)).length
    if (actionCount >= Math.ceil(bullets.length * 0.6)) passed.push('经历表述以行动开头')
    else issues.push({ id: 'action', level: 'warn', label: '部分要点缺少行动描述', detail: '每条经历尽量用「负责/开发/优化」等动词开头，说清你本人做了什么。' })
    if (quantified >= 1) passed.push('已包含可核实的量化结果')
    else issues.push({ id: 'quantify', level: 'warn', label: '缺少量化结果', detail: '如果有真实数据（性能、效率、转化等），补充具体数字；没有就不要编造。' })
  }

  const pageEstimate = estimateResumePages(data, { density })
  const single = pageEstimate <= 1
  if (single) passed.push('已通过单页排版检查')
  else if (onePage) issues.push({ id: 'page', level: 'warn', label: `预计约 ${pageEstimate} 页`, detail: '你要求控制在一页，建议精简重复表述或选择简约模板。' })
  else issues.push({ id: 'page', level: 'info', label: `预计约 ${pageEstimate} 页`, detail: '内容较多时可精简为 1 页，突出重点经历。' })

  const resumeText = buildResumeText(data)
  if (jdText) {
    const jdSkills = extractSkills([], jdText)
    const resumeSkills = new Set(extractSkills([], resumeText).map((s) => s.toLowerCase()))
    const missing = jdSkills.filter((skill) => !resumeSkills.has(skill.toLowerCase()) && !resumeText.toLowerCase().includes(skill.toLowerCase()))
    if (jdSkills.length && !missing.length) passed.push('已覆盖岗位关键词')
    else if (missing.length) issues.push({ id: 'jd', level: 'info', label: '岗位关键词未覆盖', detail: `可结合真实经历补充：${missing.slice(0, 6).join('、')}` })
  }

  const penalty = issues.reduce((sum, item) => sum + (item.level === 'error' ? 18 : item.level === 'warn' ? 8 : 3), 0)
  const score = Math.max(20, Math.min(100, 100 - penalty))
  const level = score >= 85 ? '优秀' : score >= 70 ? '良好' : score >= 55 ? '需改进' : '待完善'
  return { score, level, issues, passed, pageEstimate, onePage: single, templateId: templateId || null, wordCount: resumeText.replace(/\s+/g, '').length }
}

export function qualityNotes(quality) {
  if (!quality) return []
  const notes = []
  if (quality.onePage) notes.push('已通过单页排版检查')
  else notes.push(`预计约 ${quality.pageEstimate} 页`)
  const top = (quality.issues || []).slice(0, 2).map((item) => item.label)
  if (top.length) notes.push(`待改进：${top.join('、')}`)
  if (quality.passed?.includes('已包含可核实的量化结果')) notes.push('已包含量化结果')
  return notes
}
