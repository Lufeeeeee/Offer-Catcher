import { extractSkills } from './skills.js'

export const MAX_JD_REQUIREMENTS = 6
export const MAX_RESUME_EXCERPT = 240

const HEADING = /^(岗位职责|工作职责|工作内容|岗位要求|任职要求|职位要求|招聘要求|任职资格|岗位资格|职位描述|技能要求|基本要求|加分项|优先条件|职责|要求|Responsibilities|Qualifications|Requirements|Preferred Qualifications|What you.ll do|What you.ll need)(?=[:：\s]|$)\s*[:：]?\s*/i
const OTHER_HEADING = /^(?:公司介绍|关于我们|薪资待遇|薪资福利|薪资|福利待遇|公司福利|福利|工作地址|工作地点|岗位名称|投递方式|About us|Benefits|Salary|Location|How to apply)(?=[:：\s]|$)/i
const REQUIREMENT_SIGNAL = /熟悉|熟练|精通|掌握|具备|擅长|负责|能够|能力|经验|优先|学历|本科|大专|硕士|博士|(?:^|\W)(?:experience|proficiency|knowledge|degree|required|proficient|ability|must)(?:$|\W)/i
const BULLET = /^(?:[-*•·▪●◆]\s*|[（(]?\d{1,2}(?:[）)、．]|\.(?!\d))\s*|[一二三四五六七八九十]+[、．]\s*)/
const ASCII_STOP = new Set('and or the with for work years year hands hands-on ability good strong role from experience experienced including preferred least more knowledge proficiency proficient must have degree skills using use used leading lead support responsibilities qualifications requirements design develop development'.split(' '))
const ZH_TERMS = /数据分析|用户研究|用户访谈|用户增长|需求分析|需求调研|项目管理|团队管理|活动策划|内容运营|内容创作|供应链|库存管理|财务分析|成本控制|风险管理|市场调研|客户服务|跨部门协作|单元测试|接口测试|自动化测试|需求文档|性能优化|数据可视化|数据建模|数据库设计|实验设计|文档管理|合同审核|库存盘点|招聘面试|商务谈判|采购管理|文案撰写|原型设计|故障排查|统计建模|设备维护/g

// Content-derived IDs stay stable across extraction, reordering and unrelated edits.
function requirementId(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return `jd-${(hash >>> 0).toString(36)}`
}

export function extractJdRequirements(jdText = '') {
  const candidates = []
  let section = ''
  for (const line of String(jdText).split(/\r?\n/)) {
    let body = line.trim().replace(BULLET, '').trim()
    if (!body) continue
    const heading = body.match(HEADING)
    if (heading) {
      section = 'requirements'
      body = body.slice(heading[0].length).trim()
    } else if (OTHER_HEADING.test(body)) {
      section = 'other'
      continue
    }
    if (section === 'other') continue
    for (const part of body.split(/[；;。]\s*|\s+(?=\d{1,2}[、）]\s*)/)) {
      const text = part.trim().replace(BULLET, '').trim()
      if (text.length >= 3 && (section === 'requirements' || REQUIREMENT_SIGNAL.test(text) || BULLET.test(line.trim()))) candidates.push(text)
    }
  }
  const seen = new Set()
  return [...new Set(candidates)].slice(0, MAX_JD_REQUIREMENTS).map((source) => {
    const base = requirementId(source)
    let id = base
    for (let n = 2; seen.has(id); n += 1) id = `${base}-${n}`
    seen.add(id)
    return { id, source, text: source, excerpt: '' }
  })
}

export function isExactResumeExcerpt(excerpt, sourceText) {
  return typeof excerpt === 'string' && !!excerpt.trim() && typeof sourceText === 'string' && sourceText.includes(excerpt.trim())
}

export function suggestResumeExcerpt(requirementText, resumeText) {
  const text = String(requirementText || '')
  if (!text.trim() || typeof resumeText !== 'string') return ''
  const terms = new Set([
    ...extractSkills([], text),
    ...(text.match(ZH_TERMS) || []),
    ...(text.match(/[A-Za-z][A-Za-z0-9+#]*(?:[./-][A-Za-z0-9+#]+)*/g) || [])
      .filter((term) => term.length > 1 && !ASCII_STOP.has(term.toLowerCase())),
    ...text.split(/[\s、，,；;。:：()（）\d]+|(?:熟悉|熟练|精通|掌握|具备|擅长|负责|能够|有过|能力|经验|优先|要求|至少|以上)/)
      .filter((term) => /^[\p{Script=Han}]{3,14}$/u.test(term) && !/^(相关|专业|优秀|工作|熟练|良好|优先|以上|本科|大专|候选人)/.test(term)),
  ].map((term) => term.toLowerCase()))
  const patterns = [...terms].map((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return /[a-z]/i.test(term) ? new RegExp(`(?<![a-z0-9_])${escaped}(?![a-z0-9_])`, 'i') : new RegExp(escaped, 'i')
  })
  let best = ''
  let high = 0
  for (const line of resumeText.split(/\r?\n/)) {
    // Keep whole excerpts or clauses rather than slicing away a negation/qualifier.
    const excerpts = line.trim().length <= MAX_RESUME_EXCERPT ? [line.trim()] : line.split(/[；;。]/).map((part) => part.trim())
    for (const excerpt of excerpts) {
      if (!excerpt || excerpt.length > MAX_RESUME_EXCERPT) continue
      const score = patterns.reduce((total, re) => total + Number(re.test(excerpt)), 0)
      if (score > high) { best = excerpt; high = score }
    }
  }
  return best
}

export function buildJdQuestion(requirement) {
  const requirementId = requirement?.id
  const prompt = requirement?.text?.trim()
  if (!requirementId || !prompt) return null
  const excerpt = requirement.excerpt?.trim() || ''
  const context = excerpt ? `简历原文有一句「${excerpt}」。它与你应对这项要求有什么关系？` : '你有哪些与它相关的实际经历？'
  return {
    text: `我们来看岗位要求「${prompt}」。${context}请说明你亲自做了什么；如果没有直接经验，也请如实说明。`,
    requirementId,
    excerpt,
  }
}

export function buildJdCoverage(requirements = [], rounds = [], askedIds = []) {
  const asked = new Set(askedIds)
  const byRequirement = new Map()
  rounds.forEach((round, index) => {
    if (!round?.requirementId) return
    const list = byRequirement.get(round.requirementId) || []
    list.push({ round, number: index + 1, answer: String(round.a ?? round.answer ?? '').trim() })
    byRequirement.set(round.requirementId, list)
  })
  return requirements.filter((row) => row.text?.trim()).map(({ id, text, source = '' }) => {
    const matches = byRequirement.get(id) || []
    const answered = matches.find((match) => match.answer)
    const evidence = answered || matches[0]
    return {
      id, text, source,
      status: answered ? 'answered' : evidence || asked.has(id) ? 'unanswered' : 'unasked',
      covered: !!answered,
      roundNumbers: matches.map(({ number }) => number),
      excerpt: evidence?.round.excerpt?.trim() || '',
      answerExcerpt: answered?.answer.slice(0, 180).trimEnd() || '',
    }
  })
}
