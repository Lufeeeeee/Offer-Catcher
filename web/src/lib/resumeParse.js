// 纯文本简历解析（无 pdfjs 依赖，可在 Node 测试与 Agent 生成路径直接复用）
import { extractSkills } from './skills.js'

const SECTION_PATTERNS = [
  { key: 'education', re: /(教育背景|教育经历|教育情况|学历背景|学历)/ },
  { key: 'skills', re: /(专业技能|核心技能|技能特长|技能清单|技能证书|技能认证|职业技能|技术栈|个人技能)/ },
  { key: 'projects', re: /(项目经历|项目经验|项目介绍|代表项目)/ },
  { key: 'work', re: /(实习经历|工作经历|实习经验|工作经验|职业经历)/ },
  { key: 'intent', re: /(求职意向|应聘岗位|目标岗位|意向岗位)/ },
  { key: 'other', re: /(自我评价|荣誉奖项|获奖情况|证书|校园经历|在校经历|校园活动|社会实践|社团|个人总结|基本信息|个人信息)/ },
]

function splitSections(text) {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const sections = { header: [] }
  let current = 'header'
  for (const line of lines) {
    const hit = SECTION_PATTERNS.find(({ re }) => re.test(line) && line.length <= 14)
    if (hit) {
      current = hit.key
      if (!sections[current]) sections[current] = []
      const rest = line.replace(/^[\s#*·•\-—【】\[\]]+/, '').replace(SECTION_PATTERNS.find((p) => p.key === current).re, '').trim()
      if (rest) sections[current].push(rest)
    } else {
      if (!sections[current]) sections[current] = []
      sections[current].push(line)
    }
  }
  return sections
}

function extractEducation(lines, fullText) {
  // 已切出教育区时直接采用其内容（院校/学历/专业/时间），不再因关键词过滤而丢失教育信息
  if (lines?.length) return lines.slice(0, 3).join('；').slice(0, 160)
  // 未识别到教育区标题时，全文扫描院校/学历信号兜底
  const hits = fullText.split('\n').filter((line) => /(大学|学院|本科|硕士|博士|研究生|学士|大专|专科|学历|学位)/.test(line) && line.length <= 80)
  if (!hits.length) return '未提及'
  return hits.slice(0, 2).join('；').slice(0, 120)
}

function extractProjects(lines) {
  if (!lines?.length) return []
  const projects = []
  let current = null
  for (const line of lines) {
    const isTitle = /项目|系统|平台|小程序|App|APP/.test(line) && line.length <= 40 && !/^[·•\-–\d]/.test(line)
    if (isTitle && (!current || current.detail.length > 10)) {
      current = { name: line.replace(/^[\s#*·•\-—\d.、]+/, '').slice(0, 40), detail: '' }
      projects.push(current)
    } else if (current) {
      current.detail += (current.detail ? ' ' : '') + line
    } else {
      current = { name: line.slice(0, 30), detail: '' }
      projects.push(current)
    }
  }
  return projects.slice(0, 4).map((p) => ({ name: p.name, detail: p.detail.slice(0, 220) }))
}

function extractWork(lines) {
  if (!lines?.length) return []
  return lines.filter((line) => /(公司|实习|任职|岗位|工程师|开发|负责)/.test(line)).slice(0, 3).map((line) => line.slice(0, 100))
}

function extractIntent(lines, fullText) {
  const pool = lines?.length ? lines : []
  for (const line of pool) {
    const cleaned = line.replace(/求职意向|应聘岗位|目标岗位|意向岗位|[:：]/g, '').trim()
    if (cleaned && cleaned.length <= 30) return cleaned
  }
  const match = fullText.match(/(?:求职意向|应聘岗位|目标岗位)[:：\s]*([^\n]{2,30})/)
  return match ? match[1].trim() : '未提及'
}

function extractName(headerLines) {
  for (const line of headerLines.slice(0, 5)) {
    const cleaned = line.replace(/[\s|·•]/g, '')
    if (/^[一-鿿]{2,4}$/.test(cleaned)) return cleaned
  }
  return '候选人'
}

// 简历文本 → 结构化摘要；缺失字段一律标记“未提及”，不补造
export function parseResume(text) {
  const rawText = text.replace(/\r/g, '').trim()
  const sections = splitSections(rawText)
  const skills = extractSkills(sections.skills, rawText)
  const projects = extractProjects(sections.projects)
  const work = extractWork(sections.work)
  const education = extractEducation(sections.education, rawText)
  const targetRole = extractIntent(sections.intent, rawText)
  return {
    name: extractName(sections.header || []),
    education,
    skills,
    projects,
    work,
    targetRole,
    rawText,
    charCount: rawText.length,
  }
}
