import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENTS, QA_AGENT, getAgent, getSkill, resolveExplicitRoute } from '../src/lib/agents/registry.js'
import { routeMessage, resolveAgentSelection } from '../src/lib/agents/router.js'
import { resumeQualityCheck, resumeFormat, resumeIntro, resumeVersionDiff, resumeExpand, resumeTailor, refillFieldsFrom, roleFromResumeMessage } from '../src/lib/agents/resumeAdapter.js'
import { interviewerEvaluate, interviewerPressure, interviewerPlan } from '../src/lib/agents/interviewerAdapter.js'
import { coachStar, coachWeakness, coachTrend } from '../src/lib/agents/coachAdapter.js'
import { jobParseJd, jobGap, jobGreeting } from '../src/lib/agents/jobAdapter.js'
import { qaCode, qaCareer, qaSummarize } from '../src/lib/agents/qaAdapter.js'
import { saveResumeVersion } from '../src/lib/resumeVersions.js'
import { formatResumeFields, numbersIn } from '../src/lib/resumeText.js'
import { upsertPracticeHistory, deletePracticeHistory } from '../src/lib/practiceHistory.js'

const LOCAL = { provider: 'local' }
const REMOTE = { provider: 'custom', baseURL: 'https://skill.example/v1', apiKey: 'skill-secret', model: 'skill-model' }
const INFO = {
  name: '林然', intent: 'Java 开发工程师', education: '示例大学 | 计算机科学 | 本科',
  skills: 'Java、Spring Boot、MySQL、Redis', contactRaw: '13800138000 · lin@example.com',
  projectsRaw: '订单系统\n- 负责订单接口开发，优化慢查询使响应时间降低 40%。',
  workRaw: '', selfEval: '认真负责，熟悉后端开发流程。',
}
const SUMMARY = { name: '林然', targetRole: 'Java 开发工程师', education: '示例大学 · 本科', skills: ['Java', 'MySQL'], rawText: '姓名：林然\n求职意向：Java 开发工程师\n专业技能：Java、MySQL\n项目经历：订单系统\n负责订单接口开发，响应时间降低 40%。' }
const card = (id, question) => ({ id, role: 'assistant', agentId: 'interviewer', kind: 'question', payload: { question } })

function memoryStorage() {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) }
}
function useLocalStorage(t, store) {
  const original = globalThis.localStorage
  globalThis.localStorage = store
  t.after(() => { globalThis.localStorage = original })
}
function mockModel(t, reply) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body)
    if (reply === undefined) throw new Error('offline')
    if (body.stream) {
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    }
    return { ok: true, json: async () => ({ choices: [{ message: { content: reply } }] }) }
  })
  return calls
}

test('新增技能注册完整：每个 Agent 都有覆盖核心场景的技能，id 唯一且 exec 存在', () => {
  const expected = {
    resume: ['resume.quality', 'resume.format', 'resume.intro', 'resume.diff'],
    interviewer: ['interview.evaluate', 'interview.pressure', 'interview.plan'],
    coach: ['coach.star', 'coach.weakness', 'coach.trend'],
    job: ['job.jd', 'job.gap', 'job.greeting'],
    qa: ['qa.code', 'qa.career', 'qa.summarize'],
  }
  for (const [agentId, ids] of Object.entries(expected)) {
    for (const id of ids) {
      const skill = getSkill(agentId, id)
      assert.ok(skill, `缺少技能 ${id}`)
      assert.equal(skill.mode, 'inline')
      assert.ok(skill.label && skill.description)
      assert.ok(typeof skill.exec === 'string' && skill.exec)
    }
  }
  const allIds = [...AGENTS, QA_AGENT].flatMap((agent) => agent.skills.map((skill) => skill.id))
  assert.equal(new Set(allIds).size, allIds.length)
  assert.ok(getAgent('resume').skills.length >= 10)
  assert.ok(getAgent('interviewer').skills.length >= 7)
  assert.ok(getAgent('coach').skills.length >= 6)
  assert.ok(getAgent('job').skills.length >= 6)
  assert.ok(getAgent('qa').skills.length >= 4)
})

test('新技能在统一模式下由本地规则准确分派，不请求远程模型', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('不应请求网络') })
  const cases = [
    ['帮我做一下简历质量体检', 'resume', 'resume.quality'],
    ['帮我一键排版简历', 'resume', 'resume.format'],
    ['帮我写一段面试自我介绍', 'resume', 'resume.intro'],
    ['对比一下简历版本差异', 'resume', 'resume.diff'],
    ['点评一下我的回答', 'interviewer', 'interview.evaluate'],
    ['来一场压力面试', 'interviewer', 'interview.pressure'],
    ['给我一份面试准备计划', 'interviewer', 'interview.plan'],
    ['帮我用 STAR 优化回答', 'coach', 'coach.star'],
    ['我想做薄弱项专项训练', 'coach', 'coach.weakness'],
    ['看看我的练习进步分析', 'coach', 'coach.trend'],
    ['帮我解析这份 JD 岗位要求', 'job', 'job.jd'],
    ['帮我做能力差距分析', 'job', 'job.gap'],
    ['帮我写求职打招呼语', 'job', 'job.greeting'],
    ['解释一下 JavaScript 闭包', 'qa', 'qa.code'],
    ['帮我做职业规划', 'qa', 'qa.career'],
    ['总结一下这份附件', 'qa', 'qa.summarize'],
  ]
  for (const [message, agentId, skillId] of cases) {
    const route = await routeMessage({ message, aiSettings: LOCAL, unified: true, context: { latestPracticeId: 'p1', currentPracticeId: 'p1', hasQuestion: true } })
    assert.deepEqual([route.agentId, route.skillId], [agentId, skillId], message)
  }
  assert.equal(calls, 0)
  assert.deepEqual(resolveAgentSelection('resume', '帮我做简历质量体检'), { agentId: 'resume', skillId: 'resume.quality' })
  assert.deepEqual(resolveAgentSelection('interviewer', '来一场压力面试'), { agentId: 'interviewer', skillId: 'interview.pressure' })
  assert.deepEqual(resolveAgentSelection('coach', '用 STAR 优化回答'), { agentId: 'coach', skillId: 'coach.star' })
  assert.deepEqual(resolveAgentSelection('job', '帮我写求职打招呼语'), { agentId: 'job', skillId: 'job.greeting' })
})

test('全部技能均可被本地调度识别、可显式选择、且有执行实现', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('本地路由不应请求网络') })
  const ctx = { latestPracticeId: 'p1', currentPracticeId: 'p1', hasQuestion: true, hasNewResume: true }
  const samples = [
    ['resume.generate', ['生成简历模板', '帮我制作一份简历', '简历填写模板']],
    ['resume.optimize', ['优化我的简历文字', '帮我润色简历文字', '优化一下我的简历']],
    ['resume.expand', ['帮我补写项目经历', '字数太少了，帮我扩写', '重写自我评价', '工作经历没写，帮我写一段']],
    ['resume.tailor', ['按 Java 开发工程师岗位定制我的简历', '针对前端工程师优化简历', '按岗位定制简历：目标岗位 产品经理']],
    ['resume.templates', ['简历模板库', '下载简历模板', '推荐一下简历模板']],
    ['resume.analyze', ['分析我的简历', '检查一下我的简历', '能不能用这个简历面试？']],
    ['resume.modify', ['把求职意向改为前端工程师', '把我的项目经历改得专业一点']],
    ['resume.quality', ['帮我做一下简历质量体检', '简历质量评分']],
    ['resume.format', ['帮我一键排版简历', '规范一下简历格式']],
    ['resume.intro', ['帮我写一段面试自我介绍', '生成面试开场']],
    ['resume.diff', ['对比一下简历版本差异', '简历改了哪些']],
    ['resume.fromInterview', ['根据面试结果修改简历', '结合复盘优化简历']],
    ['resume.history', ['我的简历', '查看历史简历']],
    ['interview.quick', ['请出一道面试题', '来一道面试题']],
    ['interview.direct', ['直接进入主题，开始面试', '跳过自我介绍，直接问项目', '直接进入主题：Redis 缓存']],
    ['interview.deep', ['请对我上一题的回答做真实性深度追问', '深度追问我的回答']],
    ['interview.evaluate', ['点评一下我的回答', '我的回答怎么样']],
    ['interview.pressure', ['来一场压力面试', '地狱模式压力追问']],
    ['interview.plan', ['给我一份面试准备计划', '面试备考计划']],
    ['interview.hint', ['这道题怎么答，给点提示', '给作答思路提示']],
    ['interview.full', ['开始模拟面试', '根据我的简历面试我']],
    ['coach.review', ['复盘最近练习', '刚才有哪些回答不好']],
    ['coach.advice', ['根据上次面试给我改进建议', '针对这次练习怎么改进']],
    ['coach.star', ['帮我用 STAR 优化回答', '按 STAR 改写我的回答']],
    ['coach.weakness', ['我想做薄弱项专项训练', '我的弱项有哪些']],
    ['coach.trend', ['看看我的练习进步分析', '对比最近两场练习']],
    ['coach.report', ['查看完整报告', '打开复盘报告']],
    ['job.match', ['帮我分析岗位匹配度', '我适合这个岗位吗']],
    ['job.jd', ['帮我解析这份 JD 岗位要求', '解析岗位描述']],
    ['job.gap', ['帮我做能力差距分析', '给我一份提升计划']],
    ['job.greeting', ['帮我写求职打招呼语', '生成求职开场白']],
    ['job.screen', ['模拟招聘官筛选我的简历', 'HR 视角看我的简历']],
    ['job.prepare', ['一键求职准备', '我要应聘 Java 开发工程师，帮我准备一下']],
    ['qa.code', ['解释一下 JavaScript 闭包', '帮我排查这段代码的报错']],
    ['qa.career', ['帮我做职业规划', '我该不该跳槽']],
    ['qa.summarize', ['总结一下这份附件', '帮我提炼 PDF 的要点']],
  ]
  const allSkills = [...AGENTS, QA_AGENT].flatMap((agent) => agent.skills.map((skill) => ({ ...skill, agentId: agent.id })))
  const tested = new Set(samples.map(([id]) => id))
  const untested = allSkills.filter((skill) => !tested.has(skill.id) && skill.id !== 'qa.chat' && skill.id !== 'basic.reply')
  assert.deepEqual(untested.map((skill) => skill.id), [], '存在未被本地调度覆盖的技能')
  for (const [expected, list] of samples) {
    for (const message of list) {
      const route = await routeMessage({ message, aiSettings: LOCAL, unified: true, context: ctx })
      assert.equal(route.skillId, expected, `${message} 应分派到 ${expected}，实际 ${route.skillId}`)
      assert.equal(getSkill(route.agentId, route.skillId).id, expected)
    }
  }
  for (const skill of allSkills) {
    const route = resolveExplicitRoute({ agentId: skill.agentId, skillId: skill.id })
    assert.ok(route && route.ok, `显式选择失败：${skill.id}`)
    if (skill.mode === 'inline') {
      const mod = await import(`../src/lib/agents/${skill.agentId === 'interviewer' ? 'interviewerAdapter' : skill.agentId === 'basic' ? 'basicAdapter' : skill.agentId + 'Adapter'}.js`)
      assert.equal(typeof mod[skill.exec], 'function', `缺少执行函数 ${skill.exec}`)
    }
  }
  assert.equal(calls, 0)
})

test('简历新技能：扩写补写与按岗位定制可路由、可执行且不新增数字', async (t) => {
  useLocalStorage(t, memoryStorage())
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('本地技能不应请求网络') })
  const cases = [
    ['帮我补写项目经历', 'resume', 'resume.expand'],
    ['工作经历没写，帮我写一段', 'resume', 'resume.expand'],
    ['字数太少了，帮我扩写', 'resume', 'resume.expand'],
    ['重写自我评价', 'resume', 'resume.expand'],
    ['按 Java 开发工程师岗位定制我的简历', 'resume', 'resume.tailor'],
    ['针对前端工程师优化简历', 'resume', 'resume.tailor'],
  ]
  for (const [message, agentId, skillId] of cases) {
    const route = await routeMessage({ message, aiSettings: LOCAL, unified: true, context: {} })
    assert.deepEqual([route.agentId, route.skillId], [agentId, skillId], message)
  }
  assert.deepEqual(resolveAgentSelection('resume', '帮我补写项目经历'), { agentId: 'resume', skillId: 'resume.expand' })
  assert.deepEqual(resolveAgentSelection('resume', '按产品经理岗位定制简历'), { agentId: 'resume', skillId: 'resume.tailor' })
  assert.deepEqual(refillFieldsFrom('项目经历没写，帮我写一段'), ['projectsRaw'])
  assert.deepEqual(refillFieldsFrom('重写自我评价'), ['selfEval'])
  assert.equal(roleFromResumeMessage('按 Java 开发工程师岗位定制我的简历'), 'Java 开发工程师')
  assert.equal(roleFromResumeMessage('针对前端工程师优化简历'), '前端工程师')

  // 扩写补写：只重写指定字段，保留用户数字，其他字段保持不变
  const sparse = { name: '林然', age: '23', intent: '物联网开发工程师', education: '福州软件职业技术学院', skills: '软件技术', projectsRaw: '暂无', workRaw: '某公司实习\n参与设备调试 12 次', selfEval: '表现良好', contactRaw: '13800138000' }
  const expanded = await resumeExpand({ message: '帮我补写项目经历', aiSettings: LOCAL, task: { id: 'exp-1', context: { resumeInfo: sparse }, messages: [] }, taskScoped: true })
  assert.match(expanded.messages[0].text, /已为你扩写补写以下内容：项目经历/)
  assert.match(expanded.messages[0].text, /物联网环境监测系统/)
  assert.match(expanded.contextPatch.resumeInfo.workRaw, /12 次/)
  assert.deepEqual(numbersIn(expanded.messages[0].text), numbersIn(formatResumeFields(sparse)))
  const rewritten = await resumeExpand({ message: '重写自我评价', aiSettings: LOCAL, task: { id: 'exp-2', context: { resumeInfo: sparse }, messages: [] }, taskScoped: true })
  assert.match(rewritten.messages[0].text, /重写|自我评价/)
  assert.ok(rewritten.contextPatch.resumeInfo.selfEval.length >= 100)
  assert.doesNotMatch(rewritten.contextPatch.resumeInfo.selfEval, /表现良好/)
  // 未提供简历时提示先填 9 项模板
  const empty = await resumeExpand({ message: '帮我扩写简历', aiSettings: LOCAL, task: { id: 'exp-3', context: {}, messages: [] }, taskScoped: true })
  assert.match(empty.messages[0].text, /还没有可扩写的简历内容/)

  // 按岗位定制：求职意向改为目标岗位，并输出优化后的文字与适配提示
  const tailored = await resumeTailor({ message: '按 Java 后端开发工程师岗位定制我的简历', aiSettings: LOCAL, task: { id: 'tailor-1', context: { resumeInfo: sparse }, messages: [] }, taskScoped: true })
  assert.match(tailored.messages[0].text, /已按「Java 后端开发工程师」岗位定制/)
  assert.match(tailored.messages[0].text, /求职意向：Java 后端开发工程师/)
  assert.equal(tailored.contextPatch.resumeInfo.intent, 'Java 后端开发工程师')
  assert.equal(tailored.contextPatch.role, 'Java 后端开发工程师')
  assert.match(tailored.messages[0].text, /岗位适配提示|后端|接口/)
  const noRole = await resumeTailor({ message: '帮我定制简历', aiSettings: LOCAL, task: { id: 'tailor-2', context: { resumeInfo: sparse }, messages: [] }, taskScoped: true })
  assert.match(noRole.messages[0].text, /请告诉我要定制的目标岗位/)
  assert.equal(calls, 0)
})

test('简历质量体检、排版整理、自我介绍与版本对比：本地可用且不编造事实', async (t) => {
  useLocalStorage(t, memoryStorage())
  const task = { id: 'task-skill', context: { resumeInfo: INFO, templateId: '单页44' }, messages: [] }
  const quality = await resumeQualityCheck({ task, aiSettings: LOCAL })
  assert.match(quality.messages[0].text, /简历质量评分/)
  assert.match(quality.messages[0].text, /预计篇幅/)
  const empty = await resumeQualityCheck({ task: { context: {}, messages: [] }, aiSettings: LOCAL, taskScoped: true })
  assert.match(empty.messages[0].text, /简历模板/)

  const formatted = await resumeFormat({ task, aiSettings: LOCAL, message: '帮我排版', saveVersion: (info, meta) => ({ version: 2, id: 'rv-2', info, meta }) })
  assert.equal(formatted.messages.some((m) => m.kind === 'resume-preview'), false)
  assert.match(formatted.messages[0].text, /教育背景：/)
  assert.match(formatted.messages[0].text, /已按简历规范整理/)

  const intro = await resumeIntro({ task, aiSettings: LOCAL })
  assert.match(intro.messages[0].text, /1 分钟自我介绍/)
  assert.match(intro.messages[0].text, /林然/)
  assert.match(intro.messages[0].text, /Java 开发工程师/)
  assert.match(intro.messages[0].text, /Java、Spring Boot/)
  const noHighlight = await resumeIntro({ task: { context: { resumeInfo: { name: '甲', intent: '测试', skills: 'SQL' } }, messages: [] }, aiSettings: LOCAL })
  assert.match(noHighlight.messages[0].text, /缺少项目\/工作经历/)

  const noVersions = await resumeVersionDiff({ task: { id: 'fresh', messages: [] }, aiSettings: LOCAL })
  assert.match(noVersions.messages[0].text, /还没有两个可对比/)
  saveResumeVersion('diff-task', { info: INFO, templateId: '单页44', note: '初始' })
  saveResumeVersion('diff-task', { info: { ...INFO, intent: '后端开发工程师' }, templateId: '单页44', changedFields: ['intent'], note: '改意向' })
  const diff = await resumeVersionDiff({ task: { id: 'diff-task', messages: [] }, aiSettings: LOCAL })
  assert.match(diff.messages[0].text, /V1 → V2/)
  assert.match(diff.messages[0].text, /求职意向/)
  assert.match(diff.messages[0].text, /Java 开发工程师/)
  assert.match(diff.messages[0].text, /后端开发工程师/)
})

test('面试官新技能：即时点评、压力追问与准备计划', async () => {
  const task = { messages: [card('q1', '你在项目里如何优化接口性能？')] }
  const empty = await interviewerEvaluate({ task, aiSettings: LOCAL, message: '' })
  assert.match(empty.messages[0].text, /请先写下你的回答/)
  const evaluated = await interviewerEvaluate({ task, aiSettings: LOCAL, message: '我负责订单接口，首先定位慢查询，然后增加索引并引入缓存，接口响应时间降低 40%，最后用压测验证。' })
  assert.match(evaluated.messages[0].text, /回答点评：/)
  assert.match(evaluated.messages[0].text, /量化数据/)
  assert.match(evaluated.messages[0].text, /已体现的要点|待补充要点/)

  const pressure = await interviewerPressure({ task, aiSettings: LOCAL, message: '我优化了接口性能' })
  const question = pressure.messages.find((m) => m.kind === 'question')
  assert.ok(question)
  assert.equal(question.payload.pressure, true)
  assert.equal(question.payload.tier, 4)
  assert.match(question.payload.question, /具体数字|个人/)

  const plan = await interviewerPlan({ task: { context: { role: 'Java 后端开发' }, messages: [] }, summary: SUMMARY, aiSettings: LOCAL })
  assert.match(plan.messages[0].text, /Java 后端开发/)
  assert.match(plan.messages[0].text, /岗位核心职责/)
  assert.match(plan.messages[0].text, /高频考察点/)
  assert.match(plan.messages[0].text, /练习步骤/)
  assert.ok(plan.messages.some((m) => m.kind === 'handoff'))
})

test('复盘教练新技能：STAR 优化、薄弱项训练与进步分析', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const emptyStar = await coachStar({ aiSettings: LOCAL, message: '' })
  assert.match(emptyStar.messages[0].text, /请把你的回答发给我/)
  const star = await coachStar({ aiSettings: LOCAL, message: '我负责报名页，用 React 重构表单，转化率提升 20%。', currentQuestion: '你在这个项目里负责什么？' })
  assert.match(star.messages[0].text, /STAR 结构优化/)
  assert.match(star.messages[0].text, /原话中已体现/)

  const noWeakness = await coachWeakness({ aiSettings: LOCAL })
  assert.match(noWeakness.messages[0].text, /还没有可用的薄弱项/)
  upsertPracticeHistory({
    id: 'p1', eligible: true, createdAt: 100, completedAt: 200,
    settings: { role: 'Java 开发工程师', companyMode: 'general' },
    rounds: [{ id: 'r1', q: '你负责什么？', a: '我负责订单接口，优化后响应时间降低 40%。', tier: 2 }],
    report: { scores: { technical: 70, expression: 65, resilience: 60, quantification: 55, structure: 62 }, overview: { rounds: 1, finalTier: 2 }, improvements: [{ text: '项目经历缺少个人贡献说明。', round: 1 }], suggestions: ['补充量化结果。'] },
  }, store)
  const weakness = await coachWeakness({ aiSettings: LOCAL })
  assert.match(weakness.messages[0].text, /薄弱项专项训练/)
  assert.match(weakness.messages[0].text, /训练：/)

  const trendOne = await coachTrend({ aiSettings: LOCAL })
  assert.match(trendOne.messages[0].text, /最近一场/)
  assert.match(trendOne.messages[0].text, /目前只有一场练习记录/)

  upsertPracticeHistory({
    id: 'p2', eligible: true, createdAt: 300, completedAt: 400,
    settings: { role: 'Java 开发工程师', companyMode: 'general' },
    rounds: [{ id: 'r1', q: '你负责什么？', a: '我负责订单接口，首先定位慢查询，然后增加索引并引入缓存，接口响应时间降低 40%，最后用压测验证。', tier: 2 }],
    report: { scores: { technical: 80, expression: 75, resilience: 68, quantification: 72, structure: 74 }, overview: { rounds: 1, finalTier: 2 } },
  }, store)
  const trendTwo = await coachTrend({ aiSettings: LOCAL })
  assert.match(trendTwo.messages[0].text, /评分变化/)
  assert.match(trendTwo.messages[0].text, /进步最明显/)
  assert.match(trendTwo.messages[0].text, /\+10/)
  deletePracticeHistory('p1', store)
  deletePracticeHistory('p2', store)
})

test('岗位分析新技能：JD 解析、能力差距与打招呼语', async (t) => {
  useLocalStorage(t, memoryStorage())
  const jd = '岗位职责\n负责后端接口开发与数据库设计\n任职要求：熟悉 Java、Spring Boot、MySQL、Kafka，具备高并发经验'
  const parsed = await jobParseJd({ aiSettings: LOCAL, message: `帮我解析这份 JD：\n${jd}`, task: { context: {}, messages: [] } })
  assert.match(parsed.messages[0].text, /岗位解析/)
  assert.match(parsed.messages[0].text, /岗位要求提取/)
  assert.ok(parsed.contextPatch.jdText.includes('Kafka'))
  const missingJd = await jobParseJd({ aiSettings: LOCAL, message: '你好', task: { context: {}, messages: [] } })
  assert.match(missingJd.messages[0].text, /请粘贴完整的岗位 JD/)

  const task = { context: { resumeInfo: INFO, jdText: jd, role: 'Java 开发工程师' }, messages: [] }
  const gap = await jobGap({ aiSettings: LOCAL, task, message: '帮我做能力差距分析' })
  assert.match(gap.messages[0].text, /能力差距分析/)
  assert.match(gap.messages[0].text, /待补齐能力/)
  assert.match(gap.messages[0].text, /四周提升计划/)
  assert.ok(gap.messages.some((m) => m.kind === 'job-match'))

  const greeting = await jobGreeting({ aiSettings: LOCAL, task, message: '帮我写求职打招呼语' })
  assert.match(greeting.messages[0].text, /【简短版】/)
  assert.match(greeting.messages[0].text, /【正式版】/)
  assert.match(greeting.messages[0].text, /林然/)
  assert.match(greeting.messages[0].text, /Java 开发工程师/)
})

test('AI 问答新技能：编程解答、职业规划与附件总结', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('不应请求网络') })
  const offlineCode = await qaCode({ message: '解释一下闭包', aiSettings: LOCAL })
  assert.equal(offlineCode.messages[0].status, 'error')
  assert.equal(offlineCode.messages[0].payload.reason, 'not-configured')
  const offlineCareer = await qaCareer({ message: '帮我规划职业发展', aiSettings: LOCAL })
  assert.equal(offlineCareer.messages[0].payload.reason, 'not-configured')
  assert.equal(calls, 0)

  const noFile = await qaSummarize({ aiSettings: LOCAL })
  assert.match(noFile.messages[0].text, /还没有可总结的附件/)
  assert.equal(noFile.messages[0].payload.needsInput, true)
  const localSummary = await qaSummarize({ aiSettings: LOCAL, summary: { rawText: '## 岗位要求\n- 熟悉 Java\n- 熟悉 MySQL\n\n负责后端接口开发，需要保证接口稳定性。' } })
  assert.match(localSummary.messages[0].text, /附件内容摘要（本地提取）/)
  assert.match(localSummary.messages[0].text, /文档结构/)
  assert.match(localSummary.messages[0].text, /熟悉 Java/)
  assert.equal(calls, 0)

  const remote = mockModel(t, '这是远程回复')
  const code = await qaCode({ message: '解释一下闭包', aiSettings: REMOTE, task: { messages: [] } })
  assert.equal(code.messages[0].text, '这是远程回复')
  assert.match(remote[0].messages[0].content, /编程与技术解答/)
  const career = await qaCareer({ message: '帮我规划职业发展', aiSettings: REMOTE, task: { messages: [] } })
  assert.equal(career.messages[0].text, '这是远程回复')
  assert.match(remote[1].messages[0].content, /职业规划咨询/)
  const summary = await qaSummarize({ message: '总结附件', aiSettings: REMOTE, summary: { rawText: '附件正文' }, task: { messages: [] } })
  assert.equal(summary.messages[0].text, '这是远程回复')
  assert.match(remote[2].messages[0].content, /附件内容总结/)
  assert.equal(remote.length, 3)
})
