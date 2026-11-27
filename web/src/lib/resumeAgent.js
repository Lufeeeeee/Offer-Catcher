// 简历 Agent 核心：多行输入分段 + 面试用纯文本 + 下载文件名。
// 模板版式由 src/templates/index.json（157 款「单页简历326款」）提供；
// 预览走 templateFill（HTML），下载走 docxFill（原始 docx 手术），面试文本走 buildResumeText。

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