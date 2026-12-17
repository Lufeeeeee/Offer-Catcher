import test from 'node:test'
import assert from 'node:assert/strict'
import { resumeAnalyze, resumeModify } from '../src/lib/agents/resumeAdapter.js'
import { interviewerHint, interviewerQuickQuestion } from '../src/lib/agents/interviewerAdapter.js'
import { coachAdvice, coachReview } from '../src/lib/agents/coachAdapter.js'
import { deletePracticeHistory, upsertPracticeHistory } from '../src/lib/practiceHistory.js'

const SETTINGS = { provider: 'custom', baseURL: 'https://adapter.example/v1', apiKey: 'adapter-secret', model: 'adapter-model' }
const LOCAL = { provider: 'local' }
const modelResponse = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) })
const SUMMARY = { education: '本科', skills: ['React'], projects: [], work: [], targetRole: '前端', rawText: '教育背景\n本科\n专业技能\nReact' }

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

const reviewCtx = { summary: SUMMARY, aiSettings: SETTINGS }
function assertReviewStopped(result) {
  assert.deepEqual(Object.keys(result), ['messages'])
  assert.equal(result.messages.length, 1)
  assert.equal(result.messages[0].kind, 'text')
  assert.ok(result.messages[0].text.trim())
}

test('resumeAnalyze 只发送当前正文，明确就绪且无阻碍才放行', async (t) => {
  let sent
  useFetch(t, async (_, init) => {
    sent = JSON.parse(init.body).messages
    return modelResponse('{"ready":true,"blockers":[]}')
  })
  const result = await resumeAnalyze({ ...reviewCtx, task: { context: { resumeInfo: { name: '历史姓名' } } } })
  assert.deepEqual(sent.filter((m) => m.role === 'user'), [{ role: 'user', content: SUMMARY.rawText }])
  assert.ok(!JSON.stringify(sent).includes('历史姓名'))
  assert.equal(result.readyForInterview, true)
  assert.deepEqual(result.messages.map((m) => m.kind), ['text'])
  assert.equal(result.contextPatch, undefined)
})

test('resumeAnalyze 展示具体修正建议，有阻碍时即使模型声称就绪也不放行', async (t) => {
  const issue = '项目经历没有说明个人贡献，请补充你实际负责的功能。'
  let ready
  useFetch(t, async () => modelResponse(JSON.stringify({ ready, blockers: [issue] })))
  for (ready of [false, true]) {
    const result = await resumeAnalyze(reviewCtx)
    assertReviewStopped(result)
    assert.ok(result.messages[0].text.includes(issue))
  }
})

test('resumeAnalyze 非法结构、否定结论或网络错误均不放行', async (t) => {
  let output
  useFetch(t, async () => { if (!output) throw new Error('offline'); return modelResponse(output) })
  for (output of ['非 JSON', '{}', '{"blockers":[]}', '{"ready":"true","blockers":[]}', '{"ready":true}', '{"ready":true,"blockers":[""]}', '{"ready":false,"blockers":[]}', undefined]) {
    assertReviewStopped(await resumeAnalyze(reviewCtx))
  }
})

test('resumeAnalyze 无正文或未配置模型时不发送请求，不放行', async (t) => {
  let calls = 0
  useFetch(t, async () => { calls++; throw new Error('不应请求网络') })
  for (const summary of [null, {}, { rawText: '  ' }]) assertReviewStopped(await resumeAnalyze({ ...reviewCtx, summary }))
  assertReviewStopped(await resumeAnalyze({ ...reviewCtx, aiSettings: LOCAL }))
  assert.equal(calls, 0)
})

test('resumeModify 优先用 task.context.resumeInfo，变更产出 file-change 卡与 contextPatch', async (t) => {
  useLocalStorage(t, memoryStorage())
  let calls = 0
  useFetch(t, async () => { calls += 1; return modelResponse(JSON.stringify({ reply: '已把求职意向改为前端工程师', changes: { intent: '前端工程师' } })) })
  const ctx = { message: '把求职意向改为前端工程师', aiSettings: SETTINGS, task: { context: { resumeInfo: { name: '林然', intent: '软件开发' } }, messages: [] } }
  const result = await resumeModify(ctx)
  assert.equal(calls, 1)
  assert.equal(result.messages[0].kind, 'text')
  const card = result.messages.find((m) => m.kind === 'file-change')
  assert.ok(card)
  assert.deepEqual(card.payload.changedFields, [{ field: 'intent', label: '求职意向' }])
  assert.equal(result.contextPatch.resumeInfo.intent, '前端工程师')
  assert.equal(result.contextPatch.resumeInfo.name, '林然')
})

test('resumeModify 无简历：引导生成 + handoff，零模型调用', async (t) => {
  useLocalStorage(t, memoryStorage())
  let calls = 0
  useFetch(t, async () => { calls += 1; throw new Error('不应请求网络') })
  const result = await resumeModify({ message: '把姓名改为张三', aiSettings: SETTINGS, task: { context: {}, messages: [] }, summary: null })
  assert.equal(calls, 0)
  assert.equal(result.messages[0].kind, 'text')
  const handoff = result.messages.find((m) => m.kind === 'handoff')
  assert.equal(handoff.payload.target, 'resume-modal')
  assert.equal(handoff.payload.skillId, 'resume.generate')
})

test('interviewerQuickQuestion 远程失败回退本地 firstQuestion', async (t) => {
  useLocalStorage(t, memoryStorage())
  useFetch(t, async () => { throw new Error('网络不可用') })
  const result = await interviewerQuickQuestion({ message: '出一道面试题', aiSettings: SETTINGS, summary: SUMMARY, task: { context: {}, messages: [] } })
  const question = result.messages.find((m) => m.kind === 'question')
  assert.ok(question)
  assert.equal(question.payload.source, 'local')
  assert.ok(question.payload.question.includes('面试官'))
  assert.ok(result.messages.some((m) => m.kind === 'handoff' && m.payload.target === 'classic-configure'))
})

test('interviewerQuickQuestion 无简历：引导上传，不出题、零模型调用', async (t) => {
  useLocalStorage(t, memoryStorage())
  let calls = 0
  useFetch(t, async () => { calls += 1; throw new Error('不应请求网络') })
  const result = await interviewerQuickQuestion({ message: '出一道题', aiSettings: SETTINGS, summary: null, task: { context: {}, messages: [] } })
  assert.equal(calls, 0)
  assert.equal(result.messages.some((m) => m.kind === 'question'), false)
  assert.ok(result.messages.some((m) => m.kind === 'handoff' && m.payload.target === 'classic-upload'))
})

test('coachReview 无历史：引导开始面试', async (t) => {
  useLocalStorage(t, memoryStorage())
  const result = await coachReview({ message: '复盘上次面试', aiSettings: LOCAL, summary: SUMMARY, args: {} })
  assert.equal(result.messages[0].kind, 'text')
  assert.ok(result.messages.some((m) => m.kind === 'handoff' && m.payload.target === 'classic-configure'))
})

test('coachReview 有历史：产出 coach-summary 卡并现算五维分', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  upsertPracticeHistory({
    id: 'p1', eligible: true, createdAt: 100,
    settings: { role: '前端', companyMode: 'general' },
    rounds: [{ q: '你在这个项目里负责什么？', a: '我负责报名页，用React重构了表单，转化率提升20%。', tier: 2 }],
    report: { overview: { rounds: 1, finalTier: 2 }, suggestions: ['补充实际做法。'] },
  }, store)
  const result = await coachReview({ message: '复盘上次面试', aiSettings: LOCAL, summary: SUMMARY, args: {} })
  const card = result.messages.find((m) => m.kind === 'coach-summary')
  assert.ok(card)
  assert.equal(card.payload.entryId, 'p1')
  assert.ok(card.payload.scores)
  assert.deepEqual(Object.keys(card.payload.scores).sort(), ['expression', 'quantification', 'resilience', 'structure', 'technical'])
  assert.ok(result.messages.some((m) => m.kind === 'handoff' && m.payload.target === 'history-report' && m.payload.args.entryId === 'p1'))
})

test('coachReview 保留历史评分与升档判断，不用当前简历或模型重新算分', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const scores = { technical: 74, expression: 81, resilience: 64, quantification: 58, structure: 75 }
  const readiness = { status: 'repeat', currentTier: 2, reason: '先解释日志是怎么选的。', round: 1, quote: '我用日志验证结果' }
  const { entries: [entry] } = upsertPracticeHistory({
    id: 'scored', eligible: true, createdAt: 100,
    rounds: [{ q: '在这个项目里你做了什么？', a: '我用日志验证结果。', tier: 2 }],
    report: { scores, readiness, overview: { rounds: 1, avgQuality: 77, finalTier: 2, semanticRounds: 1 } },
  }, store)
  const card = (await coachReview({ aiSettings: LOCAL, summary: SUMMARY, args: { entryId: entry.id } })).messages.find((m) => m.kind === 'coach-summary')
  assert.deepEqual(card.payload.scores, scores)
  assert.deepEqual(card.payload.readiness, readiness)
  assert.deepEqual(card.payload.overview, entry.report.overview)
})

test('coachReview 不为纯概念历史记录补造五维分', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  for (const id of ['legacy', 'new']) {
    upsertPracticeHistory({
      id, eligible: true, createdAt: 100,
      rounds: [{ q: '什么是缓存穿透？', a: '缓存穿透指查询不存在的数据。', tier: 2 }],
      report: { overview: { finalTier: 2 }, ...(id === 'new' ? { readiness: { status: 'insufficient', reason: '概念题未核实正确性。' } } : {}) },
    }, store)
    const card = (await coachReview({ aiSettings: LOCAL, args: { entryId: id } })).messages.find((m) => m.kind === 'coach-summary')
    assert.equal(card.payload.scores, undefined)
    assert.equal(card.payload.readiness.status, 'insufficient')
  }
})

function savePractice(store, id, createdAt) {
  const round = { q: `${id} 专属原题：你如何核对结果？`, a: `${id} 专属回答：我用两份模拟样本核对了结果。`, tier: 2 }
  assert.equal(upsertPracticeHistory({
    id, eligible: true, createdAt, settings: { companyMode: 'general' }, rounds: [round], report: { overview: { finalTier: 2 } },
  }, store).ok, true)
  return round
}

test('教练复盘和建议：指定记录已删除时不使用另一场，也不调用模型', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  savePractice(store, 'removed', 100)
  savePractice(store, 'remaining', 200)
  assert.equal(deletePracticeHistory('removed', store).ok, true)
  let calls = 0
  useFetch(t, async () => { calls++; throw new Error('不应请求网络') })
  for (const adapter of [coachReview, coachAdvice]) {
    for (const aiSettings of [SETTINGS, LOCAL]) {
      const { messages } = await adapter({ summary: SUMMARY, aiSettings, args: { entryId: 'removed' }, message: '如何改进？' })
      assert.deepEqual(messages.map((m) => m.kind), ['text'])
      assert.match(messages[0].text, /找不到指定的记录/)
    }
  }
  assert.equal(calls, 0)
})

test('教练复盘和建议分别只发指定或最近一场问答；空历史交由基础识别且不发请求', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const old = savePractice(store, 'older', 100)
  const recent = savePractice(store, 'latest', 200)
  const requests = []
  let reply
  useFetch(t, async (_, init) => {
    requests.push(JSON.parse(init.body).messages.at(-1).content)
    return modelResponse(reply)
  })
  const ctx = { aiSettings: SETTINGS, summary: SUMMARY, message: '该怎么练习回答？' }
  for (const [args, expectedId, chosen, excluded] of [[{ entryId: 'older' }, 'older', old, recent], [{}, 'latest', recent, old]]) {
    reply = '{"comment":"先说明核对依据。","suggestions":[]}'
    const review = await coachReview({ ...ctx, args })
    assert.equal(review.messages.find((m) => m.kind === 'coach-summary').payload.entryId, expectedId)
    assert.equal(review.messages.find((m) => m.kind === 'handoff').payload.args.entryId, expectedId)
    reply = '先说明你如何选择核对样本。'
    assert.equal((await coachAdvice({ ...ctx, args })).messages[0].text, reply)
    for (const prompt of requests.slice(-2)) {
      assert.ok(prompt.includes(chosen.q) && prompt.includes(chosen.a))
      assert.ok(!prompt.includes(excluded.q) && !prompt.includes(excluded.a))
    }
  }
  deletePracticeHistory('older', store)
  deletePracticeHistory('latest', store)
  const fallback = await coachAdvice(ctx)
  assert.deepEqual(fallback.messages.map((m) => m.agentId), ['basic'])
  assert.match(fallback.messages[0].text, /还没有可复盘的练习记录/)
  assert.equal(requests.length, 4)
})

test('作答提示和针对性建议遇到离线或远程失败，只提供标明范围的通用帮助', async (t) => {
  const store = memoryStorage()
  useLocalStorage(t, store)
  const round = savePractice(store, 'practice', 100)
  let calls = 0
  useFetch(t, async () => { calls++; throw new Error('网络不可用') })
  const task = { messages: [{ id: 'q1', kind: 'question', payload: { question: round.q } }] }
  for (const aiSettings of [LOCAL, SETTINGS]) {
    const hint = await interviewerHint({ args: { questionId: 'q1' }, aiSettings, summary: SUMMARY, task })
    assert.deepEqual(hint.messages.map((m) => [m.agentId, m.kind]), [['basic', 'text']])
    assert.match(hint.messages[0].text, /无法生成针对本题的提示/)
    const advice = await coachAdvice({ args: { entryId: 'practice' }, aiSettings, message: '怎么改进？' })
    assert.deepEqual(advice.messages.map((m) => [m.agentId, m.kind]), [['basic', 'text']])
    assert.match(advice.messages[0].text, /无法给出针对这场练习的建议/)
    assert.ok(!JSON.stringify([hint, advice]).includes(round.a))
    if (aiSettings === LOCAL) assert.equal(calls, 0)
  }
  assert.equal(calls, 2)
})
