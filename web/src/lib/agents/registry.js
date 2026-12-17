// Agent 注册表：纯数据契约，无 React 导入，可被 node --test 直接 import。
// icon 存字符串，UI 层用 lucide 映射表渲染；系统提示词来源见各 adapter。

export const HANDOFF_TARGETS = [
  'resume-modal', 'classic-upload', 'classic-configure', 'classic-interview', 'classic-report', 'history-report',
]

export const AGENTS = [
  {
    id: 'resume', name: '简历Agent', icon: 'FileText', accent: 'accent',
    description: '生成、修改、导出简历与管理历史简历',
    skills: [
      { id: 'resume.generate', label: '生成完整简历', mode: 'handoff', target: 'resume-modal', initialPhase: 'chat', description: '按模板填写文字，选择照片，再整理并挑选版式' },
      { id: 'resume.analyze', label: '分析当前简历', mode: 'inline', exec: 'resumeAnalyze', description: '只读审阅当前简历，指出阻碍面试的问题及改进建议' },
      { id: 'resume.modify', label: 'AI 修改简历', mode: 'inline', exec: 'resumeModify', description: '对话式修改简历、换模板、控制一页并返回预览卡' },
      { id: 'resume.fromInterview', label: '根据面试结果修改简历', mode: 'inline', exec: 'resumeFromInterview', description: '结合复盘薄弱项自动优化简历并返回新版本' },
      { id: 'resume.export', label: '导出 Word/PDF', mode: 'handoff', target: 'resume-modal', initialPhase: 'history', description: '把简历导出为 Word 或 PDF' },
      { id: 'resume.history', label: '历史简历库', mode: 'handoff', target: 'resume-modal', initialPhase: 'history', description: '查看与管理历史简历' },
    ],
  },
  {
    id: 'interviewer', name: '面试官Agent 林悦', icon: 'Briefcase', accent: 'danger',
    description: '模拟面试出题、追问与作答思路提示',
    skills: [
      { id: 'interview.quick', label: '快速提问/追问练习', mode: 'inline', exec: 'interviewerQuickQuestion', description: '快速出一道面试题或针对某回答追问练习' },
      { id: 'interview.deep', label: '真实性深度追问', mode: 'inline', exec: 'interviewerDeepFollowUp', description: '针对回答中的细节和真实性做深度追问' },
      { id: 'interview.hint', label: '作答思路提示', mode: 'inline', exec: 'interviewerHint', description: '针对当前面试问题给出作答思路' },
      { id: 'interview.full', label: '完整模拟面试', mode: 'handoff', target: 'classic-configure', args: ['company', 'role', 'difficulty'], description: '开始完整模拟面试（设置公司岗位难度）' },
    ],
  },
  {
    id: 'coach', name: '复盘教练Agent', icon: 'Sparkles', accent: 'coach',
    description: '复盘练习表现、给改进建议与查看完整报告',
    skills: [
      { id: 'coach.review', label: '复盘最近练习', mode: 'inline', exec: 'coachReview', args: ['entryId'], description: '复盘最近一次练习的表现' },
      { id: 'coach.advice', label: '针对性建议问答', mode: 'inline', exec: 'coachAdvice', description: '回答面试改进建议类问题' },
      { id: 'coach.report', label: '查看完整报告', mode: 'handoff', target: 'classic-report', description: '查看完整复盘报告' },
    ],
  },
  {
    id: 'job', name: '岗位分析Agent', icon: 'Target', accent: 'neutral',
    description: '岗位匹配分析、模拟招聘官筛选与一键求职准备',
    skills: [
      { id: 'job.match', label: '岗位匹配分析', mode: 'inline', exec: 'jobMatch', description: '对照 JD 或岗位要求分析简历匹配度与差距' },
      { id: 'job.screen', label: 'AI 模拟招聘官筛选', mode: 'inline', exec: 'recruiterScreen', description: '以招聘官视角给出初筛结论、风险与追问' },
      { id: 'job.prepare', label: '一键求职准备', mode: 'inline', exec: 'prepareApplication', description: '多 Agent 协作：读取经历、分析岗位、生成针对性简历并准备面试题' },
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
  description: '通用问答、求职咨询、编程技术与职业发展',
  skills: [
    { id: 'qa.chat', label: '自由问答', mode: 'inline', exec: 'qaReply', description: '基于多轮上下文自由问答，支持 Markdown、代码块与表格' },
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
