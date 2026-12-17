import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AUTO_MODE, MODE_ORDER, agentDisplayName, defaultAttachmentPrompt, isForcedAgent, isUnifiedMode, modeConfig, modeTitle, modelLabel, normalizeMode, welcomeActions,
} from '../src/lib/workspaceModes.js'
import { filterAndGroupTasks, taskCategory, taskMatchesFilter, taskMatchesQuery } from '../src/lib/agents/sessionHistory.js'
import { QA_AGENT, defaultSkillFor, getAgent, getSkill } from '../src/lib/agents/registry.js'
import { resolveAgentSelection, routeMessage } from '../src/lib/agents/router.js'
import { qaReply, buildQaMessages } from '../src/lib/agents/qaAdapter.js'
import { isMarkdown, parseBlocks, parseInline } from '../src/lib/markdownLite.js'
import { REVEAL_INTERVAL_MS, abortableSleep, nextChunkSize, nextRevealedText } from '../src/lib/streamReveal.js'
import { clearThinkingStage, markThinkingWriting, setThinkingStage } from '../src/lib/thinkingState.js'

const LOCAL = { provider: 'local' }
const REMOTE = { provider: 'custom', baseURL: 'https://qa.example/v1', apiKey: 'qa-secret', model: 'qa-model' }

test('工作台模式：AI 问答为统一调度入口，旧会话专业模式仅用于兼容与手动指定', () => {
  assert.equal(normalizeMode(undefined), null)
  assert.equal(normalizeMode(AUTO_MODE), null)
  assert.equal(normalizeMode('unknown'), null)
  assert.equal(normalizeMode('qa'), 'qa')
  assert.equal(isUnifiedMode(null), true)
  assert.equal(isUnifiedMode(AUTO_MODE), true)
  assert.equal(isUnifiedMode('qa'), true)
  assert.equal(isUnifiedMode('resume'), false)
  assert.equal(isForcedAgent('qa'), false)
  assert.equal(isForcedAgent('resume'), true)
  assert.equal(isForcedAgent(null), false)
  assert.equal(modeTitle(null), '新建对话')
  assert.equal(modeTitle('resume'), '简历助手')
  assert.equal(modeConfig('qa').label, 'AI 问答')
  assert.equal(modeConfig(null).label, 'AI 问答')
  assert.equal(modeConfig(null).title, 'AI 问答')
  assert.deepEqual(MODE_ORDER, ['auto', 'resume', 'interviewer', 'coach', 'job'])
  const qaCards = welcomeActions('qa')
  assert.ok(qaCards.length >= 6)
  assert.ok(qaCards.some((card) => card.label === '简历助手'))
  assert.ok(qaCards.some((card) => card.label === '模拟面试'))
  assert.ok(qaCards.some((card) => card.label === '岗位分析'))
  assert.ok(qaCards.some((card) => card.label === '面试复盘'))
  for (const mode of ['resume', 'interviewer', 'coach', 'job']) {
    assert.ok(welcomeActions(mode).length >= 2, `${mode} 缺少欢迎操作`)
  }
  assert.equal(welcomeActions(null).length, qaCards.length)
  assert.equal(welcomeActions(AUTO_MODE).length, qaCards.length)
  assert.equal(agentDisplayName('qa'), 'AI 问答')
  assert.equal(agentDisplayName('router'), 'AI 调度')
  assert.equal(modelLabel({ provider: 'shared' }, { provider: 'shared' }), '共享远程模型')
  assert.equal(modelLabel({ provider: 'custom' }, { provider: 'custom', model: 'demo-model' }), 'demo-model')
  assert.equal(modelLabel({ provider: 'local' }, { provider: 'local' }), '本地模式')
})

test('统一模式调度：AI 调度把消息分派到各专业 Agent 或通用问答，不经过固定模式', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('本地规则不应请求网络') })
  const cases = [
    ['帮我制作一份简历', 'resume', 'resume.generate'],
    ['分析我的简历', 'resume', 'resume.analyze'],
    ['把求职意向改为前端工程师', 'resume', 'resume.modify'],
    ['开始模拟面试', 'interviewer', 'interview.full'],
    ['请出一道面试题', 'interviewer', 'interview.quick'],
    ['复盘最近练习', 'coach', 'coach.review'],
    ['帮我分析岗位匹配度', 'job', 'job.match'],
    ['模拟招聘官筛选我的简历', 'job', 'job.screen'],
    ['一键求职准备', 'job', 'job.prepare'],
    ['根据面试结果修改简历', 'resume', 'resume.fromInterview'],
  ]
  for (const [message, agentId, skillId] of cases) {
    const route = await routeMessage({ message, aiSettings: LOCAL, unified: true, context: { latestPracticeId: 'p1', currentPracticeId: 'p1' } })
    assert.deepEqual([route.agentId, route.skillId], [agentId, skillId], message)
  }
  const tech = await routeMessage({ message: '解释一下 JavaScript 闭包', aiSettings: LOCAL, unified: true })
  assert.deepEqual([tech.agentId, tech.skillId], ['qa', 'qa.code'])
  const general = await routeMessage({ message: '明天会下雨吗', aiSettings: LOCAL, unified: true })
  assert.deepEqual([general.agentId, general.skillId], ['qa', 'qa.chat'])
  const greeting = await routeMessage({ message: '你好', aiSettings: LOCAL, unified: true })
  assert.equal(greeting.agentId, 'basic')
  assert.equal(calls, 0)
})

test('历史会话：按模式与 Agent 归类，支持搜索标题和消息内容', () => {
  const tasks = [
    { id: 'qa-1', title: '解释闭包', context: { mode: 'qa' }, messages: [{ id: 'm1', role: 'assistant', kind: 'text', agentId: 'qa', text: '闭包是函数与其词法环境的组合' }] },
    { id: 'resume-1', title: '简历修改', context: {}, messages: [{ id: 'm1', role: 'assistant', kind: 'resume-preview', agentId: 'resume', text: '已优化项目经历' }] },
    { id: 'iv-1', title: '模拟面试', context: {}, messages: [{ id: 'm1', role: 'assistant', kind: 'question', agentId: 'interviewer', payload: { question: '请介绍一个高并发项目' } }] },
    { id: 'coach-1', title: '复盘', context: {}, messages: [{ id: 'm1', role: 'assistant', kind: 'coach-summary', agentId: 'coach' }] },
    { id: 'job-1', title: '岗位分析', context: {}, messages: [{ id: 'm1', role: 'assistant', kind: 'job-match', agentId: 'job', payload: { role: 'Java 开发工程师' } }] },
    { id: 'other', title: '普通对话', context: {}, messages: [] },
  ]
  assert.deepEqual(tasks.map(taskCategory), ['qa', 'resume', 'interview', 'coach', 'job', 'other'])
  assert.equal(taskMatchesFilter(tasks[2], 'interview'), true)
  assert.equal(taskMatchesFilter(tasks[2], 'resume'), false)
  assert.equal(taskMatchesQuery(tasks[0], '词法环境'), true)
  assert.equal(taskMatchesQuery(tasks[2], '高并发'), true)
  assert.equal(taskMatchesQuery(tasks[4], 'java'), true)
  assert.equal(taskMatchesQuery(tasks[4], '不存在'), false)
})

test('历史会话：置顶单独分组，其余按今天/昨天/最近七天/更早划分并保持时间倒序', () => {
  const now = new Date(2026, 11, 17, 15, 0, 0).getTime()
  const day = 24 * 60 * 60 * 1000
  const tasks = [
    { id: 'pin', title: '置顶会话', pinned: true, updatedAt: now - 10 * day },
    { id: 'today-a', title: '今天 A', updatedAt: now - 1000 },
    { id: 'today-b', title: '今天 B', updatedAt: now - 5000 },
    { id: 'yesterday', title: '昨天', updatedAt: now - day },
    { id: 'week', title: '七天', updatedAt: now - 3 * day },
    { id: 'earlier', title: '更早', updatedAt: now - 12 * day },
  ]
  const result = filterAndGroupTasks(tasks, { now })
  assert.deepEqual(result.pinned.map((t) => t.id), ['pin'])
  assert.deepEqual(result.groups.map((g) => [g.id, g.tasks.map((t) => t.id)]), [
    ['today', ['today-a', 'today-b']],
    ['yesterday', ['yesterday']],
    ['week', ['week']],
    ['earlier', ['earlier']],
  ])
  assert.equal(result.total, 6)
  const filtered = filterAndGroupTasks(tasks, { now, filter: 'qa', query: '今天' })
  assert.equal(filtered.total, 0)
  const qa = filterAndGroupTasks([{ ...tasks[1], context: { mode: 'qa' } }], { now, filter: 'qa' })
  assert.equal(qa.total, 1)
})

test('AI 问答是独立 Agent：可被 getAgent/getSkill 找到，但不改变 AGENTS 注册顺序', () => {
  assert.equal(QA_AGENT.id, 'qa')
  assert.equal(getAgent('qa').name, 'AI 问答')
  assert.equal(getSkill('qa', 'qa.chat').exec, 'qaReply')
  assert.equal(defaultSkillFor('qa').id, 'qa.chat')
  assert.equal(defaultSkillFor('qa').mode, 'inline')
})

test('指定模式的消息直接分派到对应 Agent，不经过远程路由', () => {
  assert.deepEqual(resolveAgentSelection('qa', '解释闭包'), { agentId: 'qa', skillId: 'qa.chat' })
  assert.deepEqual(resolveAgentSelection('resume', '分析我的简历'), { agentId: 'resume', skillId: 'resume.analyze' })
  assert.deepEqual(resolveAgentSelection('resume', '换一个蓝色模板'), { agentId: 'resume', skillId: 'resume.modify' })
  assert.deepEqual(resolveAgentSelection('resume', '从零制作'), { agentId: 'resume', skillId: 'resume.generate' })
  assert.deepEqual(resolveAgentSelection('interviewer', '请出一道面试题'), { agentId: 'interviewer', skillId: 'interview.quick' })
  assert.deepEqual(resolveAgentSelection('interviewer', '开始完整模拟面试'), { agentId: 'interviewer', skillId: 'interview.full' })
  assert.deepEqual(resolveAgentSelection('interviewer', '请深度追问细节'), { agentId: 'interviewer', skillId: 'interview.deep' })
  assert.deepEqual(resolveAgentSelection('coach', '复盘最近练习'), { agentId: 'coach', skillId: 'coach.review' })
  assert.deepEqual(resolveAgentSelection('coach', '查看完整报告'), { agentId: 'coach', skillId: 'coach.report' })
  assert.deepEqual(resolveAgentSelection('job', '模拟招聘官筛选'), { agentId: 'job', skillId: 'job.screen' })
  assert.deepEqual(resolveAgentSelection('job', '帮我分析岗位匹配度'), { agentId: 'job', skillId: 'job.match' })
  assert.equal(resolveAgentSelection('unknown', '你好'), null)
})

test('AI 问答离线模式不发请求：基础话题本地回答，其余提示配置模型', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls += 1; throw new Error('不应请求网络') })
  const greeting = await qaReply({ message: '你好', aiSettings: LOCAL, task: { messages: [] } })
  assert.equal(greeting.messages[0].agentId, 'qa')
  assert.match(greeting.messages[0].text, /你好/)
  const tech = await qaReply({ message: '解释一下 JavaScript 闭包', aiSettings: LOCAL, task: { messages: [] } })
  assert.equal(tech.messages[0].status, 'error')
  assert.equal(tech.messages[0].payload.reason, 'not-configured')
  assert.equal(calls, 0)
})

test('AI 问答远程模式流式输出，带多轮上下文、附件正文与长期记忆，不自动跳转其他 Agent', async (t) => {
  const previous = globalThis.localStorage
  const values = new Map()
  globalThis.localStorage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k) }
  t.after(() => { globalThis.localStorage = previous })
  values.set('offer-catcher:agent-memory:v1', JSON.stringify({ version: 1, profile: { intent: '前端工程师' } }))
  let sent
  const encoder = new TextEncoder()
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent = JSON.parse(init.body)
    const chunks = [
      'data: {"choices":[{"delta":{"content":"## 闭包\\n\\n"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"函数与词法环境的组合。\\n\\n```js\\nconst a = 1\\n```"}}]}\n\n',
      'data: [DONE]\n\n',
    ]
    return {
      ok: true,
      body: {
        getReader: () => {
          let i = 0
          return { read: async () => i < chunks.length ? { done: false, value: encoder.encode(chunks[i++]) } : { done: true } }
        },
      },
    }
  })
  const deltas = []
  const task = { messages: [
    { id: 'u1', role: 'user', kind: 'text', text: '上一轮问题' },
    { id: 'a1', role: 'assistant', kind: 'text', text: '上一轮回答' },
    { id: 'u2', role: 'user', kind: 'text', text: '解释闭包' },
  ] }
  const result = await qaReply({ message: '解释闭包', aiSettings: REMOTE, task, summary: { rawText: '附件正文：熟悉 JavaScript' }, onDelta: (full) => deltas.push(full) })
  assert.equal(sent.stream, true)
  assert.equal(sent.model, 'qa-model')
  assert.equal(sent.messages[0].role, 'system')
  assert.match(sent.messages[0].content, /前端工程师/)
  assert.match(sent.messages[0].content, /附件正文/)
  assert.deepEqual(sent.messages.slice(1, 3), [{ role: 'user', content: '上一轮问题' }, { role: 'assistant', content: '上一轮回答' }])
  assert.equal(sent.messages.at(-1).content, '解释闭包')
  assert.equal(sent.messages.filter((m) => m.content === '解释闭包').length, 1)
  assert.equal(result.messages[0].agentId, 'qa')
  assert.equal(result.messages[0].kind, 'text')
  assert.match(result.messages[0].text, /## 闭包/)
  assert.equal(deltas.length, 2)
  assert.equal(sent.messages.some((m) => /不发送|qa-secret/.test(m.content)), false)
  assert.equal(JSON.stringify(sent).includes('qa-secret'), false)
})

test('AI 问答上下文只保留文本对话，并限制历史条数', () => {
  const messages = buildQaMessages({
    message: '现在',
    task: { messages: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', kind: 'text', text: `消息${i}` })) },
  })
  assert.equal(messages.length, 1 + 12 + 1)
  assert.equal(messages.at(-1).content, '现在')
  assert.equal(messages[1].content, '消息18')
})

test('只上传附件未填写文字时，各模式使用对应 Agent 的默认指令', () => {
  assert.equal(defaultAttachmentPrompt(null), '请阅读并总结这份附件内容。')
  assert.equal(defaultAttachmentPrompt('auto'), '请阅读并总结这份附件内容。')
  assert.equal(defaultAttachmentPrompt('qa'), '请阅读并总结附件内容。')
  assert.equal(defaultAttachmentPrompt('resume'), '分析我的简历')
  assert.equal(defaultAttachmentPrompt('interviewer'), '请出一道面试题')
  assert.equal(defaultAttachmentPrompt('coach'), '复盘最近练习')
  assert.equal(defaultAttachmentPrompt('job'), '帮我分析岗位匹配度')
  assert.deepEqual(resolveAgentSelection('resume', defaultAttachmentPrompt('resume')), { agentId: 'resume', skillId: 'resume.analyze' })
  assert.deepEqual(resolveAgentSelection('interviewer', defaultAttachmentPrompt('interviewer')), { agentId: 'interviewer', skillId: 'interview.quick' })
  assert.deepEqual(resolveAgentSelection('coach', defaultAttachmentPrompt('coach')), { agentId: 'coach', skillId: 'coach.review' })
  assert.deepEqual(resolveAgentSelection('job', defaultAttachmentPrompt('job')), { agentId: 'job', skillId: 'job.match' })
  assert.deepEqual(resolveAgentSelection('qa', defaultAttachmentPrompt('qa')), { agentId: 'qa', skillId: 'qa.chat' })
})

test('Markdown 解析：标题、列表、代码块、表格与安全链接，不解析原始 HTML', () => {
  const source = [
    '## 标题 **重点**',
    '',
    '段落含 `code`、~~删除~~ 与 [链接](https://example.com)。',
    '',
    '- 第一项',
    '- 第二项',
    '',
    '1. 有序一',
    '2. 有序二',
    '',
    '| 名称 | 分数 |',
    '| :--- | ---: |',
    '| 张三 | 90 |',
    '',
    '```js',
    'const a = 1 < 2',
    '```',
    '',
    '> 引用',
    '',
    '---',
    '',
    '<script>alert(1)</script>',
  ].join('\n')
  assert.equal(isMarkdown(source), true)
  assert.equal(isMarkdown('普通纯文本，没有任何格式'), false)
  const blocks = parseBlocks(source)
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'list', 'list', 'table', 'code', 'quote', 'hr', 'paragraph'])
  assert.equal(blocks[0].level, 2)
  assert.equal(blocks[2].ordered, false)
  assert.equal(blocks[3].ordered, true)
  assert.deepEqual(blocks[4].headers, ['名称', '分数'])
  assert.deepEqual(blocks[4].align, ['left', 'right'])
  assert.deepEqual(blocks[4].rows, [['张三', '90']])
  assert.equal(blocks[5].lang, 'js')
  assert.equal(blocks[5].text, 'const a = 1 < 2')
  assert.equal(blocks[8].text, '<script>alert(1)</script>')
  const inline = parseInline('前 `a` **粗** *斜* [ok](https://example.com) [bad](javascript:alert(1))')
  assert.deepEqual(inline.filter((t) => t.type !== 'text').map((t) => t.type), ['code', 'strong', 'em', 'link'])
  assert.equal(inline.find((t) => t.type === 'link').href, 'https://example.com')
  assert.equal(inline.some((t) => t.type === 'link' && t.href.startsWith('javascript')), false)
  assert.ok(inline.filter((t) => t.type === 'text').map((t) => t.text).join('').includes('javascript:alert(1)'))
})

test('Markdown 未闭合代码块也能解析到结尾', () => {
  const blocks = parseBlocks('说明\n\n```py\nprint(1)\n')
  assert.deepEqual(blocks.map((b) => b.type), ['paragraph', 'code'])
  assert.equal(blocks[1].text, 'print(1)')
})


test('流式输出节奏：长文本分块递增，短文本收尾，等待可被中止', async () => {
  assert.equal(nextChunkSize(0), 0)
  assert.equal(nextChunkSize(-1), 0)
  assert.equal(nextChunkSize(10), 3)
  assert.equal(nextChunkSize(200), 8)
  assert.equal(nextChunkSize(500), 14)
  assert.equal(nextChunkSize(1000), 24)
  assert.equal(nextChunkSize(5000), 48)
  assert.equal(nextRevealedText('', 0), '')
  assert.equal(nextRevealedText('abcdef', 6), 'abcdef')
  assert.equal(nextRevealedText('abcdef', 99), 'abcdef')
  const full = '这是一段用于测试逐字流式展示的较长回答。'.repeat(40)
  let shown = ''
  let frames = 0
  while (shown.length < full.length) {
    const next = nextRevealedText(full, shown.length)
    assert.ok(next.length > shown.length)
    assert.ok(full.startsWith(next))
    shown = next
    frames += 1
  }
  assert.equal(shown, full)
  assert.ok(frames > 5, '长文本应分成多帧展示')
  assert.ok(REVEAL_INTERVAL_MS > 0)
  const controller = new AbortController()
  const started = Date.now()
  const wait = abortableSleep(5000, controller.signal)
  setTimeout(() => controller.abort(), 20)
  await wait
  assert.ok(Date.now() - started < 1000)
  const done = new AbortController()
  done.abort()
  const t0 = Date.now()
  await abortableSleep(5000, done.signal)
  assert.ok(Date.now() - t0 < 200)
})


test('思考过程状态：传入非法 lines 不抛错，进入 writing 不改变标题，清理只删除当前任务', () => {
  const first = setThinkingStage({}, 't1', 'understand', '理解需求', ['收到消息', '', '提取目标'])
  assert.deepEqual(first.t1.lines, ['收到消息', '提取目标'])
  const safe = setThinkingStage(first, 't1', 'agent', '思考中', undefined)
  assert.deepEqual(safe.t1.lines, [])
  assert.equal(safe.t1.phase, 'agent')
  const writing = markThinkingWriting(safe, 't1')
  assert.equal(writing.t1.status, 'writing')
  assert.equal(writing.t1.title, '思考中')
  assert.equal(markThinkingWriting(writing, 't1'), writing)
  const other = setThinkingStage(writing, 't2', 'router', '调度', ['分析'])
  const cleared = clearThinkingStage(other, 't1')
  assert.equal(cleared.t1, undefined)
  assert.ok(cleared.t2)
  assert.equal(clearThinkingStage({}, 'missing').t2, undefined)
})
