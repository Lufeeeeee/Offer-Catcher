// Agent 注册表：纯数据契约，无 React 导入，可被 node --test 直接 import。
// icon 存字符串，UI 层用 lucide 映射表渲染；系统提示词来源见各 adapter。

export const HANDOFF_TARGETS = [
  'classic-upload', 'classic-configure', 'classic-interview', 'classic-report', 'history-report',
]

export const AGENTS = [
  {
    id: 'resume', name: '简历Agent', icon: 'FileText', accent: 'accent',
    description: '提供可预览挑选的简历模板库，并分析简历问题、把你填写的 9 项信息优化为更专业的简历文字',
    skills: [
      { id: 'resume.generate', label: '简历填写模板', mode: 'inline', exec: 'resumeTemplate', description: '输出 9 项简历填写模板（姓名、年龄、求职意向、教育背景、专业技能、项目经历、工作或实习经历、自我评价、联系方式），你填写后直接优化' },
      { id: 'resume.optimize', label: '优化我的简历文字', mode: 'inline', exec: 'resumeOptimizeContent', description: '把你填写的 9 项信息扩写优化为更专业、更充实的简历文字并输出，可复制到已下载的模板中' },
      { id: 'resume.expand', label: '扩写补写简历内容', mode: 'inline', exec: 'resumeExpand', description: '内容太少或没写时，按求职意向扩写项目/工作经历、补写技能与自我评价，可指定重写某一项' },
      { id: 'resume.tailor', label: '按岗位定制简历', mode: 'inline', exec: 'resumeTailor', description: '针对目标岗位调整求职意向、技能排序与经历侧重点，输出更匹配该岗位的简历文字' },
      { id: 'resume.templates', label: '简历模板库', mode: 'inline', exec: 'resumeTemplates', description: '进入模板库浏览预览 157 款简历模板（Word），挑选喜欢的版式后单独下载，简历由用户自己填写' },
      { id: 'resume.analyze', label: '分析当前简历', mode: 'inline', exec: 'resumeAnalyze', description: '只读审阅当前简历文字，指出阻碍面试的问题及改进建议' },
      { id: 'resume.modify', label: '润色提升简历文字', mode: 'inline', exec: 'resumeModify', description: '按你的要求润色、改写当前简历文字，提升表达与专业度（不替用户制作简历）' },
      { id: 'resume.quality', label: '简历质量体检', mode: 'inline', exec: 'resumeQualityCheck', description: '本地检查简历完整性、量化结果与岗位关键词，给出评分与改进项' },
      { id: 'resume.format', label: '一键排版整理', mode: 'inline', exec: 'resumeFormat', description: '规范教育背景、技能分隔与经历分段，输出整理后的简历文字' },
      { id: 'resume.intro', label: '生成面试自我介绍', mode: 'inline', exec: 'resumeIntro', description: '根据当前简历内容生成 1 分钟自我介绍与面试开场要点' },
      { id: 'resume.diff', label: '版本差异对比', mode: 'inline', exec: 'resumeVersionDiff', description: '对比当前会话最近两个简历文字版本，列出字段改动前后内容' },
      { id: 'resume.fromInterview', label: '根据面试结果优化简历', mode: 'inline', exec: 'resumeFromInterview', description: '结合复盘薄弱项优化当前简历文字并输出' },
      { id: 'resume.history', label: '我的简历', mode: 'inline', exec: 'resumeHistory', description: '查看当前会话已优化的简历文字与本机历史' },
    ],
  },
  {
    id: 'interviewer', name: '面试官Agent 林悦', icon: 'Briefcase', accent: 'danger',
    description: '模拟面试出题、追问、即时点评、准备计划与作答思路提示',
    skills: [
      { id: 'interview.quick', label: '快速提问/追问练习', mode: 'inline', exec: 'interviewerQuickQuestion', description: '快速出一道面试题或针对某回答追问练习' },
      { id: 'interview.direct', label: '直接进入主题', mode: 'inline', exec: 'interviewerDirectTopic', description: '跳过开场寒暄与自我介绍，直接围绕目标岗位、简历项目或你指定的主题提问' },
      { id: 'interview.deep', label: '真实性深度追问', mode: 'inline', exec: 'interviewerDeepFollowUp', description: '针对回答中的细节和真实性做深度追问' },
      { id: 'interview.evaluate', label: '回答即时点评', mode: 'inline', exec: 'interviewerEvaluate', description: '点评你的回答，给出得分、亮点、缺失要点与改进方向' },
      { id: 'interview.pressure', label: '压力面试追问', mode: 'inline', exec: 'interviewerPressure', description: '用地狱模式的高压追问检验回答的细节、取舍与量化证据' },
      { id: 'interview.plan', label: '面试准备计划', mode: 'inline', exec: 'interviewerPlan', description: '按目标岗位生成面试准备计划：核心职责、技能、高频问题与练习步骤' },
      { id: 'interview.hint', label: '作答思路提示', mode: 'inline', exec: 'interviewerHint', description: '针对当前面试问题给出作答思路' },
      { id: 'interview.full', label: '完整模拟面试', mode: 'handoff', target: 'classic-configure', args: ['company', 'role', 'difficulty'], description: '开始完整模拟面试（设置公司岗位难度）' },
    ],
  },
  {
    id: 'coach', name: '复盘教练Agent', icon: 'Sparkles', accent: 'coach',
    description: '复盘练习表现、改进建议、STAR 优化、薄弱项训练与进步分析',
    skills: [
      { id: 'coach.review', label: '复盘最近练习', mode: 'inline', exec: 'coachReview', args: ['entryId'], description: '复盘最近一次练习的表现' },
      { id: 'coach.advice', label: '针对性建议问答', mode: 'inline', exec: 'coachAdvice', description: '回答面试改进建议类问题' },
      { id: 'coach.star', label: 'STAR 回答优化', mode: 'inline', exec: 'coachStar', description: '把回答按情境、任务、行动、结果重新组织，标出需要补充的要点' },
      { id: 'coach.weakness', label: '薄弱项专项训练', mode: 'inline', exec: 'coachWeakness', description: '汇总历史薄弱项，给出针对性训练动作与练习题' },
      { id: 'coach.trend', label: '练习进步分析', mode: 'inline', exec: 'coachTrend', description: '对比最近两场练习的五维评分、轮数与重练情况，查看进步趋势' },
      { id: 'coach.report', label: '查看完整报告', mode: 'handoff', target: 'classic-report', description: '查看完整复盘报告' },
    ],
  },
  {
    id: 'job', name: '岗位分析Agent', icon: 'Target', accent: 'neutral',
    description: 'JD 解析、岗位匹配、能力差距、招聘官筛选与一键求职准备',
    skills: [
      { id: 'job.match', label: '岗位匹配分析', mode: 'inline', exec: 'jobMatch', description: '对照 JD 或岗位要求分析简历匹配度与差距' },
      { id: 'job.jd', label: 'JD 岗位解析', mode: 'inline', exec: 'jobParseJd', description: '解析岗位 JD，提取岗位要求、核心职责、技能与面试考察点' },
      { id: 'job.gap', label: '能力差距与提升计划', mode: 'inline', exec: 'jobGap', description: '对照目标岗位列出待补齐能力，并生成四周提升计划' },
      { id: 'job.greeting', label: '求职打招呼语', mode: 'inline', exec: 'jobGreeting', description: '根据简历与目标岗位生成简短版和正式版求职打招呼语' },
      { id: 'job.screen', label: 'AI 模拟招聘官筛选', mode: 'inline', exec: 'recruiterScreen', description: '以招聘官视角给出初筛结论、风险与追问' },
      { id: 'job.prepare', label: '一键求职准备', mode: 'inline', exec: 'prepareApplication', description: '多 Agent 协作：读取经历、分析岗位匹配度、诊断简历问题并输出优化后的文字、准备面试题' },
    ],
  },
  {
    id: 'basic', name: '基础识别Agent', icon: 'MessageCircle', accent: 'accent',
    description: '回答常见问题，澄清不明确的请求',
    skills: [
      { id: 'basic.reply', label: '基础问答', mode: 'inline', exec: 'basicReply', description: '使用指引、求职常识和通用练习建议' },
    ],
  },
  {
    id: 'router', name: '调度Agent', icon: 'Workflow', accent: 'neutral',
    description: '识别请求并自动分配技能',
    skills: [],
  },
]

// AI 问答是独立自由对话模式：不加入 AGENTS 调度提示词，但复用同一套技能执行与消息展示。
export const QA_AGENT = {
  id: 'qa', name: 'AI 问答', icon: 'MessageCircle', accent: 'accent',
  description: '通用问答、求职咨询、编程技术、职业发展与附件总结',
  skills: [
    { id: 'qa.chat', label: '自由问答', mode: 'inline', exec: 'qaReply', description: '基于多轮上下文自由问答，支持 Markdown、代码块与表格' },
    { id: 'qa.code', label: '编程与技术解答', mode: 'inline', exec: 'qaCode', description: '解释代码、排查报错、给出实现方案与复杂度分析' },
    { id: 'qa.career', label: '职业规划咨询', mode: 'inline', exec: 'qaCareer', description: '结合求职目标给出职业发展路径、阶段计划与选择建议' },
    { id: 'qa.summarize', label: '附件内容总结', mode: 'inline', exec: 'qaSummarize', description: '总结上传的 PDF / Word / TXT 附件，提取要点、关键信息与待办' },
  ],
}

const AGENT_MAP = new Map([...AGENTS, QA_AGENT].map((agent) => [agent.id, agent]))
const DEFAULT_SKILL = { resume: 'resume.modify', interviewer: 'interview.quick', coach: 'coach.review', job: 'job.match', basic: 'basic.reply', qa: 'qa.chat' }

export function getAgent(id) {
  return AGENT_MAP.get(id) || null
}

// 校验技能归属：skillId 必须属于所选 agentId，非法返回 null（路由不信任 LLM 的跨 agent 组合）。
export function getSkill(agentId, skillId) {
  const agent = getAgent(agentId)
  if (!agent) return null
  return agent.skills.find((skill) => skill.id === skillId) || null
}

// 手选技能不经过模型。题卡 id 只认顶层的显式选择，不接收外部的 args、mode 或转交目标。
export function resolveExplicitRoute(selection) {
  const { agentId, skillId, questionId } = selection || {}
  const skill = getSkill(agentId, skillId)
  if (!skill) return null
  const acceptsQuestion = skill.id === 'interview.quick' || skill.id === 'interview.hint'
  const args = acceptsQuestion && typeof questionId === 'string' && questionId.trim()
    ? { questionId: questionId.trim() } : {}
  return { ok: true, agentId, skillId: skill.id, mode: skill.mode, reason: '手动指定技能', skill, args }
}

export function defaultSkillFor(agentId) {
  const skillId = DEFAULT_SKILL[agentId]
  return skillId ? getSkill(agentId, skillId) : null
}

export function registryPromptFragment(skillIds = AGENTS.flatMap((agent) => agent.skills.map((skill) => skill.id))) {
  return JSON.stringify(AGENTS.map((agent) => ({
    id: agent.id,
    name: agent.name,
    skills: agent.skills.filter((skill) => skillIds.includes(skill.id)).map((skill) => ({ id: skill.id, label: skill.label, mode: skill.mode, description: skill.description })),
  })).filter((agent) => agent.skills.length > 0))
}
