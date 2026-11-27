import test from 'node:test'
import assert from 'node:assert/strict'
import {
  interviewerSystemPrompt,
  isRemoteBlocked,
  partialQuestion,
  remoteQuestion,
  researchRole,
  resetRemoteBreaker,
  validateRemoteQuestion,
  verifyQuote,
} from '../src/lib/ai.js'
import { matchRoleKnowledge } from '../src/lib/roleKnowledge.js'

test('远程问题输出校验：长度、markdown、去重；允许两段式追问，超两问截取第一问', () => {
  const asked = new Set(['请说说你的项目。'])
  assert.equal(validateRemoteQuestion('短', asked), null)
  assert.equal(validateRemoteQuestion('a'.repeat(301), asked), null)
  assert.equal(validateRemoteQuestion('**加粗**的问题是什么？', asked), null)
  assert.equal(validateRemoteQuestion('```json\n问题？\n```', asked), null)
  // 两段式追问（2 个问号）现在允许
  assert.equal(validateRemoteQuestion('你做了什么？为什么这样做？', asked), '你做了什么？为什么这样做？')
  // 超过 2 个问号截取第一问
  assert.equal(validateRemoteQuestion('请具体说说你做了什么？为什么这样做？还有补充吗？', asked), '请具体说说你做了什么？')
  assert.equal(validateRemoteQuestion('请说说你的项目。', asked), null)
  assert.equal(validateRemoteQuestion('请具体说说你负责的限流方案。', asked), '请具体说说你负责的限流方案。')
  assert.equal(validateRemoteQuestion('请说说你的项目。', new Set()), '请说说你的项目。')
})

test('引文核验：逐字出现、去空白比对、长度上限', () => {
  const answer = '我负责限流模块，通过 Redis 实现集中计数。'
  assert.ok(verifyQuote('通过 Redis 实现集中计数', answer))
  assert.ok(verifyQuote('通过Redis实现集中计数', answer))
  assert.ok(!verifyQuote('我设计了消息队列', answer))
  assert.ok(!verifyQuote('x'.repeat(41), 'x'.repeat(50)))
  assert.ok(!verifyQuote('', answer))
})

test('熔断：连续 2 次失败后本场不再发起请求，重置后恢复', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'remote', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const summary = { education: '', skills: [], projects: [], work: [], targetRole: '' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  let calls = 0
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { calls += 1; throw new Error('network down') }
  try {
    const args = { aiSettings, summary, settings, tier: 2, history: [], asked: new Set() }
    assert.equal(await remoteQuestion(args), null)
    assert.equal(isRemoteBlocked(), false)
    assert.equal(await remoteQuestion(args), null)
    assert.equal(isRemoteBlocked(), true)
    const before = calls
    assert.equal(await remoteQuestion(args), null)
    assert.equal(calls, before, '熔断后不应再发起网络请求')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
  assert.equal(isRemoteBlocked(), false)
})

test('出题返回本轮评分；内容不合格重试不计熔断，仅网络错误计熔断', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'remote', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const summary = { education: '', skills: [], projects: [{ name: '项目', detail: '限流' }], work: [], targetRole: '' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  const history = [{ q: '第一个问题？', a: '我用了限流。', tier: 2 }]
  const originalFetch = globalThis.fetch
  const okResponse = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) })
  try {
    globalThis.fetch = async () => okResponse(JSON.stringify({ question: '请说说你的限流方案是如何设计的？', score: 80 }))
    const result = await remoteQuestion({ aiSettings, summary, settings, tier: 2, history, asked: new Set() })
    assert.equal(result.question, '请说说你的限流方案是如何设计的？')
    assert.equal(result.score, 80)
    assert.equal(isRemoteBlocked(), false)

    resetRemoteBreaker()
    let n = 0
    globalThis.fetch = async () => {
      n += 1
      return okResponse(n === 1 ? '**加粗**不合格？' : JSON.stringify({ question: '请具体说说你的限流阈值如何确定？', score: 60 }))
    }
    const r2 = await remoteQuestion({ aiSettings, summary, settings, tier: 2, history, asked: new Set() })
    assert.equal(r2.question, '请具体说说你的限流阈值如何确定？')
    assert.equal(n, 2, '内容不合格应重试一次')
    assert.equal(isRemoteBlocked(), false, '内容不合格不应计入熔断')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('researchRole：联网研究携带 enable_search，返回归一化 brief', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'remote', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const originalFetch = globalThis.fetch
  let body = null
  globalThis.fetch = async (url, options) => {
    body = JSON.parse(options.body)
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ duties: ['起草与归档文件', '制作数据报表'], skills: ['Word', 'Excel'], tasks: ['组织会议'], points: ['细致程度'] }) } }] }) }
  }
  try {
    const brief = await researchRole('文员', aiSettings)
    assert.equal(body.enable_search, true)
    assert.equal(brief.source, 'remote')
    assert.equal(brief.role, '文员')
    assert.deepEqual(brief.duties, ['起草与归档文件', '制作数据报表'])
    assert.equal(isRemoteBlocked(), false)
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('researchRole：网络失败计熔断一次、解析失败不计熔断、关闭联网直接跳过', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'remote', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => { throw new Error('network down') }
    assert.equal(await researchRole('文员', aiSettings), null)
    assert.equal(isRemoteBlocked(), false, '单次失败不触发熔断')
    resetRemoteBreaker()
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '不是 JSON' } }] }) })
    assert.equal(await researchRole('文员', aiSettings), null)
    assert.equal(isRemoteBlocked(), false, '解析失败不计熔断')
    let called = false
    globalThis.fetch = async () => { called = true; throw new Error('should not be called') }
    assert.equal(await researchRole('文员', { ...aiSettings, enableSearch: false }), null)
    assert.equal(called, false, '关闭联网不应发起请求')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('岗位 brief 注入出题 prompt：系统提示词携带职责参考与来源，主调用不带 enable_search', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'remote', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const summary = { education: '本科', skills: ['Excel'], projects: [], work: [], targetRole: '文员' }
  const settings = { companyMode: 'general', company: '', role: '文员', difficulty: 'auto' }
  const brief = matchRoleKnowledge('文员')
  const prompt = interviewerSystemPrompt(summary, settings, 2, brief)
  assert.ok(prompt.includes('岗位职责参考'))
  assert.ok(prompt.includes('归档'))
  const originalFetch = globalThis.fetch
  let system = ''
  let body = null
  globalThis.fetch = async (url, options) => {
    body = JSON.parse(options.body)
    system = body.messages[0].content
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"question":"请说说你如何保证报表数据准确？"}' } }] }) }
  }
  try {
    const result = await remoteQuestion({ aiSettings, summary, settings, tier: 2, history: [], asked: new Set(), roleBrief: brief })
    assert.ok(result.question)
    assert.ok(system.includes('岗位职责参考'))
    assert.ok(system.includes('本地岗位知识库'))
    assert.equal(body.enable_search, undefined, '主出题调用不携带 enable_search')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('partialQuestion：从闭合/未闭合流式 JSON 增量提取 question，非 JSON 返回 null', () => {
  assert.equal(partialQuestion('{"question":"你好，请自我介绍。","score":70}'), '你好，请自我介绍。')
  assert.equal(partialQuestion('{"question":"你好，请自'), '你好，请自')
  assert.equal(partialQuestion('{"question":"带\\"引号\\"的问题'), '带"引号"的问题')
  assert.equal(partialQuestion('纯文本问题，没有 JSON'), null)
  assert.equal(partialQuestion('{"score":70}'), null)
})

test('地狱档远程 prompt 毒舌人格：含「毒舌」与「对不起，下一位」，不再「绝不讽刺」', () => {
  const summary = { education: '本科', skills: ['React'], projects: [{ name: '项目', detail: '限流' }], work: [], targetRole: '前端开发工程师' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'hell' }
  const hell = interviewerSystemPrompt(summary, settings, 4)
  assert.ok(hell.includes('毒舌'), '地狱档应含毒舌人格')
  assert.ok(hell.includes('对不起，下一位'))
  assert.ok(!hell.includes('绝不讽刺'), '不应再保留「绝不讽刺」')
  const novice = interviewerSystemPrompt(summary, settings, 1)
  assert.ok(novice.includes('鼓励型导师'))
  assert.ok(!novice.includes('毒舌'))
})
