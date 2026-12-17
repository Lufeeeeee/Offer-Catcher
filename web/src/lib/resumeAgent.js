// 简历 Agent 核心：多行输入分段 + 面试用纯文本 + 下载文件名。
// 模板版式由 src/templates/index.json（157 款「单页简历326款」）提供；
// 预览走 templateFill（HTML），下载走 docxFill（原始 docx 手术），面试文本走 buildResumeText。

const INTAKE_FIELDS = [
  ['name', '姓名'], ['age', '年龄'], ['intent', '求职意向'], ['education', '教育背景'], ['skills', '专业技能'],
  ['projectsRaw', '项目经历'], ['workRaw', '工作或实习经历'], ['selfEval', '自我评价'], ['contactRaw', '联系方式'],
]
const FIELD_BY_LABEL = new Map([...INTAKE_FIELDS.map(([key, label]) => [label, key]),
  ['目标岗位', 'intent'], ['技能', 'skills'], ['工作经历', 'workRaw'], ['实习经历', 'workRaw']])
const fieldAt = (line) => {
  const match = /^\s*([^：:\n]{1,28}?)(?:[（(](?:可选|选填|必填)[）)])?\s*[：:]\s*(.*)$/.exec(line)
  const key = match && FIELD_BY_LABEL.get(match[1].trim())
  return key ? { key, value: match[2] } : null
}
export const RESUME_INTAKE_LIMIT = 4000
export function formatResumeIntake(info = {}) {
  return INTAKE_FIELDS.map(([key, label]) => {
    const value = String(info[key] ?? (key === 'contactRaw' ? [info.phone, info.email].filter(Boolean).join(' · ') : ''))
    return `${label}：${value.includes('\n') ? '\n' : ''}${value}`
  }).join('\n')
}
export const RESUME_INTAKE_TEMPLATE = formatResumeIntake()

export function isResumeIntakeMessage(text) {
  const keys = new Set(text.split(/\r?\n/).map((line) => fieldAt(line)?.key).filter(Boolean))
  return keys.size >= 3 || (keys.has('name') && keys.has('intent'))
}

export function normalizeResumeAge(value) {
  const trimmed = String(value ?? '').trim().replace(/\s*岁$/, '')
  return /^\d{1,3}$/.test(trimmed) && Number(trimmed) > 0 && Number(trimmed) <= 120 ? String(Number(trimmed)) : ''
}

export function parseResumeIntake(text, { requireIntent = true } = {}) {
  if (text.length > RESUME_INTAKE_LIMIT) return { error: `请把填写内容精简至 ${RESUME_INTAKE_LIMIT} 字以内。` }
  const fields = new Map()
  let key
  for (const line of text.split(/\r?\n/)) {
    const field = fieldAt(line)
    if (field) {
      key = field.key
      if (fields.has(key)) return { error: `「${INTAKE_FIELDS.find(([id]) => id === key)[1]}」出现了两次，请把同一项合在一起。` }
      fields.set(key, [field.value])
    } else if (key) fields.get(key).push(line)
  }
  const info = Object.fromEntries(INTAKE_FIELDS.map(([id]) => [id, (fields.get(id) || []).join('\n').trim()]))
  if (!info.name || (requireIntent && !info.intent)) {
    const missing = [!info.name && '姓名', requireIntent && !info.intent && '求职意向'].filter(Boolean)
    return { error: `请在模板中补充${missing.join('和')}。其余项目可以留空。` }
  }
  if (info.age && !normalizeResumeAge(info.age)) return { error: '年龄请填写 1–120 之间的整数，例如 23；不想填写也可以留空。' }
  info.age = normalizeResumeAge(info.age)
  return { info }
}

// 多行输入按空行分段：每段首行为标题（项目名 · 角色 / 公司 · 岗位），其余为描述
export function splitBlocks(raw) {
  return String(raw || '')
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [title, ...rest] = block.split('\n')
      return { title: title.trim(), detail: rest.map((line) => line.trim()).filter(Boolean).join('\n') }
    })
}

// 生成与 SAMPLE_RESUME_TEXT 同构的纯文本：parseResume 可直接切区提取，用于应用内面试
export function buildResumeText(info) {
  const projects = splitBlocks(info.projectsRaw)
  const work = splitBlocks(info.workRaw)
  const parts = [
    (info.name || '').trim() || '候选人',
    `求职意向：${(info.intent || '').trim() || '未提及'}`,
    '',
    '教育背景',
    (info.education || '').trim() || '未提及',
    '',
    '专业技能',
    (info.skills || '').trim() || '未提及',
  ]
  if (projects.length) {
    parts.push('', '项目经历')
    for (const p of projects) parts.push(p.title, p.detail)
  }
  if (work.length) {
    parts.push('', '实习经历')
    for (const w of work) parts.push(w.title, w.detail)
  }
  if ((info.selfEval || '').trim()) parts.push('', '自我评价', info.selfEval.trim())
  return parts.filter((line) => line !== undefined).join('\n')
}

export function agentFileName(info) {
  return `${(info.name || '候选人').trim()}_${(info.intent || '简历').trim()}_Agent简历.docx`
}