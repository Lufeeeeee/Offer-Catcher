// 岗位匹配分析与模拟招聘官筛选（本地确定性实现，可在 Node 测试中直接使用）。
// 所有结论都来自简历原文与岗位要求的关键词/经历对照，不虚构经历。
import { extractJdRequirements, suggestResumeExcerpt } from './jobRequirements.js'
import { extractSkills } from './skills.js'
import { buildResumeText } from './resumeAgent.js'
import { ROLE_KNOWLEDGE } from './roleKnowledge.js'
import { checkResumeQuality } from './resumeQuality.js'

const STOP_WORDS = new Set('the and for with from that this have has are was were will can able good strong ability experience years year work team role including preferred plus using use used'.split(' '))
const CJK_TERMS = /数据分析|用户研究|用户访谈|用户增长|需求分析|需求调研|项目管理|团队管理|活动策划|内容运营|供应链|库存管理|财务分析|成本控制|风险管理|市场调研|客户服务|跨部门协作|单元测试|接口测试|自动化测试|需求文档|性能优化|数据可视化|数据建模|数据库设计|实验设计|招聘面试|商务谈判|采购管理|文案撰写|原型设计|故障排查|统计建模|设备维护|并发|高可用|微服务|缓存|消息队列|分布式/g

function keywordsOf(text) {
  const raw = String(text || '')
  const terms = new Set([
    ...extractSkills([], raw),
    ...(raw.match(CJK_TERMS) || []),
    ...(raw.match(/[A-Za-z][A-Za-z0-9+#]*(?:[./-][A-Za-z0-9+#]+)*/g) || [])
      .filter((term) => term.length > 1 && !STOP_WORDS.has(term.toLowerCase())),
  ].map((term) => term.toLowerCase()))
  return [...terms]
}

export function extractRoleFromText(text = '') {
  const raw = String(text || '')
  const match = raw.match(/(?:应聘|求职意向|目标岗位|意向岗位|岗位|职位)[：:\s]*([\u4e00-\u9fa5A-Za-z0-9+#./· -]{2,24})/)
  if (!match) return ''
  return match[1].replace(/[，,。；;！!？?\n].*$/, '').replace(/(?:帮我|请|一下|的简历|简历|面试).*$/, '').trim()
}

export function roleKnowledgeFor(role = '') {
  const name = String(role || '').trim()
  if (!name) return null
  return ROLE_KNOWLEDGE.find((item) => item.match.test(name)) || null
}

function knowledgeRequirements(role) {
  const knowledge = roleKnowledgeFor(role)
  if (!knowledge) return []
  return knowledge.skills.map((skill, index) => ({ id: `role-${index}`, text: skill, source: `${knowledge.name}岗位要求` }))
}

export function analyzeJobMatch({ info, summary, jdText = '', role = '' } = {}) {
  const resumeText = info && Object.keys(info).length ? buildResumeText(info) : String(summary?.rawText || '')
  const targetRole = role || info?.intent || summary?.targetRole || ''
  const jd = String(jdText || '').trim()
  const requirements = jd ? extractJdRequirements(jd) : knowledgeRequirements(targetRole)
  const resumeSkills = new Set(extractSkills([], resumeText).map((skill) => skill.toLowerCase()))
  const lowerResume = resumeText.toLowerCase()
  const matched = []
  const missing = []
  for (const requirement of requirements) {
    const keywords = keywordsOf(requirement.text)
    const hits = keywords.filter((word) => resumeSkills.has(word) || lowerResume.includes(word))
    if (hits.length) {
      matched.push({ id: requirement.id, text: requirement.text, evidence: suggestResumeExcerpt(requirement.text, resumeText), hits: hits.slice(0, 4) })
      // 一条要求里包含多个技能时，单独列出未覆盖的技能，避免整条命中后掩盖缺口。
      const absent = [...new Set([...extractSkills([], requirement.text), ...(requirement.text.match(CJK_TERMS) || [])].map((word) => word.toLowerCase()))]
        .filter((word) => !hits.includes(word) && !lowerResume.includes(word))
      for (const word of absent.slice(0, 3)) {
        missing.push({ id: `${requirement.id}-${word}`, text: word, suggestion: `结合真实经历补充与「${word}」相关的技能或成果，不要编造。` })
      }
    } else {
      missing.push({ id: requirement.id, text: requirement.text, suggestion: `结合真实经历补充与「${requirement.text.slice(0, 28)}」相关的技能或成果，不要编造。` })
    }
  }
  const total = requirements.length
  const base = total ? Math.round((matched.length / total) * 100) : 0
  const quality = info && Object.keys(info).length ? checkResumeQuality(info, { jdText: jd }) : null
  const score = total ? Math.max(10, Math.min(100, Math.round(base * 0.8 + (quality?.score ?? 70) * 0.2))) : (quality?.score ?? 60)
  const level = score >= 85 ? '高度匹配' : score >= 70 ? '较为匹配' : score >= 55 ? '部分匹配' : '匹配度偏低'
  const strengths = matched.slice(0, 4).map((item) => item.evidence ? `「${item.text.slice(0, 24)}」有经历佐证：${item.evidence.slice(0, 60)}` : `已覆盖「${item.text.slice(0, 24)}」`)
  const suggestions = missing.slice(0, 5).map((item) => item.suggestion)
  if (!requirements.length) suggestions.push('补充目标岗位的 JD 或岗位名称，我可以逐条对照岗位要求分析匹配度。')
  return {
    role: targetRole || '目标岗位',
    hasJd: !!jd,
    score,
    level,
    matched,
    missing,
    strengths,
    suggestions,
    quality,
    requirementCount: total,
  }
}

export function screenResumeAsRecruiter({ info, summary, jdText = '', role = '' } = {}) {
  const match = analyzeJobMatch({ info, summary, jdText, role })
  const quality = match.quality
  const score = match.score
  const verdict = score >= 78 && (quality?.score ?? 80) >= 70 ? 'pass' : score >= 58 ? 'hold' : 'reject'
  const verdictLabel = verdict === 'pass' ? '建议进入面试' : verdict === 'hold' ? '待定，可补充后复投' : '暂不通过初筛'
  const reasons = []
  if (match.matched.length) reasons.push(`满足 ${match.matched.length}/${match.requirementCount} 项岗位要求：${match.matched.slice(0, 3).map((item) => item.text.slice(0, 24)).join('、')}`)
  if (match.missing.length) reasons.push(`尚缺少或未体现：${match.missing.slice(0, 3).map((item) => item.text.slice(0, 24)).join('、')}`)
  if (quality?.issues?.length) reasons.push(`简历本身问题：${quality.issues.slice(0, 2).map((item) => item.label).join('、')}`)
  const risks = []
  if (!match.hasJd) risks.push('未提供具体 JD，本次筛选仅按岗位通用要求评估。')
  if (match.missing.length) risks.push('面试官可能追问缺失要求对应的真实经历。')
  if (quality && !quality.onePage) risks.push('简历超过一页，初筛阅读时重点不够集中。')
  const questions = [
    ...match.missing.slice(0, 2).map((item) => `岗位要求「${item.text.slice(0, 30)}」，你有哪些真实经历可以证明？`),
    ...(match.matched[0] ? [`简历提到「${(match.matched[0].evidence || match.matched[0].text).slice(0, 40)}」，请具体说明你本人做了什么、结果如何。`] : []),
  ]
  return { ...match, verdict, verdictLabel, reasons, risks, questions }
}
