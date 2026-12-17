// 简历文本处理：解析用户按 9 项模板填写的内容，规范化、优化，并输出为可复制文本。
// 原则：只润色表达与整理结构，保留用户提供的真实信息（数字、学校、公司、时间），不编造经历。
import { splitSkillTokens, groupSkills, normalizeEducation, normalizeIntent } from './resumeOptimize.js'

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
  // 按空行或「标题行 + 描述行」分段；只对已有描述做句式规范化，不添加新的事实或数字。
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
      return text
    })].join('\n')
  }).filter(Boolean).join('\n\n')
}

// 优化 9 项简历内容：规范字段、整理技能分组与教育背景、润色经历句式，不编造信息。
export function optimizeResumeText(input) {
  const info = input || {}
  const education = normalizeEducation(info.education || '').join('\n')
  // 用户已用「分类：技能」写法时按行保留分类，避免分组后出现「前端开发：前端开发：…」重复。
  const skillRaw = String(info.skills || '').trim()
  const groupedLines = skillRaw.split('\n').map((line) => line.trim()).filter((line) => /^[^：:\n]{1,12}[：:]\s*\S/.test(line))
  let skills = ''
  if (groupedLines.length) {
    const seenGroups = new Map()
    for (const line of groupedLines) {
      const idx = line.search(/[：:]/)
      const label = line.slice(0, idx).trim()
      const items = splitSkillTokens(line.slice(idx + 1))
      if (!items.length) continue
      seenGroups.set(label, [...new Set([...(seenGroups.get(label) || []), ...items])])
    }
    skills = [...seenGroups].map(([label, items]) => `${label}：${items.join('、')}`).join('\n')
  } else {
    const { lines: skillLines, tokens } = groupSkills(skillRaw)
    skills = skillRaw ? (tokens.length >= 3 ? skillLines.join('\n') : splitSkillTokens(skillRaw).join('、') || skillRaw) : ''
  }
  const intent = normalizeIntent(info.intent || '')
  const projectsRaw = polishExperience(info.projectsRaw)
  const workRaw = polishExperience(info.workRaw)
  let selfEval = clean(info.selfEval)
  if (selfEval && !/[。.!！]$/.test(selfEval)) selfEval += '。'
  if (selfEval && intent && !selfEval.includes(intent)) selfEval = `${selfEval}求职方向为${intent}，期待在该岗位持续成长。`
  const out = {
    name: clean(info.name),
    age: normalizeAge(info.age),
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
