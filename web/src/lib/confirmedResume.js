import { isExactResumeExcerpt } from './jobRequirements.js'

const FIELD_HEADINGS = [
  ['education', '教育背景|教育经历|教育情况|学历背景|Education'],
  ['skills', '专业技能|核心技能|技能特长|技能清单|技术栈|个人技能|Skills|Technical Skills'],
  ['projectsRaw', '项目经历|项目经验|项目介绍|代表项目|Projects'],
  ['workRaw', '实习经历|工作经历|实习经验|工作经验|职业经历|Work Experience|Experience'],
  ['selfEval', '自我评价|个人总结|Summary|Profile'],
  ['intent', '求职意向|应聘岗位|目标岗位|意向岗位'],
  ['', '荣誉奖项|获奖情况|证书|校园经历|校园活动|社会实践|社团|基本信息|个人信息|联系方式|Awards|Certifications|Contact'],
].map(([field, names]) => [field, new RegExp(`^(?:${names})(?:\\s*[:：]\\s*|$)`, 'i')])

// Import only source text, not approximate or synthesized parser fields.
export function prefillConfirmedResume(summary) {
  const sourceText = typeof summary?.rawText === 'string' ? summary.rawText : ''
  const out = { sourceFaithful: true }
  let field = ''
  const sections = new Map()
  for (const line of sourceText.split(/\r?\n/)) {
    const trimmed = line.trim()
    const heading = FIELD_HEADINGS.find(([, re]) => re.test(trimmed))
    if (heading) {
      const [next, re] = heading
      field = next
      const inline = trimmed.replace(re, '')
      if (field && !sections.has(field)) sections.set(field, [])
      if (field && inline) sections.get(field).push(inline)
    } else if (field && field !== 'intent') {
      sections.get(field).push(line)
    } else if (field === 'intent' && trimmed && !sections.get(field).length) {
      sections.get(field).push(line)
    }
  }
  for (const [key, lines] of sections) {
    const value = lines.join('\n').trim()
    if (value && value !== '未提及') out[key] = value
  }
  if (summary?.name !== '候选人' && sourceText.split(/\r?\n/).some((line) => line.trim() === summary?.name)) out.name = summary.name
  for (const [key, value] of [['education', summary?.education], ['intent', summary?.targetRole]]) {
    if (!out[key] && value !== '未提及' && isExactResumeExcerpt(value, sourceText)) out[key] = value.trim()
  }
  return out
}

export function confirmedSuggestionQuote(suggestion) {
  const { quote, sourceText } = suggestion || {}
  return isExactResumeExcerpt(quote, sourceText) ? quote.trim() : ''
}

const experienceFields = { projectsRaw: '项目', workRaw: '实习／工作' }
const blocks = (value) => String(value || '').split(/\r?\n[ \t]*\r?\n/).map((block) => block.trim()).filter(Boolean)

export function confirmedResumeTargets(info) {
  return [
    ...Object.entries(experienceFields).flatMap(([field, label]) => blocks(info?.[field]).map((block, i) => ({
      id: `${field}:${i}`, label: `${label}：${block.split(/\r?\n/, 1)[0]}`,
    }))),
    { id: 'selfEval', label: '自我评价' },
  ]
}

export function applyConfirmedResumeSuggestion(info, suggestion, target = 'selfEval') {
  const quote = confirmedSuggestionQuote(suggestion)
  if (!quote) return info
  if (target === 'selfEval') {
    const existing = String(info?.selfEval || '')
    if (existing.includes(quote)) return info
    return { ...info, sourceFaithful: true, selfEval: [existing, quote].filter(Boolean).join('\n') }
  }
  const match = /^(projectsRaw|workRaw):(\d+)$/.exec(target)
  if (!match) return info
  const [, field, index] = match
  const entries = blocks(info?.[field])
  if (!entries[index] || entries[index].includes(quote)) return info
  entries[index] += `\n${quote}`
  return { ...info, sourceFaithful: true, [field]: entries.join('\n\n') }
}

export function interviewResumeOrigin(info, { resumeId, templateId } = {}) {
  const { photoData, photoMime, ...editableInfo } = info
  return { info: editableInfo, ...(resumeId ? { resumeId } : {}), ...(templateId ? { templateId } : {}) }
}
