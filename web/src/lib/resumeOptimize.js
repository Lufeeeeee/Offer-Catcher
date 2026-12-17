// 简历内容优化器（纯函数，可单测）：把用户零散输入润色扩写为丰满、专业的简历内容。
// 原则：保留用户真实信息（数字/公司/学校/时间），不编造经历；只做语言润色、归类与合理扩写。
import { normalizeResumeAge, splitBlocks } from './resumeAgent.js'

export function organizeResumeIntake(info) {
  const organizeEntries = (text) => splitBlocks(text).map(({ title, detail }) => [
    title, ...detail.split('\n').filter(Boolean).map((line) => line.replace(/^(?:[•●▪]|[-*]\s)\s*/, '')),
  ].join('\n')).join('\n\n')
  return {
    ...info,
    intent: normalizeIntent(info.intent),
    education: normalizeEducation(info.education).join('\n'),
    skills: String(info.skills || '').replace(/[ \t]*[、，；,;]+[ \t]*/g, '、').replace(/、(?=\n|$)/g, '').trim(),
    projectsRaw: organizeEntries(info.projectsRaw),
    workRaw: organizeEntries(info.workRaw),
    selfEval: (info.selfEval || '').trim(),
    sourceFaithful: true,
  }
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// 求职意向：去掉「求职意向/应聘岗位」等前缀，只留岗位名
export function normalizeIntent(raw) {
  let s = clean(raw)
  s = s.replace(/^(求职意向|求职目标|应聘岗位|目标岗位|意向岗位|意向)[:：\s]*/g, '')
  return s.trim()
}

// 教育背景标准化：尽量整理成「学校 · 专业 · 学历 · 时间」一行；保留用户原文信息
export function normalizeEducation(raw) {
  const lines = String(raw || '').split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return []
  return lines.map((line) => {
    // 已用 ·/、/空格 分隔的尽量保留；把多余分隔统一为 ·
    const parts = line.split(/[·|]/).map((p) => p.trim()).filter(Boolean)
    if (parts.length >= 2) return parts.join(' · ')
    return line.replace(/\s{2,}/g, ' · ')
  })
}

// 技能归类：前端 / 后端 / 工具运维 / 设计办公 / 其他
const SKILL_GROUPS = [
  { label: '前端开发', re: /^(React|Vue|Angular|TypeScript|JavaScript|Next\.js|HTML|CSS|Tailwind|Webpack|Vite|小程序|Flutter|React Native|前端|网页|H5|Less|Sass|jQuery|Bootstrap|Element|Ant Design)/i },
  { label: '后端开发', re: /^(Java|Spring|SpringBoot|MyBatis|Python|Django|Flask|Go|Golang|C\+\+|C#|Rust|Node\.js|Redis|MySQL|PostgreSQL|MongoDB|Kafka|RabbitMQ|RocketMQ|Elasticsearch|微服务|分布式|高并发|限流|缓存|消息队列|SQL|Lua|gRPC|Dubbo|后端|服务器)/i },
  { label: '工具与运维', re: /^(Docker|Kubernetes|K8s|Linux|Nginx|Git|CI\/CD|Jenkins|Shell|运维|部署|测试|Jest|Selenium)/i },
  { label: '设计与办公', re: /^(Photoshop|PS|AI|Illustrator|Axure|Sketch|Figma|XD|CAD|PR|AE|Office|Excel|Word|PowerPoint|PPT|WPS|办公软件|设计|剪辑|摄影)/i },
]
export function splitSkillTokens(raw) {
  return String(raw || '')
    .split(/[、,，;；/|·\n]+/)
    .map((s) => s.replace(/^(熟练掌握|熟练|精通|掌握|了解|熟悉|具备|使用|运用|能够|可以)+/g, '').trim())
    .filter((s) => s && s.length <= 24)
}
export function groupSkills(raw) {
  const tokens = splitSkillTokens(raw)
  const buckets = new Map()
  const other = []
  for (const tok of tokens) {
    const g = SKILL_GROUPS.find((x) => x.re.test(tok))
    if (g) {
      if (!buckets.has(g.label)) buckets.set(g.label, [])
      buckets.get(g.label).push(tok)
    } else other.push(tok)
  }
  const lines = []
  for (const [label, items] of buckets) lines.push(`${label}：${items.join('、')}`)
  if (other.length) lines.push(`其他技能：${other.join('、')}`)
  return { lines, tokens }
}

// 按关键词给动宾短语补一个定性结果尾（不编造具体数字）
function resultTail(text) {
  if (/(优化|性能|加载|提速|重构)/.test(text)) return '，有效提升页面性能与运行稳定性'
  if (/(测试|单元|质量|校验|bug|缺陷)/i.test(text)) return '，保障功能质量与交付可靠性'
  if (/(设计|视觉|交互|界面|UI|UX)/i.test(text)) return '，兼顾视觉表现与交互体验'
  if (/(接口|API|服务|后端|数据|限流|缓存)/i.test(text)) return '，保障接口稳定与数据一致'
  if (/(活动|运营|推广|策划|宣传|转化)/.test(text)) return '，推动活动落地与用户转化'
  if (/(团队|协作|沟通|协调|管理|负责)/.test(text)) return '，确保任务高质量推进与落地'
  return '，确保相关工作高质量落地'
}

// 把一段描述拆成子句并润色为 2–4 条动宾 bullet（25–60 字），保留用户数字
function polishDetail(detail, title) {
  const src = clean(detail)
  if (!src) {
    // 缺描述：按标题领域生成 2 条通用职责（不编造公司/数字）
    const domain = /(前端|网页|UI|界面|React|Vue)/i.test(title) ? '前端页面与交互组件'
      : /(后端|服务|接口|Java|Python|Node)/i.test(title) ? '后端接口与业务服务'
      : /(测试|质量)/.test(title) ? '功能测试与质量保障'
      : /(运营|活动|推广|市场)/.test(title) ? '运营活动策划与执行'
      : '相关模块'
    return [
      `负责${domain}的设计与开发，按需求完成功能实现并持续迭代优化${resultTail(domain)}。`,
      `参与方案评审与问题排查，配合团队推进项目进度，保障交付质量与协作效率。`,
    ]
  }
  // 按句号/分号/换行拆子句
  const clauses = src.split(/[。；;\n]+/).map((s) => s.trim()).filter(Boolean)
  const bullets = []
  for (const c of clauses) {
    let t = c.replace(/^[，,、\s]+/, '').replace(/[，,、\s]+$/, '')
    if (!t) continue
    // 去掉「负责/参与」重复开头统一为动宾；首字母不大写中文
    if (!/^(负责|参与|主导|独立|完成|实现|设计|开发|搭建|优化|推进|组织|协助|使用|通过|根据|针对)/.test(t)) t = '负责' + t
    if (!/[。.]$/.test(t)) t += resultTail(t)
    if (t.length < 12) t += '，确保相关工作高质量落地'
    bullets.push(t.slice(0, 60))
    if (bullets.length >= 4) break
  }
  if (!bullets.length) bullets.push(`负责${clean(title)}相关工作，按需求推进实现与优化，确保高质量落地。`)
  // 不足 2 条时补一条通用协作句
  if (bullets.length < 2) bullets.push('参与需求评审与团队协作，配合推进项目进度，保障交付质量与沟通效率。')
  return bullets.slice(0, 4)
}

function polishEntries(raw) {
  return splitBlocks(raw).map((b) => ({
    title: clean(b.title),
    bullets: polishDetail(b.detail, b.title),
  }))
}

// 自我评价：融合意向 + 技能 + 用户原话，扩写为 80–120 字专业总结
export function buildSelfEval(info, skillTokens) {
  const intent = normalizeIntent(info.intent)
  const user = clean(info.selfEval)
  const skillPart = skillTokens.slice(0, 4).join('、')
  const head = intent ? `求职意向为${intent}，` : ''
  const skillSentence = skillPart ? `具备${skillPart}等扎实的专业技能，` : '具备扎实的专业基础，'
  const soft = '学习能力强、责任心突出，注重工程效率与用户体验，习惯以数据验证优化效果，善于团队协作与沟通，能快速适应新环境并独立推进任务高质量落地。'
  let text
  if (user) {
    // 保留用户原话核心，再补专业软素质
    const u = user.replace(/[。.]+$/, '')
    text = `${head}${skillSentence}${u}；${soft}`
  } else {
    text = `${head}${skillSentence}${soft}`
  }
  // 控制在 80–160 字
  if (text.length > 160) text = text.slice(0, 158) + '。'
  return [text]
}

// 可编辑简历保留用户填写的内容：不扩写成果、自评、职责或技能。
function buildSourceSections(info) {
  const lines = (text) => String(text ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const entries = (raw) => splitBlocks(raw).map(({ title, detail }) => ({ title, bullets: lines(detail) }))
  const selfEval = lines(info.selfEval)
  return {
    name: String(info.name ?? '').trim() || '候选人',
    age: normalizeResumeAge(info.age),
    intent: String(info.intent ?? '').trim(),
    education: lines(info.education),
    skills: lines(info.skills),
    skillItems: String(info.skills ?? '').split(/[、,，;；|\n]/).map((item) => item.trim()).filter(Boolean),
    projects: entries(info.projectsRaw),
    work: entries(info.workRaw),
    selfEval,
    selfEvalBrief: selfEval,
    awards: [],
    hobbies: [],
    contact: { phone: clean(info.phone), email: clean(info.email) },
  }
}

// 主入口：返回结构化分区内容，供 templateFill / docxFill 共用
export function buildSections(info) {
  if (info.sourceFaithful === true) return buildSourceSections(info)
  const name = clean(info.name) || '候选人'
  const intent = normalizeIntent(info.intent)
  const education = normalizeEducation(info.education)
  const { lines: skillLines, tokens: skillTokens } = groupSkills(info.skills)
  const projects = polishEntries(info.projectsRaw)
  const work = polishEntries(info.workRaw)
  const selfEval = buildSelfEval(info, skillTokens)
  const selfEvalBrief = clean(info.selfEval) || selfEval[0].split(/[；;]/)[0] + '。'
  return {
    name,
    age: normalizeResumeAge(info.age),
    intent,
    education,
    skills: skillLines.length ? skillLines : [clean(info.skills) || '具备岗位所需的专业技能'],
    skillItems: skillTokens.length ? skillTokens : splitSkillTokens(info.skills),
    projects,
    work,
    selfEval,
    selfEvalBrief: [selfEvalBrief],
    awards: [],
    hobbies: [],
    contact: {
      phone: clean(info.phone),
      email: clean(info.email),
    },
  }
}

// 同构扩写 info：把润色后的内容写回 raw 字段，供 buildResumeText / parseResume 复用
export function optimizeResume(info) {
  const s = buildSections(info)
  // 面试纯文本：每条经历描述合并为单行（避免 parseResume 把 bullet 误判为新项目标题）
  const entriesToRaw = (entries) => entries.map((e) => `${e.title}\n${e.bullets.join('；')}`).join('\n\n')
  return {
    ...info,
    name: s.name,
    intent: s.intent,
    education: s.education.join('\n'),
    skills: s.skills.join('\n'),
    projectsRaw: entriesToRaw(s.projects),
    workRaw: entriesToRaw(s.work),
    selfEval: s.selfEval.join('\n'),
  }
}
