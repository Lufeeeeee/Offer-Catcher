import { chatRemote, isRemoteReady } from '../ai.js'
import { DIFFICULTIES } from '../engine.js'
import { isResumeIntakeMessage } from '../resumeAgent.js'
import { recognizeBasicTopic } from './basicAdapter.js'
import { AGENTS, getSkill, registryPromptFragment, resolveExplicitRoute } from './registry.js'

const localSkills = [
  ['resume.generate', /(?:生成|制作|新建|起草|写一份|做一份|从头写).{0,12}简历|简历.{0,6}(?:生成|制作|从头写)/],
  ['resume.analyze', /(?:分析|审阅|检查|评估).{0,12}简历|(?:看一下|看看).{0,5}(?:我的?|当前|这份|这个)简历|简历.{0,12}(?:分析|审阅|检查|能.{0,3}面试|哪里.{0,4}改)|(?:能不能|可以|能否).{0,10}(?:用|拿).{0,8}简历.{0,6}面试/],
  ['resume.modify', /(?:修改|润色|优化|改一改|改一下|改改).{0,12}(?:简历|项目经历|实习经历|工作经历)|(?:把|将).{0,4}(?:求职意向|姓名|教育背景|联系方式|技能|项目经历|工作经历).{0,20}(?:改为|改成|更新为|修改为)/],
  ['resume.export', /导出.{0,10}(?:简历|Word|PDF)|简历.{0,8}(?:导出|转成\s*(?:Word|PDF))|^(?:导出|下载).{0,6}(?:Word|PDF)$/i],
  ['resume.history', /(?:历史简历|以前的简历|简历库|选.{0,4}简历模板)/],
  ['interview.full', /(?:开始|继续|进入|来一场|安排一场|模拟一次).{0,14}(?:面试|面试练习)|(?:完整|一场).{0,4}模拟面试|(?:准备|开始)模拟面试|(?:根据|照着|按).{0,10}简历.{0,6}(?:面试|提问|考我)|(?:面试我|考考我)/],
  ['interview.quick', /(?:出|问|来|给|练).{0,4}(?:一|几|1)?道.{0,4}(?:面试题|题(?:[。！!？?\s]|$))|(?:快速提问|出题练习)/],
]
const fromInterviewResume = /(?:根据|结合).{0,12}(?:面试|复盘|练习).{0,12}(?:结果|表现|反馈)?(?:[，,\s]{0,3})?(?:修改|优化|更新|改写|调整|改).{0,4}简历|(?:面试|复盘).{0,10}(?:结果|反馈)?.{0,8}(?:改|优化|更新).{0,4}简历/
const jobPrepare = /(?:我要|我想|我准备|打算).{0,4}应聘|应聘.{0,24}(?:帮我)?准备|帮我准备.{0,8}(?:应聘|求职)|一键求职准备|求职材料准备/
const jobScreen = /(?:模拟|扮演|作为).{0,6}(?:招聘官|HR|面试官).{0,6}(?:筛选|视角|看)|招聘官.{0,6}(?:筛选|视角|怎么看)|HR.{0,6}(?:筛选|视角|怎么看)|(?:会不会|能否|能)被筛掉|简历筛选/
const jobMatch = /(?:我)?(?:适合|匹配|符合).{0,8}(?:这个|该|这份|岗位|职位)|(?:岗位|职位).{0,6}(?:匹配|分析)|匹配度|(?:分析|看看|评估).{0,6}(?:这个|该|这份)?(?:岗位|职位)/
const deepFollow = /深度追问|真实性(?:追问|核实|深度)|追问.{0,4}(?:细节|真实性)|再深入问|深入追问/
const badAnswers = /(?:刚才|刚刚|上一轮|哪几|哪些|哪个).{0,10}(?:回答|问题|表现).{0,8}(?:不好|有问题|不足|欠缺|欠佳)|(?:回答|表现).{0,6}(?:哪里|哪些|有什么).{0,4}(?:不好|问题|不足|欠缺)/
const interviewHint = /(?:这|那|当前|刚才这|上)一?题.{0,8}(?:怎么答|如何答|怎么回答|怎么思考|给点提示)|(?:给|要|来).{0,6}(?:作答思路|回答思路|提示)|^提示[。！!？?\s]*$/
const followUp = /(?:追问我|继续追问|追问这道题|给我.{0,3}追问|根据.{0,12}回答.{0,8}追问|^追问[。！!？?\s]*$)/
const coachReport = /(?:复盘报告|面试报告|练习报告|完整报告)|^(?:查看|打开|看)报告[。！!？?\s]*$/
const coachReview = /(?:复盘|总结|点评).{0,14}(?:面试|练习|表现|回答)|(?:面试|练习|回答).{0,10}(?:复盘|点评)|^(?:请|帮我)?复盘(?:一下|吧)?[。！!？?\s]*$/
const coachAdvice = /(?:结合|根据|针对|基于).{0,16}(?:练习|面试|回答).{0,18}(?:建议|怎么改进|如何改进|怎么提升)|(?:这次|上次|最近一次).{0,8}(?:练习|面试).{0,15}(?:改进建议|怎么改进|如何改进)/
const latestPractice = /最近(?:一次|一场|的)?\s*(?:的)?(?:练习|面试)|(?:上次|上一场|上一次).{0,5}(?:练习|面试)|(?:复盘|报告).{0,4}(?:最近一次|上次|上一场)(?:[。！!？?\s]|$)/
const currentPractice = /(?:这次|本次|当前|刚刚|刚才|刚结束).{0,4}(?:练习|面试)/
const chooseInterview = /^(?:(?:我)?想|我准备|我想要|我要|我打算|想要)?(?:先)?(?:练习(?:一下)?面试|练面试|做(?:一?次)?模拟面试|模拟面试)[。！!？?\s]*$/
const negation = /(?:不要|不用|别|不需要|不想|放弃|取消).{0,6}(?:复盘|审阅|分析|检查|修改|改写|生成|出题|追问|模拟面试|导出)/

function skillRoute(skillId, reason, args = {}) {
  const topic = skillId.split('.')[0]
  const agentId = topic === 'interview' ? 'interviewer' : topic
  const skill = getSkill(agentId, skillId)
  return { ok: true, agentId, skillId, mode: skill.mode, reason, args, skill }
}

const basicRoute = (topic = 'clarify') => skillRoute('basic.reply', '交由基础识别', { topic })

function explicitInterviewArgs(message) {
  const keys = { 公司: 'company', 岗位: 'role', 难度: 'difficulty' }
  const args = {}
  for (const [, label, value] of message.matchAll(/(公司|岗位|难度)\s*[：:]\s*([^，,；;。\r\n]+)/g)) {
    const clean = value.trim().slice(0, 160)
    if (clean) args[keys[label]] = clean
  }
  if (args.difficulty) {
    const difficulty = DIFFICULTIES.find(({ id, short, label }) => [id, short, label].includes(args.difficulty))
    if (difficulty) args.difficulty = difficulty.id
    else delete args.difficulty
  }
  return args
}

function classifyLocally(message, context) {
  if (isResumeIntakeMessage(message)) return skillRoute('resume.generate', '识别到简历填写材料')
  const topic = recognizeBasicTopic(message)
  if (topic) return basicRoute(topic)
  if (negation.test(message)) return basicRoute()

  if (fromInterviewResume.test(message)) return skillRoute('resume.fromInterview', '识别到结合复盘优化简历')
  if (jobPrepare.test(message)) return skillRoute('job.prepare', '识别到一键求职准备')
  if (jobScreen.test(message)) return skillRoute('job.screen', '识别到模拟招聘官筛选')
  if (jobMatch.test(message)) return skillRoute('job.match', '识别到岗位匹配分析')
  if (deepFollow.test(message)) return skillRoute('interview.deep', '识别到真实性深度追问')

  const matches = localSkills.filter(([, pattern]) => pattern.test(message)).map(([skillId]) => skillId)
  if (context.hasNewResume && /^(?:帮我|请)?(?:看看|看一下|分析一下|检查一下|读一下)(?:吧)?[。！!？?\s]*$/.test(message)) matches.push('resume.analyze')
  if (interviewHint.test(message)) matches.push('interview.hint')
  if (followUp.test(message)) matches.push('followup')
  if (badAnswers.test(message) && !matches.includes('coach.review')) matches.push('coach.review')
  if (coachReport.test(message)) matches.push('coach.report')
  else if (coachAdvice.test(message)) matches.push('coach.advice')
  else if (coachReview.test(message)) matches.push('coach.review')

  const [skillId] = matches
  if (matches.length > 1) return basicRoute()
  if (skillId === 'followup') return basicRoute(context.hasQuestion ? 'followup' : 'no-question')
  if (skillId === 'interview.hint' && !context.hasQuestion) return basicRoute('no-question')
  if (skillId?.startsWith('coach.')) {
    const aboutRecentTurn = badAnswers.test(message)
    const useCurrent = currentPractice.test(message)
    const entryId = latestPractice.test(message) && !currentPractice.test(message)
      ? context.latestPracticeId
      : useCurrent ? context.currentPracticeId
        : aboutRecentTurn ? (context.currentPracticeId || context.latestPracticeId) : undefined
    if (!entryId) return basicRoute(context.latestPracticeId ? 'choose-practice' : 'no-practice')
    return skillRoute(skillId, '匹配已保存的练习', { entryId })
  }
  if (skillId) return skillRoute(skillId, '识别到明确的任务', skillId === 'interview.full' ? explicitInterviewArgs(message) : {})
  if (chooseInterview.test(message)) return basicRoute('choose-interview')
  return null
}

function supplementalSkills(message) {
  // 远程猜测只能建议用户确认的入口，不能触发读取材料、改写简历或读取练习记录。
  if (message.length > 200 || /[\r\n]/.test(message)) return []
  if (/简历/.test(message) && !/面试/.test(message)) return ['resume.generate', 'resume.export', 'resume.history']
  if (/面试/.test(message) && !/简历|复盘|报告|回答|建议|提示|问答|追问|点评|怎么|如何/.test(message)) return ['interview.full']
  return []
}

// 统一模式（AI 问答 / 自动调度）：允许 AI 调度器在全部专业 Agent 与通用问答之间选择。
function unifiedSkills() {
  return [...new Set(AGENTS.flatMap((agent) => agent.skills.map((skill) => skill.id)))]
}

const qaRoute = () => skillRoute('qa.chat', '交由 AI 问答', {})

function parseSupplement(text, allowed, unified = false) {
  let parsed
  try { parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) } catch { return null }
  if (parsed?.agentId === 'qa' && parsed?.skillId === 'qa.chat') return unified ? qaRoute() : null
  if (parsed?.skillId === 'basic.reply' && parsed.agentId === 'basic') return unified ? qaRoute() : basicRoute()
  if (!allowed.includes(parsed?.skillId)) return null
  const skill = getSkill(parsed.agentId, parsed.skillId)
  if (!skill) return null
  const args = {}
  for (const key of skill.args || []) {
    const value = parsed.args?.[key]
    if (typeof value === 'string' && value.trim()) args[key] = value.trim().slice(0, 160)
  }
  return skillRoute(skill.id, '建议一个可确认的入口', args)
}

// 专业 Agent 会话内按消息选择该 Agent 的技能；不跨 Agent、不经过远程路由。
export function resolveAgentSelection(agentId, message = '', context = {}) {
  const text = String(message || '').trim()
  const pick = (skillId) => getSkill(agentId, skillId) ? { agentId, skillId } : null
  if (agentId === 'qa') return pick('qa.chat')
  if (agentId === 'resume') {
    if (fromInterviewResume.test(text)) return pick('resume.fromInterview')
    if (/(?:分析|审阅|检查|评估|诊断).{0,12}简历|(?:看一下|看看|检查).{0,5}(?:我的?|当前|这份|这个)简历|简历.{0,12}(?:分析|诊断|检查)/.test(text)) return pick('resume.analyze')
    if (context.hasNewResume && /^(?:帮我|请)?(?:看看|看一下|分析一下|检查一下|读一下)(?:吧)?[。！!？?\s]*$/.test(text)) return pick('resume.analyze')
    if (/(?:生成|制作|新建|起草|写一份|做一份|从头写).{0,12}简历|简历.{0,6}(?:生成|制作|从头写)|^从零制作/.test(text)) return pick('resume.generate')
    if (/(?:导出|下载).{0,10}(?:简历|Word|PDF)|简历.{0,8}(?:导出|转成\s*(?:Word|PDF))/i.test(text)) return pick('resume.export')
    if (/(?:历史简历|以前的简历|简历库|选.{0,4}简历模板)/.test(text)) return pick('resume.history')
    return pick('resume.modify')
  }
  if (agentId === 'interviewer') {
    if (deepFollow.test(text)) return pick('interview.deep')
    if (interviewHint.test(text)) return pick('interview.hint')
    if (/(?:开始|继续|进入|来一场|安排一场|模拟一次).{0,14}(?:面试|面试练习)|(?:完整|一场).{0,4}模拟面试|(?:准备|开始)模拟面试|(?:面试我|考考我)/.test(text)) return pick('interview.full')
    return pick('interview.quick')
  }
  if (agentId === 'coach') {
    if (coachReport.test(text)) return pick('coach.report')
    if (coachAdvice.test(text)) return pick('coach.advice')
    return pick('coach.review')
  }
  if (agentId === 'job') {
    if (jobScreen.test(text)) return pick('job.screen')
    if (jobPrepare.test(text)) return pick('job.prepare')
    return pick('job.match')
  }
  return null
}

export async function routeMessage({ message, selection, context = {}, aiSettings, unified = false }) {
  if (selection) return resolveExplicitRoute(selection)
  const input = String(message || '').trim()
  const local = classifyLocally(input, context)
  if (local) return local

  const allowed = unified ? unifiedSkills() : supplementalSkills(input)
  if (!allowed.length || !isRemoteReady(aiSettings)) return unified ? qaRoute() : basicRoute()
  const skillFragment = registryPromptFragment(allowed)
  const qaFragment = unified ? '；{"id":"qa","name":"AI 问答","skills":[{"id":"qa.chat","label":"自由问答","mode":"inline","description":"通用问答、求职咨询、编程技术与职业发展"}]}' : ''
  const messages = [
    { role: 'system', content: `你是 Offer Catcher 的调度助手。只给出入口建议，不执行任务。\n技能：${skillFragment}${qaFragment}\n只有消息明确请求对应专业入口才选择该技能；普通问答、求职咨询、编程技术、职业发展或无法确认时，选 {"agentId":"qa","skillId":"qa.chat"}。不要猜最接近的专业技能。只输出 JSON：{"agentId":"...","skillId":"...","args":{}}。` },
    { role: 'user', content: input },
  ]
  try {
    const text = await chatRemote(aiSettings, messages, { temperature: 0, timeout: 5000 })
    return parseSupplement(text, allowed, unified) || (unified ? qaRoute() : basicRoute())
  } catch {
    return unified ? qaRoute() : basicRoute()
  }
}
