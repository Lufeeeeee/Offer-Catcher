// 简历文本处理：解析用户按 9 项模板填写的内容，规范化、扩写优化，并输出为可复制文本。
// 原则：保留用户提供的真实信息（数字、学校、公司、时间），不编造数字；内容过短时扩写成完整句子，
// 用户写「暂无/没写」的字段按求职意向与专业方向补写可修改的参考内容。
import { splitSkillTokens, groupSkills, normalizeEducation, normalizeIntent } from './resumeOptimize.js'
import {
  isEmptyish, detectResumeDomain, looksLikeMajor, domainTemplate, inferDegree,
  enrichLine, expandSkillsText, expandEducationText, expandSelfEvalText, expandExperienceText, splitGroupedSkillItems,
} from './resumeWriting.js'

export const RESUME_TEXT_FIELDS = [
  ['name', '姓名'], ['age', '年龄'], ['intent', '求职意向'], ['education', '教育背景'], ['skills', '专业技能'],
  ['projectsRaw', '项目经历'], ['workRaw', '工作或实习经历'], ['selfEval', '自我评价'], ['contactRaw', '联系方式'],
]
const LABEL_TO_FIELD = new Map([
  ...RESUME_TEXT_FIELDS.map(([key, label]) => [label, key]),
  ['目标岗位', 'intent'], ['技能', 'skills'], ['工作经历', 'workRaw'], ['实习经历', 'workRaw'],
])

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

// 解析「标签：内容」形式的 9 项模板文字；内容可以跨多行，直到下一个标签。
export function parseResumeFields(text) {
  const source = String(text || '').replace(/\r\n?/g, '\n')
  const fields = new Map()
  let key = ''
  for (const line of source.split('\n')) {
    const match = /^\s*([^：:\n]{1,20}?)(?:[（(](?:可选|选填|必填)[）)])?\s*[：:]\s*(.*)$/.exec(line)
    const field = match && LABEL_TO_FIELD.get(match[1].trim())
    if (field) {
      key = field
      if (!fields.has(key)) fields.set(key, [])
      if (match[2].trim()) fields.get(key).push(match[2].trim())
    } else if (key) {
      fields.get(key).push(line)
    }
  }
  const info = {}
  for (const [id] of RESUME_TEXT_FIELDS) {
    const value = (fields.get(id) || []).join('\n').trim()
    if (value) info[id] = value
  }
  return info
}

export function countResumeFields(info) {
  return RESUME_TEXT_FIELDS.filter(([id]) => clean(info?.[id])).length
}

function normalizeAge(value) {
  const trimmed = String(value ?? '').trim().replace(/\s*岁$/, '')
  return /^\d{1,3}$/.test(trimmed) && Number(trimmed) > 0 && Number(trimmed) <= 120 ? String(Number(trimmed)) : ''
}

function polishExperience(raw) {
  // 按空行或「标题行 + 描述行」分段；已有描述做句式规范化与短句扩写，不添加新的数字或事实。
  const blocks = String(raw || '').split(/\n[ \t]*\n/).map((b) => b.trim()).filter(Boolean)
  return blocks.map((block) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    if (!lines.length) return ''
    const [title, ...detail] = lines
    const polished = detail.flatMap((line) => line.split(/[；;]+/).map((part) => part.trim()).filter(Boolean))
    if (!polished.length) return title
    return [title, ...polished.map((line) => {
      let text = line.replace(/^[-*•·]\s*/, '')
      if (!/^(负责|参与|主导|独立|完成|实现|设计|开发|搭建|优化|推进|组织|协助|使用|通过|根据|针对|重构|编写|维护|分析|解决|提升|降低|减少|增长|推动|落地|制定|管理|协调)/.test(text)) text = `负责${text}`
      if (!/[。.!！]$/.test(text)) text += '。'
      return enrichLine(text)
    })].join('\n')
  }).filter(Boolean).join('\n\n')
}

// 优化 9 项简历内容：规范字段、整理并补全技能分组与教育背景、扩写经历与自我评价；不新增数字。
// options.refill：用户明确要求重写/补写的字段（projectsRaw / workRaw / skills / selfEval），即使原内容非空也按方向重新生成参考内容。
export function optimizeResumeText(input, options = {}) {
  const info = input || {}
  const refill = new Set(Array.isArray(options.refill) ? options.refill : [])
  const intent = normalizeIntent(info.intent || '')
  const rawEducation = String(info.education || '').trim()
  const rawSkills = String(info.skills || '').trim()
  const skillTokens = splitSkillTokens(rawSkills)
  const majorHint = skillTokens.find((token) => looksLikeMajor(token)) || ''
  const domain = detectResumeDomain(intent, rawEducation, rawSkills)
  const age = normalizeAge(info.age)

  // 教育背景：已有内容整理为「学校 · 专业 · 学历」并补充主修课程；只写学校时按方向补专业/学历
  let education = ''
  if (isEmptyish(rawEducation)) {
    education = ''
  } else {
    const normalized = normalizeEducation(rawEducation).join('\n')
    education = expandEducationText(normalized, { domain, majorHint, age })
  }

  // 专业技能：用户已按「分类：技能」写法时保留并去重；过少或只写专业名时按方向补全分组
  let skills = ''
  if (refill.has('skills')) {
    skills = expandSkillsText('', domain, majorHint) || ''
  } else if (isEmptyish(rawSkills)) {
    skills = expandSkillsText('', domain, majorHint) || ''
  } else {
    const groupedLines = rawSkills.split('\n').map((line) => line.trim()).filter((line) => /^[^：:\n]{1,12}[：:]\s*\S/.test(line))
    if (groupedLines.length) {
      const seenGroups = new Map()
      for (const line of groupedLines) {
        const idx = line.search(/[：:]/)
        const label = line.slice(0, idx).trim()
        const items = splitGroupedSkillItems(line.slice(idx + 1))
        if (!items.length) continue
        seenGroups.set(label, [...new Set([...(seenGroups.get(label) || []), ...items])])
      }
      skills = [...seenGroups].map(([label, items]) => `${label}：${items.join('、')}`).join('\n')
    } else {
      const expanded = expandSkillsText(rawSkills, domain, majorHint)
      if (expanded) skills = expanded
      else {
        const { lines: skillLines, tokens } = groupSkills(rawSkills)
        skills = tokens.length >= 3 ? skillLines.join('\n') : splitSkillTokens(rawSkills).join('、') || rawSkills
      }
    }
  }
  // 技能标签行里的技能项（供自我评价引用），跳过「专业基础」与分类前缀
  const skillItemTokens = skills.split('\n').filter((line) => !/^专业基础[：:]/.test(line)).flatMap((line) => line.replace(/^[^：:\n]{1,12}[：:]\s*/, '').split(/[、,，;；]+/)).map((item) => item.trim()).filter((item) => item && !looksLikeMajor(item))

  // 项目/工作经历：暂无或只有标题时按方向补写参考段落；已有描述做润色扩写；用户明确要求重写时按方向重新生成
  const projectsRaw = expandExperienceText(polishExperience(refill.has('projectsRaw') ? '' : info.projectsRaw), 'project', domain)
  const workRaw = expandExperienceText(polishExperience(refill.has('workRaw') ? '' : info.workRaw), 'work', domain)

  // 自我评价：融合原话、意向与技能，扩写成完整段落；要求重写时按方向生成完整参考段落
  let selfEval = expandSelfEvalText(refill.has('selfEval') ? '' : info.selfEval, { domain, intent, skillTokens: skillItemTokens })
  if (selfEval && intent && !selfEval.includes(intent)) selfEval = `${selfEval.replace(/[。.!！]$/, '')}，求职方向为${intent}。`

  const out = {
    name: clean(info.name),
    age,
    intent,
    education,
    skills,
    projectsRaw,
    workRaw,
    selfEval,
    contactRaw: clean(info.contactRaw),
  }
  return Object.fromEntries(Object.entries(out).filter(([, value]) => value))
}

// 原始填写里被补写/扩写的字段（用于界面提示「哪些是 AI 补写的参考内容，请核对修改」）。
export function generatedResumeParts(input = {}) {
  const parts = []
  if (isEmptyish(input.projectsRaw)) parts.push('项目经历')
  if (isEmptyish(input.workRaw)) parts.push('工作或实习经历')
  if (isEmptyish(input.skills) || splitSkillTokens(String(input.skills || '').replace(/[^\n：:]+[：:]/g, '')).filter((token) => !looksLikeMajor(token)).length < 3) parts.push('专业技能')
  if (isEmptyish(input.selfEval) || String(input.selfEval || '').trim().length < 40) parts.push('自我评价')
  return parts
}

export function formatResumeFields(info = {}) {
  return RESUME_TEXT_FIELDS.map(([id, label]) => {
    const value = String(info[id] ?? '').trim()
    return `${label}：${value.includes('\n') ? `\n${value}` : value}`
  }).join('\n')
}

export const RESUME_FIELDS_TEMPLATE = formatResumeFields()

// 只保留用户原文里出现的数字，便于测试和界面核对「未编造数字」。
export function numbersIn(text) {
  return (String(text || '').match(/\d+(?:\.\d+)?%?/g) || []).sort()
}
