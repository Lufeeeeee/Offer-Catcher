import { chatRemote, isRemoteReady } from '../ai.js'
import { DIFFICULTIES, topicFromMessage } from '../engine.js'
import { isResumeIntakeMessage } from '../resumeAgent.js'
import { parseResumeFields, countResumeFields } from '../resumeText.js'
import { recognizeBasicTopic } from './basicAdapter.js'
import { AGENTS, QA_AGENT, getSkill, registryPromptFragment, resolveExplicitRoute } from './registry.js'

const localSkills = [
  ['resume.analyze', /(?:分析|审阅|检查|评估).{0,12}简历|(?:看一下|看看).{0,5}(?:我的?|当前|这份|这个)简历|简历.{0,12}(?:分析|审阅|检查|能.{0,3}面试|哪里.{0,4}改)|(?:能不能|可以|能否).{0,10}(?:用|拿).{0,8}简历.{0,6}面试/],
  ['resume.modify', /(?:修改|润色|改一改|改一下|改改|改写|优化).{0,12}(?:简历|项目经历|实习经历|工作经历)|(?:把|将).{0,4}(?:求职意向|姓名|教育背景|联系方式|技能|项目经历|工作经历|项目|经历).{0,20}(?:改为|改成|更新为|修改为)|(?:把|将).{0,20}(?:改得|写得|修改得|润色得).{0,6}(?:专业|具体|详细|突出|简洁)/],
  ['interview.full', /(?:开始|继续|进入|来一场|安排一场|模拟一次).{0,14}(?:面试|面试练习)|(?:完整|一场).{0,4}模拟面试|(?:准备|开始)模拟面试|(?:根据|照着|按).{0,10}简历.{0,6}(?:面试|提问|考我)|(?:面试我|考考我)/],
  ['interview.quick', /(?:出|问|来|给|练).{0,4}(?:一|几|1)?道.{0,4}(?:面试题|题(?:[。！!？?\s]|$))|(?:快速提问|出题练习)/],
]
// 简历 Agent：输出 9 项填写模板 → 用户填写后优化为简历文字；模板库只提供下载，不替用户制作简历。
const resumeGenerateIntent = /(?:生成|制作|新建|起草|写一份|做一份|从头写).{0,12}简历|简历.{0,6}(?:生成|制作|从头写)|^(?:从零制作|开始制作|新建简历|制作简历|生成简历模板)[。！!？?\s]*$|(?:要|需要|给我|发我|提供|输出).{0,6}简历模板|简历填写模板|(?:怎么|如何)制作简历/
const resumeOptimizeIntent = /(?:优化|润色|改写|完善|整理).{0,12}(?:简历内容|简历文字|简历|这段经历|我的经历|项目经历|工作经历|实习经历|教育背景|自我评价|技能)|(?:帮我|请).{0,4}优化(?:一下)?(?:我的)?(?:简历|经历|内容)|(?:优化|润色)这段/
const resumeTemplatesIntent = /(?:简历)?模板库|下载.{0,6}(?:简历)?模板|(?:选择|挑选|看看|推荐|查看|有哪些|换个|换一个|换|选择).{0,6}简历模板|简历模板(?:库|推荐|选择|列表|下载)|选.{0,4}模板|换模板|换个模板|模板推荐/
const resumeHistoryIntent = /(?:历史简历|以前的简历|简历库|我的简历记录|简历记录|已保存的简历)|^(?:我的简历|查看我的简历|打开我的简历)[。！!？?\s]*$/
// 按岗位定制：明确提到目标岗位 + 定制/针对/按…优化
const resumeTailorIntent = /(?:(?:按|针对|面向|按照|根据)\s*[「“"]?[^「」“”"，,。；;\n]{2,24}?[」”"]?\s*(?:岗位|职位|方向)?\s*(?:来)?(?:定制|优化|调整|改写|修改|重写|润色).{0,6}简历|(?:定制|优化|改写|重写|润色).{0,8}简历.{0,8}(?:成|为|到|针对|面向)\s*[「“"]?[^「」“”"，,。；;\n]{2,24}?[」”"]?\s*(?:岗位|职位|方向)|简历.{0,6}按.{0,16}(?:岗位|职位).{0,4}(?:定制|优化|调整)|按岗位(?:定制|优化)简历|岗位定制简历|定制.{0,4}简历.{0,10}(?:目标岗位|岗位|职位)|(?:定制|优化|改写|重写|润色).{0,6}简历.{0,6}(?:岗位|职位)\s*[：:]\s*[^，,。；;\n]{2,24})/
// 扩写补写：字数太少/内容太少/没写/暂无/补写/重写某一项（「简历模板」中的「简历」二字不算）
const resumeExpandIntent = /(?:字数|内容|经历|自我评价|技能).{0,4}(?:太少|太短|太简单|太简略|不够|不丰富)|(?:写得太?少|写得不够|多写一点|多写点|写详细一点|写长一点|扩充一下|扩写|丰富一下|充实一下)|(?:帮我)?(?:补写|补充|补全|重写|重新写|写一段|写一份).{0,10}(?:项目经历|项目经验|工作经历|工作或实习经历|实习经历|专业技能|技能|自我评价|个人评价|经历|内容)|(?:项目经历|项目经验|工作经历|实习经历|专业技能|自我评价).{0,6}(?:没写|没有写|空着|空白|暂无|不会写|不知道怎么写|帮我写|帮我补|帮我重写)|(?:没有|没写|暂无|空着)(?:项目|实习|工作)?经历.{0,8}(?:帮我|怎么|不会|不知道)|帮我.{0,4}(?:补写|补充|补全|重写)(?:一下)?(?:我的)?简历/
const isResumeFields = (text) => {
  const value = String(text || '')
  return isResumeIntakeMessage(value) || countResumeFields(parseResumeFields(value)) >= 3 || (value.length > 30 && /(?:姓名|求职意向|教育背景|专业技能|项目经历)[：:]/.test(value))
}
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

// 新增技能意图：与现有规则互斥或更具体时优先命中。
const resumeQualityIntent = /(?:简历|简历质量).{0,6}(?:体检|打分|评分|质量检查|自检)|(?:体检|质量检查|自检).{0,6}简历/
const resumeFormatIntent = /(?:排版|格式整理|整理格式|规范格式|一键整理|规范一下|整理一下|规范).{0,8}简历|简历.{0,8}(?:排版|格式整理|一键整理|格式)|一键排版/
const resumeIntroIntent = /(?:自我介绍|面试开场).{0,8}(?:生成|写|准备|稿|怎么说|一段)|(?:生成|写|准备).{0,6}(?:自我介绍|面试开场)|自我介绍/
const resumeDiffIntent = /(?:简历)?版本.{0,6}(?:对比|差异|区别)|对比.{0,4}(?:简历)?版本|改了哪些/
const interviewEvaluateIntent = /(?:点评|评价|评估|打分|批改).{0,6}(?:我的)?(?:回答|答案)|(?:我的)?回答.{0,6}(?:点评|评价|怎么样|打几分)/
const interviewPressureIntent = /压力面试|高压面试|地狱模式|毒舌面试|压力追问/
const interviewDirectIntent = /(?:直接进入主题|直接开始(?:面试|提问|问)|跳过自我介绍|不用自我介绍|免自我介绍|直接(?:问|聊|考)我(?:项目|技术|专业|岗位)|直接(?:问|聊|考)\s*[：:]?\s*[^\n，,。；;]{2,30})/
const interviewPlanIntent = /(?:面试)?准备计划|备考计划|面试规划|怎么准备.{0,8}(?:面试|岗位)|面试.{0,6}(?:准备清单|准备步骤)/
const coachStarIntent = /STAR.{0,8}(?:优化|改写|重写|润色|整理)|(?:用|按).{0,4}STAR.{0,4}(?:优化|改写|重写|组织)|(?:优化|改写|重写).{0,6}STAR/
const coachWeaknessIntent = /薄弱项|弱项|短板.{0,6}(?:训练|练习|提升)|专项训练/
const coachTrendIntent = /进步分析|进步趋势|练习.{0,4}(?:趋势|对比|变化|进步)|(?:对比|比较).{0,6}(?:两次|最近两场).{0,4}练习/
const jobParseJdIntent = /(?:解析|分析|拆解).{0,6}(?:JD|岗位描述|职位描述|招聘要求)|JD.{0,4}(?:解析|拆解)|岗位解析/
const jobGapIntent = /(?:能力)?差距.{0,6}(?:分析|提升|计划)|提升计划|差距分析|补短板/
const jobGreetingIntent = /(?:求职)?打招呼(?:语|话)?|打招呼消息|(?:求职|应聘|投递).{0,4}开场白|开场白.{0,4}(?:求职|应聘)|(?:生成|写|帮我写|来一段).{0,6}(?:求职|应聘)?(?:开场白|打招呼)/
const qaCodeIntent = /(?:解释|讲解|分析|帮我写|写一个|写段|排查|调试|修复).{0,10}(?:代码|函数|报错|bug|算法)|代码(?:报错|错误|问题)|(?:闭包|递归|排序算法|数据结构|时间复杂度)/
const qaCareerIntent = /职业规划|职业发展|职业路径|未来.{0,4}(?:三到五年|3-5年|几年).{0,4}(?:规划|方向)|转行|(?:要不要|该不该|是否|适不适合)跳槽|跳槽.{0,6}(?:建议|选择|时机)|职业选择/
const qaSummarizeIntent = /(?:总结|摘要|概括|提炼).{0,6}(?:附件|文件|文档|这份|PDF|Word)|(?:附件|文件|文档).{0,6}(?:总结|摘要|要点)/i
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
  if (isResumeFields(message)) return skillRoute('resume.optimize', '识别到用户填写的简历模板内容')
  const topic = recognizeBasicTopic(message)
  if (topic) return basicRoute(topic)
  if (negation.test(message)) return basicRoute()

  if (fromInterviewResume.test(message)) return skillRoute('resume.fromInterview', '识别到结合复盘优化简历')
  if (resumeTailorIntent.test(message) && !resumeTemplatesIntent.test(message)) return skillRoute('resume.tailor', '识别到按岗位定制简历')
  if (jobPrepare.test(message)) return skillRoute('job.prepare', '识别到一键求职准备')
  if (jobScreen.test(message)) return skillRoute('job.screen', '识别到模拟招聘官筛选')

  // 直接进入主题：跳过自我介绍/寒暄，优先于「自我介绍」相关技能。
  if (interviewDirectIntent.test(message)) return skillRoute('interview.direct', '识别到直接进入主题', { ...(topicFromMessage(message) ? { topic: topicFromMessage(message) } : {}) })

  // 扩写补写：对当前简历要求「内容太少/补写某项/重写某项」时命中；若同时提到「模板」或只是「优化/润色简历」则交给原有分支。
  const mentionsTemplate = /模板/.test(message)
  if (resumeExpandIntent.test(message) && !mentionsTemplate && !isResumeFields(message) && !(resumeOptimizeIntent.test(message) && !/(?:补写|补充|补全|重写|重新写|没写|暂无|空着|太少|太短|扩写|写详细|多写)/.test(message))) {
    return skillRoute('resume.expand', '识别到扩写补写简历内容')
  }

  // 简历 Agent：模板 / 优化填写内容 / 模板库下载 / 我的简历。
  // 若同时包含面试等其它任务（如「生成简历，再开始模拟面试」），交给基础识别澄清，不擅自选一个执行。
  const resumeIntentHits = [
    resumeTemplatesIntent.test(message) && !resumeGenerateIntent.test(message) ? 'resume.templates' : '',
    resumeHistoryIntent.test(message) ? 'resume.history' : '',
    resumeOptimizeIntent.test(message) ? 'resume.optimize' : '',
    resumeGenerateIntent.test(message) ? 'resume.generate' : '',
  ].filter(Boolean)
  if (resumeIntentHits.length) {
    if (resumeIntentHits.length > 1 || (/(?:面试|复盘|岗位)/.test(message) && /(?:再|然后|并且|同时|以及)/.test(message))) return basicRoute()
    const [skillId] = resumeIntentHits
    const reason = { 'resume.templates': '识别到简历模板库下载', 'resume.history': '识别到我的简历', 'resume.optimize': '识别到优化简历文字', 'resume.generate': '识别到简历填写模板' }[skillId]
    return skillRoute(skillId, reason)
  }

  // 新增技能：更具体的意图优先于通用意图。
  if (resumeQualityIntent.test(message)) return skillRoute('resume.quality', '识别到简历质量体检')
  if (resumeFormatIntent.test(message)) return skillRoute('resume.format', '识别到一键排版整理')
  if (resumeDiffIntent.test(message)) return skillRoute('resume.diff', '识别到简历版本对比')
  if (resumeIntroIntent.test(message)) return skillRoute('resume.intro', '识别到生成面试自我介绍')
  if (interviewPressureIntent.test(message)) return skillRoute('interview.pressure', '识别到压力面试追问')
  if (interviewEvaluateIntent.test(message)) return skillRoute('interview.evaluate', '识别到回答即时点评')
  if (interviewPlanIntent.test(message)) return skillRoute('interview.plan', '识别到面试准备计划')
  if (coachStarIntent.test(message)) return skillRoute('coach.star', '识别到 STAR 回答优化')
  if (coachWeaknessIntent.test(message)) return skillRoute('coach.weakness', '识别到薄弱项专项训练')
  if (coachTrendIntent.test(message)) return skillRoute('coach.trend', '识别到练习进步分析')
  if (jobParseJdIntent.test(message)) return skillRoute('job.jd', '识别到 JD 岗位解析')
  if (jobGapIntent.test(message)) return skillRoute('job.gap', '识别到能力差距与提升计划')
  if (jobGreetingIntent.test(message)) return skillRoute('job.greeting', '识别到求职打招呼语')
  if (qaSummarizeIntent.test(message)) return skillRoute('qa.summarize', '识别到附件内容总结')
  if (qaCareerIntent.test(message)) return skillRoute('qa.career', '识别到职业规划咨询')
  if (qaCodeIntent.test(message)) return skillRoute('qa.code', '识别到编程与技术解答')

  if (jobMatch.test(message)) return skillRoute('job.match', '识别到岗位匹配分析')
  if (deepFollow.test(message)) return skillRoute('interview.deep', '识别到真实性深度追问')

  const matches = localSkills.filter(([, pattern]) => pattern.test(message)).map(([skillId]) => skillId)
  if (context.hasNewResume && /^(?:帮我|请)?(?:看看|看一下|分析一下|检查一下|读一下)(?:吧)?[。！!？?\s]*$/.test(message)) matches.push('resume.analyze')
  if (interviewHint.test(message)) matches.push('interview.hint')
  if (followUp.test(message)) matches.push('followup')
  // 教练技能：用户提到「报告/建议/复盘」时优先走对应技能，不因同时命中面试题类关键词而被误判为模糊请求。
  if (coachReport.test(message)) return coachRoute('coach.report', message, context)
  if (coachAdvice.test(message) && !coachReview.test(message)) return coachRoute('coach.advice', message, context)
  if (badAnswers.test(message) || coachReview.test(message)) return coachRoute('coach.review', message, context)
  if (matches.includes('interview.full')) return skillRoute('interview.full', '识别到明确的任务', explicitInterviewArgs(message))
  if (matches.length > 1) return basicRoute()
  const [skillId] = matches
  if (skillId === 'followup') return basicRoute(context.hasQuestion ? 'followup' : 'no-question')
  if (skillId === 'interview.hint' && !context.hasQuestion) return basicRoute('no-question')
  if (skillId) return skillRoute(skillId, '识别到明确的任务', {})
  if (chooseInterview.test(message)) return basicRoute('choose-interview')
  return null
}

// 教练类技能需要绑定到某一场已保存练习：最近一场 / 当前练习 / 刚答得不好的那一场。
// 「查看完整报告」在没有任何历史时也允许直接分派给教练（由教练引导去完成练习或打开练习记录）。
function coachRoute(skillId, message, context) {
  const aboutRecentTurn = badAnswers.test(message)
  const useCurrent = currentPractice.test(message)
  const entryId = latestPractice.test(message) && !currentPractice.test(message)
    ? context.latestPracticeId
    : useCurrent ? context.currentPracticeId
      : aboutRecentTurn ? (context.currentPracticeId || context.latestPracticeId) : undefined
  if (!entryId) {
    if (skillId === 'coach.report' && /^(?:查看|打开|看).{0,6}报告/.test(message)) return skillRoute('coach.report', '打开复盘报告', {})
    return basicRoute(context.latestPracticeId ? 'choose-practice' : 'no-practice')
  }
  return skillRoute(skillId, '匹配已保存的练习', { entryId })
}

function supplementalSkills(message) {
  // 远程猜测只能建议用户确认的入口，不能触发读取材料、改写简历或读取练习记录。
  if (message.length > 200 || /[\r\n]/.test(message)) return []
  if (/简历/.test(message) && !/面试/.test(message)) return ['resume.generate', 'resume.optimize', 'resume.templates', 'resume.history']
  if (/面试/.test(message) && !/简历|复盘|报告|回答|建议|提示|问答|追问|点评|怎么|如何/.test(message)) return ['interview.full']
  return []
}

// 统一模式（AI 问答 / 自动调度）：允许 AI 调度器在全部专业 Agent 与通用问答之间选择。
function unifiedSkills() {
  return [...new Set([...AGENTS, QA_AGENT].flatMap((agent) => agent.skills.map((skill) => skill.id)))]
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
    if (resumeTailorIntent.test(text) && !resumeTemplatesIntent.test(text)) return pick('resume.tailor')
    if (isResumeFields(text)) return pick('resume.optimize')
    if (resumeExpandIntent.test(text) && !/模板/.test(text)) return pick('resume.expand')
    if (resumeTemplatesIntent.test(text)) return pick('resume.templates')
    if (resumeHistoryIntent.test(text)) return pick('resume.history')
    if (resumeOptimizeIntent.test(text)) return pick('resume.optimize')
    if (resumeQualityIntent.test(text)) return pick('resume.quality')
    if (resumeFormatIntent.test(text)) return pick('resume.format')
    if (resumeDiffIntent.test(text)) return pick('resume.diff')
    if (resumeIntroIntent.test(text)) return pick('resume.intro')
    if (/(?:分析|审阅|检查|评估|诊断).{0,12}简历|(?:看一下|看看|检查).{0,5}(?:我的?|当前|这份|这个)简历|简历.{0,12}(?:分析|诊断|检查)/.test(text)) return pick('resume.analyze')
    if (context.hasNewResume && /^(?:帮我|请)?(?:看看|看一下|分析一下|检查一下|读一下)(?:吧)?[。！!？?\s]*$/.test(text)) return pick('resume.analyze')
    if (resumeGenerateIntent.test(text)) return pick('resume.generate')
    if (/(?:修改|润色|改一改|改一下|改改)/.test(text) || text.length > 20) return pick('resume.optimize')
    return pick('resume.modify')
  }
  if (agentId === 'interviewer') {
    if (deepFollow.test(text)) return pick('interview.deep')
    if (interviewDirectIntent.test(text)) return pick('interview.direct')
    if (interviewPressureIntent.test(text)) return pick('interview.pressure')
    if (interviewEvaluateIntent.test(text)) return pick('interview.evaluate')
    if (interviewPlanIntent.test(text)) return pick('interview.plan')
    if (interviewHint.test(text)) return pick('interview.hint')
    if (/(?:开始|继续|进入|来一场|安排一场|模拟一次).{0,14}(?:面试|面试练习)|(?:完整|一场).{0,4}模拟面试|(?:准备|开始)模拟面试|(?:面试我|考考我)/.test(text)) return pick('interview.full')
    return pick('interview.quick')
  }
  if (agentId === 'coach') {
    if (coachReport.test(text)) return pick('coach.report')
    if (coachStarIntent.test(text)) return pick('coach.star')
    if (coachWeaknessIntent.test(text)) return pick('coach.weakness')
    if (coachTrendIntent.test(text)) return pick('coach.trend')
    if (coachAdvice.test(text)) return pick('coach.advice')
    return pick('coach.review')
  }
  if (agentId === 'job') {
    if (jobScreen.test(text)) return pick('job.screen')
    if (jobPrepare.test(text)) return pick('job.prepare')
    if (jobParseJdIntent.test(text)) return pick('job.jd')
    if (jobGapIntent.test(text)) return pick('job.gap')
    if (jobGreetingIntent.test(text)) return pick('job.greeting')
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
  const qaFragment = unified
    ? `；${JSON.stringify({ id: 'qa', name: 'AI 问答', skills: QA_AGENT.skills.map((skill) => ({ id: skill.id, label: skill.label, mode: skill.mode, description: skill.description })) })}`
    : ''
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
