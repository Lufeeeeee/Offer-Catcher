// 工作台模式与欢迎页配置：纯数据，无 React 依赖，可被 node --test 直接导入。
// 统一模式：null / 'auto' / 'qa' 均由调度器识别意图并分派到专业 Agent 或通用 AI 问答。
// 其余 mode 仅用于旧会话兼容与输入框里的手动指定。

export const AUTO_MODE = 'auto'

export const MODE_ORDER = ['auto', 'resume', 'interviewer', 'coach', 'job']

export const MODE_CONFIG = {
  auto: {
    id: 'auto',
    label: '自动调度',
    shortLabel: '自动调度',
    icon: 'Zap',
    title: '你好，我是 Offer Catcher',
    subtitle: '从一份简历开始，陪你拿到理想 Offer',
  },
  qa: {
    id: 'qa',
    label: 'AI 问答',
    shortLabel: 'AI 问答',
    icon: 'Sparkles',
    title: 'AI 问答',
    subtitle: '简历、面试、复盘、岗位分析与通用问答，由 AI 自动识别意图并分派',
  },
  resume: {
    id: 'resume',
    label: '简历助手',
    shortLabel: '简历助手',
    icon: 'FileText',
    title: '简历助手 Agent',
    subtitle: '预览挑选简历模板自己填写，我帮你分析问题、优化简历文字',
  },
  interviewer: {
    id: 'interviewer',
    label: '模拟面试',
    shortLabel: '模拟面试',
    icon: 'Briefcase',
    title: '模拟面试 Agent',
    subtitle: '选择岗位，和林悦练一场真实的面试',
  },
  coach: {
    id: 'coach',
    label: '面试复盘',
    shortLabel: '面试复盘',
    icon: 'BarChart3',
    title: '面试复盘 Agent',
    subtitle: '回看你的回答，找出最值得提升的方向',
  },
  job: {
    id: 'job',
    label: '岗位分析',
    shortLabel: '岗位分析',
    icon: 'Target',
    title: '岗位分析 Agent',
    subtitle: '粘贴岗位 JD，看看你的匹配度与差距',
  },
}

export const MODE_ACTIONS = {
  auto: [],
  // AI 问答是统一入口：专业 Agent 与通用问答都在这里，由 AI 调度按意图分派。
  qa: [
    { id: 'qa-resume', tone: 'resume', label: '简历助手', description: '预览挑选模板、扩写优化简历文字', icon: 'FileText', action: 'ask', prompt: '生成简历模板' },
    { id: 'qa-interview', tone: 'interviewer', label: '模拟面试', description: '开始真实面试', icon: 'Briefcase', action: 'ask', prompt: '开始模拟面试' },
    { id: 'qa-job', tone: 'job', label: '岗位分析', description: '分析岗位要求与匹配度', icon: 'Target', action: 'ask', prompt: '帮我分析岗位匹配度' },
    { id: 'qa-coach', tone: 'coach', label: '面试复盘', description: '找出提升方向', icon: 'BarChart3', action: 'ask', prompt: '复盘最近练习' },
    { id: 'qa-code', tone: 'qa', label: '编程与技术', description: '解释概念、排查代码问题', icon: 'Code2', action: 'ask', prompt: '请用通俗的语言解释闭包，并给一个 JavaScript 示例。' },
    { id: 'qa-career', tone: 'qa', label: '求职咨询', description: '面试准备与职业发展', icon: 'Compass', action: 'ask', prompt: '如何准备技术面试？' },
  ],
  // 以下为旧会话兼容的欢迎操作，不再出现在左侧导航。
  resume: [
    { id: 'resume-template', label: '简历填写模板', description: '输出 9 项模板，填写后优化成专业文字', icon: 'FilePlus2', action: 'ask', prompt: '生成简历模板' },
    { id: 'resume-library', label: '简历模板库', description: '预览挑选 Word 模板，下载后自己填写', icon: 'LayoutTemplate', action: 'ask', prompt: '简历模板库' },
    { id: 'resume-optimize', label: '优化简历文字', description: '把填写的内容扩写润色成专业简历文字', icon: 'Wand2', action: 'ask', prompt: '优化我的简历文字' },
    { id: 'resume-expand', label: '扩写补写内容', description: '内容太少或没写，按求职意向补写经历与技能', icon: 'PenLine', action: 'ask', prompt: '帮我补写项目经历' },
    { id: 'resume-tailor', label: '按岗位定制', description: '针对目标岗位调整意向、技能与经历侧重点', icon: 'Target', action: 'ask', prompt: '按目标岗位定制我的简历' },
    { id: 'resume-analyze', label: '简历诊断', description: '检查简历问题与改进方向', icon: 'FileSearch', action: 'resume-analyze', prompt: '分析我的简历' },
  ],
  interviewer: [
    { id: 'interview-full', label: '开始完整面试', description: '选择岗位与难度，进入语音模拟面试', icon: 'MessageSquareText', action: 'interview-full' },
    { id: 'interview-quick', label: '快速练一道题', description: '先来一道高频题热身', icon: 'Zap', action: 'send', prompt: '请出一道面试题', selection: { agentId: 'interviewer', skillId: 'interview.quick' } },
    { id: 'interview-direct', label: '直接进入主题', description: '跳过自我介绍，直接围绕项目与岗位提问', icon: 'FastForward', action: 'ask', prompt: '直接进入主题，开始面试' },
    { id: 'interview-hell', label: '压力面试', description: '地狱模式，连续追问施压', icon: 'Flame', action: 'interview-hell' },
    { id: 'interview-deep', label: '真实性深度追问', description: '针对回答核实细节与个人贡献', icon: 'ShieldCheck', action: 'send', prompt: '请针对我的回答做真实性深度追问', selection: { agentId: 'interviewer', skillId: 'interview.deep' } },
  ],
  coach: [
    { id: 'coach-review', label: '复盘最近练习', description: '回看最近一场面试的表现', icon: 'NotebookPen', action: 'send', prompt: '复盘最近练习', selection: { agentId: 'coach', skillId: 'coach.review' } },
    { id: 'coach-advice', label: '薄弱项训练', description: '找出需要加强的回答并给建议', icon: 'Lightbulb', action: 'send', prompt: '根据上次面试给我改进建议', selection: { agentId: 'coach', skillId: 'coach.advice' } },
    { id: 'coach-report', label: '查看完整报告', description: '打开评分、原题与重练', icon: 'FileText', action: 'send', prompt: '查看完整报告', selection: { agentId: 'coach', skillId: 'coach.report' } },
    { id: 'coach-history', label: '全部练习记录', description: '查看历史面试与复盘报告', icon: 'History', action: 'open-practice-history' },
  ],
  job: [
    { id: 'job-match', label: '岗位匹配分析', description: '对照 JD 分析匹配度与差距', icon: 'Target', action: 'send', prompt: '帮我分析岗位匹配度', selection: { agentId: 'job', skillId: 'job.match' } },
    { id: 'job-screen', label: '模拟招聘官筛选', description: '以 HR 视角看简历能否通过初筛', icon: 'ShieldCheck', action: 'send', prompt: '模拟招聘官筛选我的简历', selection: { agentId: 'job', skillId: 'job.screen' } },
    { id: 'job-prepare', label: '一键求职准备', description: '分析岗位、诊断简历并准备面试题', icon: 'Sparkles', action: 'send', prompt: '帮我做一键求职准备', selection: { agentId: 'job', skillId: 'job.prepare' } },
  ],
}

export const PERSONAL_ITEMS = [
  { id: 'resumes', label: '简历模板库', icon: 'FolderOpen' },
  { id: 'practice', label: '练习记录', icon: 'Clock3' },
  { id: 'memory', label: '长期记忆', icon: 'Brain' },
]

export const AGENT_DISPLAY_NAMES = {
  resume: '简历助手',
  interviewer: '模拟面试官 林悦',
  coach: '面试复盘教练',
  job: '岗位分析助手',
  basic: 'Offer Catcher',
  router: 'AI 调度',
  qa: 'AI 问答',
}

export function normalizeMode(mode) {
  if (!mode || mode === AUTO_MODE) return null
  return MODE_CONFIG[mode] ? mode : null
}

// 统一调度模式：AI 问答入口及未指定模式的会话，均由 AI 调度识别意图后分派。
export function isUnifiedMode(mode) {
  const key = normalizeMode(mode)
  return !key || key === 'qa'
}

// 未指定模式的新会话直接展示 AI 问答欢迎界面。
export function modeConfig(mode) {
  return MODE_CONFIG[normalizeMode(mode) || 'qa']
}

export function modeTitle(mode) {
  const key = normalizeMode(mode)
  if (!key) return '新建对话'
  return MODE_CONFIG[key]?.label || '新建对话'
}

export function isForcedAgent(mode) {
  const key = normalizeMode(mode)
  return !!key && key !== 'qa'
}

export function agentDisplayName(agentId) {
  return AGENT_DISPLAY_NAMES[agentId] || 'Offer Catcher'
}

export function welcomeActions(mode) {
  return MODE_ACTIONS[normalizeMode(mode) || 'qa'] || []
}

// 只上传附件、未填写文字时使用的默认指令，按当前模式选择对应 Agent 的默认动作。
export function defaultAttachmentPrompt(mode) {
  switch (normalizeMode(mode)) {
    case 'resume': return '分析我的简历'
    case 'interviewer': return '请出一道面试题'
    case 'coach': return '复盘最近练习'
    case 'job': return '帮我分析岗位匹配度'
    case 'qa': return '请阅读并总结附件内容。'
    default: return '请阅读并总结这份附件内容。'
  }
}

// 输入框里显示的模型标签，和模型选择菜单保持一致。
export function modelLabel(effectiveSettings, aiSettings) {
  if (effectiveSettings?.provider === 'shared') return '共享远程模型'
  if (aiSettings?.provider === 'custom' && aiSettings.model) return aiSettings.model
  return '本地模式'
}
