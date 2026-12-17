import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENTS, resolveExplicitRoute } from '../src/lib/agents/registry.js'
import { routeMessage } from '../src/lib/agents/router.js'
import { interviewerHint, interviewerQuickQuestion } from '../src/lib/agents/interviewerAdapter.js'

const REMOTE = { provider: 'custom', baseURL: 'https://model.invalid/v1', apiKey: 'test-only', model: 'mock' }
const LOCAL = { provider: 'local' }
const SUMMARY = { targetRole: '前端工程师', education: '本科', skills: ['React'], projects: [], work: [] }
const card = (id, question) => ({ id, role: 'assistant', agentId: 'interviewer', kind: 'question', payload: { question } })
const selected = card('q-a', '你在模拟预约系统中如何排查重复提交？')
const newer = card('q-b', '你会如何向设计团队解释布局的变化？')
const answer = '我在记录中比对同一批请求的编号，再检查重复提交时的时间差。'
const round = { q: '另一场练习的专属问题', a: '另一场练习的专属回答' }
const note = { id: 'note', role: 'user', kind: 'text', text: '同任务中与本题无关的原文' }
const ctx = {
  summary: SUMMARY, aiSettings: REMOTE, message: answer, resumeFileName: '模拟材料.pdf',
  task: { messages: [selected, note, newer] }, rounds: [round], currentQuestion: '完整面试当前题',
  history: [{ id: 'other', rounds: [{ q: '独立存档原题', a: '独立存档原答' }] }],
}
const explicit = (skillId, questionId) => resolveExplicitRoute({ agentId: 'interviewer', skillId, questionId })

// 接管所有 fetch；保留真实出题校验／重试路径，断言发给模型的实际 messages。
function mockModel(t, ...replies) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    calls.push(JSON.parse(body).messages)
    const reply = replies.shift()
    if (reply === undefined) throw new Error('未预期的模型请求')
    const content = typeof reply === 'string' ? reply : JSON.stringify(reply)
    return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) }
  })
  return calls
}

test('手选技能校验归属、沿用注册表的执行方式，只允许两种面试技能绑定题卡', (t) => {
  const calls = mockModel(t)
  for (const { id: agentId, skills } of AGENTS) {
    for (const skill of skills) {
      const route = resolveExplicitRoute({
        agentId, skillId: skill.id, questionId: ' q-a ', mode: 'invalid', target: 'invalid',
        args: { questionId: 'other', entryId: 'private', arbitrary: true },
      })
      assert.ok(route.ok && route.reason)
      assert.equal(route.agentId, agentId)
      assert.equal(route.skillId, skill.id)
      assert.equal(route.skill, skill)
      assert.equal(route.mode, skill.mode)
      assert.deepEqual(route.args, ['interview.quick', 'interview.hint'].includes(skill.id) ? { questionId: 'q-a' } : {})
    }
  }
  for (const invalid of [undefined, null, {}, { agentId: 'resume', skillId: 'interview.quick' }, { agentId: 'coach', skillId: 'unknown' }]) {
    assert.equal(resolveExplicitRoute(invalid), null)
  }
  assert.deepEqual(resolveExplicitRoute({ agentId: 'interviewer', skillId: 'interview.quick', args: { questionId: selected.id } }).args, {})
  for (const id of [undefined, null, '  ', 123, {}]) assert.deepEqual(explicit('interview.hint', id).args, {})
  assert.equal(calls.length, 0)
})

test('自动分发不能用模型猜测的题号冒充手动点选', async (t) => {
  const choices = ['interview.quick', 'interview.hint'].map((skillId) => ({ agentId: 'interviewer', skillId, args: { questionId: selected.id } }))
  const calls = mockModel(t, ...choices)
  for (const choice of choices) {
    const route = await routeMessage({ message: '我需要一回仿真的面试环节', aiSettings: REMOTE })
    assert.equal(route.skillId, 'basic.reply', choice.skillId)
    assert.equal(route.args.questionId, undefined)
  }
  assert.equal(calls.length, choices.length)
})

test('按题追问只发送所选旧题与本次回答；模型原样重问会重试，卡片保留来源', async (t) => {
  const next = '你怎样区分重复提交与两次合法的连续预约？'
  const calls = mockModel(t, { question: selected.payload.question }, { question: next })
  const { args } = explicit('interview.quick', selected.id)
  const result = await interviewerQuickQuestion({ ...ctx, args })
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].slice(1, -1), [
    { role: 'assistant', content: selected.payload.question }, { role: 'user', content: answer },
  ])
  assert.match(calls[0].at(-1).content, /追问/)
  const wire = JSON.stringify(calls)
  for (const excluded of [newer.payload.question, note.text, round.q, round.a, ctx.currentQuestion, '独立存档原题', '独立存档原答', ctx.resumeFileName]) {
    assert.ok(!wire.includes(excluded), `不应发送：${excluded}`)
  }
  const payload = result.messages.find((m) => m.kind === 'question').payload
  assert.equal(payload.source, 'remote')
  assert.equal(payload.question, next)
  assert.equal(payload.replyTo, selected.id)
  assert.equal(payload.resumeFileName, ctx.resumeFileName)
})

test('重复原题的第一小问或未启用模型时，本地根据回答追问，不再出开场自我介绍', async (t) => {
  const parent = card('q-cache', '你会怎样定位缓存中的陈旧数据？可以如何验证你的判断？')
  const calls = mockModel(t, { question: parent.payload.question }, { question: parent.payload.question })
  for (const aiSettings of [REMOTE, LOCAL]) {
    const result = await interviewerQuickQuestion({
      ...ctx, aiSettings, args: { questionId: parent.id }, task: { messages: [parent] }, message: '我检查了 Redis 的缓存键和过期时间。',
    })
    const payload = result.messages.find((m) => m.kind === 'question').payload
    assert.equal(payload.replyTo, parent.id)
    assert.equal(payload.source, 'local')
    assert.match(payload.question, /Redis|缓存/i)
    assert.ok(!parent.payload.question.includes(payload.question))
    assert.doesNotMatch(payload.question, /自我介绍/)
  }
  assert.equal(calls.length, 2)
})

test('只拦要求从头做自我介绍的开场，不拦引用介绍内容的远程追问', async (t) => {
  const intro = card('intro', '请介绍一段跟申请岗位有关的真实经历。')
  const next = '你在自我介绍中提到核对请求编号，是怎样判断编号重复的？'
  const calls = mockModel(t, { question: '你好，请你先做一个简短的自我介绍。' }, { question: next })
  const scoped = { ...ctx, task: { messages: [intro] }, args: { questionId: intro.id } }
  const fallback = (await interviewerQuickQuestion(scoped)).messages[0].payload
  assert.equal(fallback.source, 'local')
  assert.doesNotMatch(fallback.question, /自我介绍/)
  const accepted = (await interviewerQuickQuestion(scoped)).messages[0].payload
  assert.equal(accepted.source, 'remote')
  assert.equal(accepted.question, next)
  assert.equal(calls.length, 2)
})

test('指定题卡缺失时不改用其他题卡或完整面试；空回答也不触发追问', async (t) => {
  const calls = mockModel(t)
  for (const adapter of [interviewerQuickQuestion, interviewerHint]) {
    for (const questionId of ['deleted', note.id]) {
      const { messages } = await adapter({ ...ctx, args: { questionId } })
      assert.deepEqual(messages.map((m) => m.kind), ['text'])
      assert.match(messages[0].text, /当前任务.*找不到.*题/)
    }
  }
  const empty = await interviewerQuickQuestion({ ...ctx, message: ' ', args: { questionId: selected.id } })
  assert.deepEqual(empty.messages.map((m) => m.kind), ['text'])
  assert.match(empty.messages[0].text, /回答/)
  assert.equal(calls.length, 0)
})

test('提示遵守指定题卡；未指定时依次用最近题卡、完整面试轮次或当前题', async (t) => {
  const hint = '先描述你发现的问题，再说明验证判断时用到的证据。'
  const calls = mockModel(t, hint, hint, hint, hint)
  const cases = [
    [{ args: explicit('interview.hint', selected.id).args }, selected.payload.question],
    [{}, newer.payload.question],
    [{ task: { messages: [] } }, round.q],
    [{ task: null, rounds: [] }, ctx.currentQuestion],
  ]
  for (const [overrides, question] of cases) {
    const { messages } = await interviewerHint({ ...ctx, ...overrides })
    assert.equal(messages[0].text, hint)
    assert.deepEqual(calls.at(-1).filter((m) => m.role === 'user'), [{ role: 'user', content: `面试官当前问题：${question}\n请给提示。` }])
  }
  assert.equal(calls.length, cases.length)
})

test('未绑定题卡的接力仍是首问，不把简历审阅指令当成候选人回答', async (t) => {
  const opening = '你好，请先简单介绍一下你与目标岗位相关的经历。'
  const calls = mockModel(t, { question: opening })
  const { messages } = await interviewerQuickQuestion({ ...ctx, args: {}, message: '分析当前简历' })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].map((m) => m.role), ['system', 'user'])
  assert.match(calls[0].at(-1).content, /生成第一个面试问题/)
  assert.ok(!JSON.stringify(calls).includes('分析当前简历'))
  const payload = messages.find((m) => m.kind === 'question').payload
  assert.equal(payload.question, opening)
  assert.equal(payload.replyTo, undefined)
  assert.equal(payload.resumeFileName, ctx.resumeFileName)
  assert.ok(messages.some((m) => m.kind === 'handoff' && m.payload.target === 'classic-configure'))
})
