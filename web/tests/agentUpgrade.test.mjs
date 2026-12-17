import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_MEMORY_KEY, buildMemoryPrompt, clearAgentMemory, memoryHighlights, readAgentMemory, rememberPractice, rememberPreferences, rememberResumeInfo } from '../src/lib/agentMemory.js'
import { checkResumeQuality, qualityNotes } from '../src/lib/resumeQuality.js'
import { analyzeJobMatch, extractRoleFromText, screenResumeAsRecruiter } from '../src/lib/jobMatch.js'
import { diffResumeInfo, getResumeVersion, listResumeVersions, saveResumeVersion } from '../src/lib/resumeVersions.js'
import { routeMessage } from '../src/lib/agents/router.js'
import { resumeModify, resumeFromInterview } from '../src/lib/agents/resumeAdapter.js'
import { jobMatch, prepareApplication, recruiterScreen } from '../src/lib/agents/jobAdapter.js'
import { interviewerDeepFollowUp } from '../src/lib/agents/interviewerAdapter.js'
import { rewindTurn, lastUserMessage, taskProgress } from '../src/lib/agents/workspaceFlow.js'
import { upsertPracticeHistory } from '../src/lib/practiceHistory.js'

const LOCAL = { provider: 'local' }
const REMOTE = { provider: 'custom', baseURL: 'https://adapter.example/v1', apiKey: 'secret', model: 'm' }
const modelResponse = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) })

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, String(value)) },
    removeItem: (key) => { values.delete(key) },
  }
}
function useLocalStorage(t, store) {
  const original = globalThis.localStorage
  globalThis.localStorage = store
  t.after(() => { globalThis.localStorage = original })
}
function useFetch(t, implementation) {
  const original = globalThis.fetch
  globalThis.fetch = implementation
  t.after(() => { globalThis.fetch = original })
}

const INFO = {
  name: '林然', intent: 'Java 开发工程师', education: '示例大学 · 计算机科学 · 本科',
  skills: 'Java、Spring Boot、MySQL、Redis', contactRaw: '13800138000 · lin@example.com',
  projectsRaw: '订单系统 · 后端开发\n负责订单接口开发，优化慢查询使响应时间降低 40%。\n主导缓存设计，支撑每秒 2000 次请求。',
  workRaw: '', selfEval: '认真负责，熟悉后端开发流程。',
}

test('长期记忆：保存确认资料/偏好/复盘薄弱项，可注入提示词并可清除', () => {
  const store = memoryStorage()
  rememberResumeInfo({ name: '林然', intent: 'Java 开发工程师', education: '示例大学', skills: 'Java' }, store)
  rememberPreferences({ templateId: '单页44', color: '商务蓝', onePage: true }, store)
  rememberPractice({ id: 'p1', settings: { role: 'Java 开发工程师' }, rounds: [{ q: 'Q', a: 'A' }] }, {
    overview: { rounds: 1 }, improvements: [{ text: '项目经历缺少个人贡献说明。' }], readiness: { status: 'repeat', reason: '个人贡献还不明确。' },
  }, store)
  const memory = readAgentMemory(store)
  assert.equal(memory.profile.name, '林然')
  assert.equal(memory.preferences.onePage, true)
  assert.ok(memory.weaknesses.some((item) => item.detail.includes('个人贡献')))
  assert.equal(memory.interviewHistory[0].role, 'Java 开发工程师')
  const highlights = memoryHighlights(memory)
  assert.ok(highlights.some((row) => row.label === '求职方向'))
  const prompt = buildMemoryPrompt(memory)
  assert.match(prompt, /长期求职记忆/)
  assert.match(prompt, /个人贡献/)
  clearAgentMemory(store)
  assert.equal(store.getItem(AGENT_MEMORY_KEY) ?? null, null)
  assert.deepEqual(readAgentMemory(store).profile, {})
})

test('简历质量自检：结构、量化、单页与岗位关键词', () => {
  const quality = checkResumeQuality(INFO, { templateId: '单页44', jdText: '任职要求：熟悉 Java、Spring Boot、MySQL，具备高并发经验' })
  assert.ok(quality.score >= 70)
  assert.equal(quality.onePage, true)
  assert.ok(quality.passed.includes('已通过单页排版检查'))
  assert.ok(quality.passed.includes('已包含可核实的量化结果'))
  assert.ok(qualityNotes(quality).length > 0)
  const empty = checkResumeQuality({}, {})
  assert.ok(empty.issues.some((item) => item.id === 'name'))
  assert.equal(empty.onePage, true)
})

test('岗位匹配与模拟招聘官：从 JD 和岗位知识对照简历，给出缺口和追问', () => {
  const analysis = analyzeJobMatch({ info: INFO, jdText: '岗位职责\n负责后端接口开发\n任职要求：熟悉 Java、Spring Boot、MySQL、Kafka，具备高并发经验', role: 'Java 开发工程师' })
  assert.equal(analysis.hasJd, true)
  assert.ok(analysis.matched.length >= 1)
  assert.ok(analysis.missing.some((item) => /kafka/i.test(item.text)))
  assert.ok(analysis.score > 0)
  const screen = screenResumeAsRecruiter({ info: INFO, jdText: '任职要求：熟悉 Java、MySQL、Kafka', role: 'Java 开发工程师' })
  assert.ok(['pass', 'hold', 'reject'].includes(screen.verdict))
  assert.ok(screen.reasons.length > 0)
  assert.ok(screen.questions.length > 0)
  assert.equal(extractRoleFromText('我要应聘 Java 开发工程师，帮我准备一下'), 'Java 开发工程师')
  const noJd = analyzeJobMatch({ info: INFO, role: '前端开发' })
  assert.ok(noJd.requirementCount > 0)
})

test('简历版本：按任务保存版本、支持差异对比与撤销读取', () => {
  const store = memoryStorage()
  const first = saveResumeVersion('task-1', { info: INFO, templateId: '单页44', note: '初始' }, store)
  const second = saveResumeVersion('task-1', { info: { ...INFO, intent: '后端开发工程师' }, templateId: '单页20', changedFields: ['intent'], note: '修改意向' }, store)
  assert.equal(first.version, 1)
  assert.equal(second.version, 2)
  assert.equal(second.previousVersionId, first.id)
  assert.equal(listResumeVersions('task-1', store).length, 2)
  assert.equal(getResumeVersion(first.id, store).info.intent, 'Java 开发工程师')
  const diff = diffResumeInfo(first.info, second.info)
  assert.deepEqual(diff.map((item) => item.field), ['intent'])
  assert.equal(diff[0].before, 'Java 开发工程师')
})

test('自动意图识别：岗位分析、模拟招聘官、一键求职准备、真实性追问与复盘改简历', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('本地路由不应请求网络') })
  const cases = [
    ['我适合这个岗位吗', 'job.match', 'job'],
    ['帮我看看这份简历有什么问题', 'resume.analyze', 'resume'],
    ['根据我的简历面试我', 'interview.full', 'interviewer'],
    ['刚才有哪些回答不好', 'coach.review', 'coach'],
    ['根据面试结果修改简历', 'resume.fromInterview', 'resume'],
    ['我要应聘 Java 开发工程师，帮我准备一下', 'job.prepare', 'job'],
    ['模拟招聘官筛选一下我的简历', 'job.screen', 'job'],
    ['请对我上一题的回答做真实性深度追问', 'interview.deep', 'interviewer'],
  ]
  for (const [message, skillId, agentId] of cases) {
    const result = await routeMessage({ message, aiSettings: LOCAL, context: { latestPracticeId: 'p1' } })
    assert.deepEqual([result.skillId, result.agentId], [skillId, agentId], message)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('对话式简历修改只输出修改后的简历文字，并保存版本记录', async (t) => {
  useLocalStorage(t, memoryStorage())
  useFetch(t, async () => modelResponse(JSON.stringify({ reply: '已润色项目经历', changes: { projectsRaw: INFO.projectsRaw } })))
  const saved = []
  const ctx = {
    message: '把我的项目经历写得专业一点',
    aiSettings: REMOTE,
    task: { context: { resumeInfo: INFO }, messages: [] },
    saveVersion: (info, meta) => { saved.push({ info, meta }); return { version: 3, id: 'rv-3', previousVersionId: 'rv-2' } },
  }
  const result = await resumeModify(ctx)
  assert.equal(result.messages.length, 1)
  assert.equal(result.messages[0].kind, 'text')
  assert.match(result.messages[0].text, /已润色项目经历/)
  assert.match(result.messages[0].text, /项目经历：/)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].meta.changedFields.length, 1)
})

test('结合面试复盘修改简历：读取最近练习并返回预览卡；无远程时提示配置', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const practice = upsertPracticeHistory({
    id: 'p-latest', eligible: true, createdAt: 100,
    settings: { role: 'Java 开发工程师', companyMode: 'general' },
    rounds: [{ q: '你如何优化接口性能？', a: '我负责订单接口，优化后响应时间降低 40%。', tier: 2 }],
    report: { overview: { rounds: 1, finalTier: 2 }, improvements: [{ text: '补充个人贡献与量化结果。', round: 1 }], suggestions: ['补充技术取舍。'] },
  }, store)
  assert.equal(practice.ok, true)
  const localResult = await resumeFromInterview({ message: '根据面试结果修改简历', aiSettings: LOCAL, task: { context: { resumeInfo: INFO }, messages: [] } })
  assert.equal(localResult.messages[0].status, 'error')
  useFetch(t, async () => modelResponse(JSON.stringify({ reply: '已强化个人贡献和量化结果', changes: { projectsRaw: `${INFO.projectsRaw}\n主导性能优化，接口响应时间降低 40%。` } })))
  const result = await resumeFromInterview({ message: '根据面试结果修改简历', aiSettings: REMOTE, task: { context: { resumeInfo: INFO }, messages: [] } })
  assert.equal(result.messages.some((m) => m.kind === 'resume-preview'), false)
  assert.ok(result.messages.some((m) => m.agentId === 'coach'))
  assert.match(result.messages.at(-1).text, /已强化个人贡献和量化结果/)
  assert.ok(result.contextPatch.resumeInfo.projectsRaw.includes('40%'))
})

test('岗位分析适配器：匹配分析、招聘官筛选与多 Agent 一键准备', async (t) => {
  useLocalStorage(t, memoryStorage())
  useFetch(t, async () => { throw new Error('远程不可用时使用本地结果') })
  const task = { context: { resumeInfo: INFO, jdText: '任职要求：熟悉 Java、Spring Boot、MySQL、Kafka', role: 'Java 开发工程师' }, messages: [] }
  const match = await jobMatch({ message: '我适合这个岗位吗', aiSettings: LOCAL, task, summary: null })
  assert.ok(match.messages.some((m) => m.kind === 'job-match'))
  const screen = await recruiterScreen({ message: '模拟招聘官筛选', aiSettings: LOCAL, task, summary: null })
  assert.ok(screen.messages.some((m) => m.kind === 'recruiter-screen'))
  const steps = []
  const versions = []
  const prepared = await prepareApplication({
    message: '我要应聘 Java 开发工程师，帮我准备一下', aiSettings: LOCAL, task, summary: null,
    updateStep: (key, label, status) => steps.push([key, status]),
    saveVersion: (info, meta) => { versions.push(meta); return { version: 1, id: 'rv-1' } },
  })
  // 不再替用户生成简历或预览卡：只输出岗位匹配、简历诊断与优化后的文字。
  assert.equal(prepared.messages.some((m) => m.kind === 'resume-preview'), false)
  assert.ok(prepared.messages.some((m) => m.kind === 'job-match'))
  assert.ok(prepared.messages.some((m) => m.kind === 'question'))
  const diagnosis = prepared.messages.find((m) => m.agentId === 'resume' && m.kind === 'text')
  assert.match(diagnosis.text, /简历诊断结果/)
  assert.match(diagnosis.text, /优化后的简历文字/)
  assert.match(diagnosis.text, /求职意向：/)
  assert.ok(steps.some(([key, status]) => key === 'resume-read' && status === 'done'))
  assert.ok(steps.some(([key, status]) => key === 'interview-prep' && status === 'done'))
  assert.equal(versions.length, 0)
})

test('真实性深度追问：基于回答生成追问题卡', async (t) => {
  useLocalStorage(t, memoryStorage())
  useFetch(t, async () => { throw new Error('远程不可用') })
  const task = { messages: [{ id: 'q1', kind: 'question', payload: { question: '你如何优化接口性能？', resumeSourceId: 's1' } }] }
  const result = await interviewerDeepFollowUp({ message: '我做了缓存优化。', aiSettings: LOCAL, task, resumeSourceId: 's1', summary: INFO })
  const card = result.messages.find((m) => m.kind === 'question')
  assert.ok(card)
  assert.equal(card.payload.deep, true)
  assert.match(card.payload.question, /亲自做的|核实/)
})

test('编辑/重新生成截断后续消息，任务状态支持新卡片类型', () => {
  const task = { id: 't', createdAt: 1, messages: [
    { id: 'u1', role: 'user', kind: 'text', text: '旧问题' },
    { id: 'a1', role: 'assistant', kind: 'text', text: '旧回答' },
  ] }
  const rewound = rewindTurn(task, 'u1', '新问题')
  assert.equal(rewound.task.messages.length, 1)
  assert.equal(rewound.user.text, '新问题')
  assert.equal(lastUserMessage(rewound.task).id, 'u1')
  assert.equal(taskProgress({ messages: [{ kind: 'resume-preview' }] }), '简历已就绪')
  assert.equal(taskProgress({ messages: [{ kind: 'job-match' }] }), '已分析岗位')
})
