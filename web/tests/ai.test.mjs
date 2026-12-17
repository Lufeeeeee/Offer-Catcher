import test from 'node:test'
import assert from 'node:assert/strict'
import {
  interviewerSystemPrompt,
  isRemoteBlocked,
  partialQuestion,
  remoteCandidateAnswer,
  remoteHint,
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
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm', enableSearch: true }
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

test('remoteCandidateAnswer：空泛超长代答被截断并触发重写，取质量更高版', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const vague = '面对这个问题，我会从整体架构出发，综合考虑高可用、可扩展、可观测与可回滚，结合团队实际情况制定方案，确保系统稳定运行，持续优化迭代，最终达成业务目标。'.repeat(6)
  const good = '我负责订单接口限流。首先用 Redis 加 Lua 做分布式限流，然后压测验证，峰值 QPS 从 800 提升到 5000，延迟从 200ms 降到 80ms。'
  const originalFetch = globalThis.fetch
  let calls = 0
  try {
    globalThis.fetch = async () => {
      calls += 1
      return { ok: true, json: async () => ({ choices: [{ message: { content: calls === 1 ? vague : good } }] }) }
    }
    const answer = await remoteCandidateAnswer({ aiSettings, summary: null, question: '说说你做的限流？' })
    assert.equal(answer, good, '应取重写后的高质量版')
    assert.equal(calls, 2, '质量不达标应触发一次重写')
    calls = 0
    globalThis.fetch = async () => {
      calls += 1
      return { ok: true, json: async () => ({ choices: [{ message: { content: vague } }] }) }
    }
    const clamped = await remoteCandidateAnswer({ aiSettings, summary: null, question: 'q' })
    assert.ok(clamped && clamped.length <= 260, `截断后长度 ${clamped && clamped.length}`)
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('remoteHint：返回思路提示、超长截断、失败返回 null 且不计熔断', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '可以按背景、做法、结果三步展开，结合简历里的限流项目说说阈值怎么定的。' } }] }) })
    const hint = await remoteHint({ aiSettings, summary: null, question: '你的限流阈值怎么定的？' })
    assert.ok(hint && hint.includes('背景'), `提示内容：${hint}`)
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'x'.repeat(200) } }] }) })
    assert.equal((await remoteHint({ aiSettings, summary: null, question: 'q' })).length, 120, '超长提示应截断')
    globalThis.fetch = async () => { throw new Error('down') }
    assert.equal(await remoteHint({ aiSettings, summary: null, question: 'q' }), null)
    assert.equal(isRemoteBlocked(), false, '提示失败不应计熔断')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('429 限流不计熔断：连续两次限流后仍允许远程请求', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const summary = { education: '', skills: [], projects: [], work: [], targetRole: '' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls += 1; return { ok: false, status: 429 } }
  try {
    const args = { aiSettings, summary, settings, tier: 2, history: [], asked: new Set() }
    assert.equal(await remoteQuestion(args), null)
    assert.equal(await remoteQuestion(args), null)
    assert.equal(isRemoteBlocked(), false, '限流不应触发熔断')
    assert.equal(calls, 2, '限流后仍应发起远程请求')
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('出题返回本轮评分；内容不合格重试不计熔断，仅网络错误计熔断', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm', enableSearch: true }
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

test('changing to local mode during the remote question never retries with the old provider', async () => {
  resetRemoteBreaker()
  const originalFetch = globalThis.fetch
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm' }
  const summary = { education: '', skills: [], projects: [], work: [], targetRole: '' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'medium' }
  let transportEnabled = true
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    transportEnabled = false
    return { ok: true, json: async () => ({ choices: [{ message: { content: '短' } }] }) }
  }
  try {
    assert.equal(await remoteQuestion({ aiSettings, summary, settings, tier: 2, history: [], asked: new Set(), allowed: () => transportEnabled }), null)
    assert.equal(calls, 1)
    assert.equal(isRemoteBlocked(), false)
  } finally {
    globalThis.fetch = originalFetch
    resetRemoteBreaker()
  }
})

test('researchRole：联网研究携带 enable_search，返回归一化 brief', async () => {
  resetRemoteBreaker()
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm', enableSearch: true }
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
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm', enableSearch: true }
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
  const aiSettings = { provider: 'custom', baseURL: 'http://localhost:9/v1', apiKey: 'k', model: 'm', enableSearch: true }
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

test('出题配比 prompt：非技术岗禁止技术追问，技术岗限定比例，均注入通用高频题库', () => {
  const summary = { education: '本科', skills: ['Python', '办公软件'], projects: [], work: [], targetRole: '行政助理' }
  const settings = { companyMode: 'general', company: '', role: '行政助理', difficulty: 'auto' }
  const prompt = interviewerSystemPrompt(summary, settings, 2)
  assert.ok(prompt.includes('第一个问题固定为开场问候') && prompt.includes('自我介绍'), '开场应为问候+自我介绍，不得直接追问项目')
  assert.ok(prompt.includes('禁止追问编程'), '非技术岗应禁止技术追问')
  assert.ok(prompt.includes('通用高频问题参考'), '应注入通用高频题库')
  assert.ok(prompt.includes('职业规划') && prompt.includes('矛盾'), '题库应含职业规划与冲突处理类问题')
  const techSummary = { ...summary, targetRole: '后端开发工程师' }
  const techPrompt = interviewerSystemPrompt(techSummary, { ...settings, role: '后端开发工程师' }, 2)
  assert.ok(techPrompt.includes('不超过总问题数的一半'), '技术岗应限定技术题比例')
  assert.ok(!techPrompt.includes('禁止追问编程'), '技术岗不应禁止技术追问')
  assert.ok(techPrompt.includes('通用高频问题参考'), '技术岗也应注入通用题库')
})

test('地狱档远程 prompt 严格但专业克制：含「对不起，下一位」，不使用毒舌/讽刺/情绪化表达', () => {
  const summary = { education: '本科', skills: ['React'], projects: [{ name: '项目', detail: '限流' }], work: [], targetRole: '前端开发工程师' }
  const settings = { companyMode: 'general', company: '', role: '', difficulty: 'hell' }
  const hell = interviewerSystemPrompt(summary, settings, 4)
  assert.ok(hell.includes('标准严格'))
  assert.ok(hell.includes('对不起，下一位'))
  assert.ok(hell.includes('不得讽刺、贬低、辱骂或人身攻击'))
  assert.ok(!/你毒舌刻薄|毫不留情地讽刺|讽刺施压/.test(hell), '地狱档提示词不应要求情绪化讽刺')
  for (const tier of [1, 2, 3, 4]) {
    const prompt = interviewerSystemPrompt(summary, settings, tier)
    assert.ok(prompt.includes('对事不对人'))
    assert.ok(!/毒舌|刻薄/.test(prompt), `档位 ${tier} 不应出现毒舌/刻薄人格`)
  }
  const novice = interviewerSystemPrompt(summary, settings, 1)
  assert.ok(novice.includes('鼓励型导师'))
})
