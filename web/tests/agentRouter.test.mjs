import test from 'node:test'
import assert from 'node:assert/strict'
import { basicReply } from '../src/lib/agents/basicAdapter.js'
import { routeMessage } from '../src/lib/agents/router.js'

const REMOTE = { provider: 'custom', baseURL: 'https://router.example/v1', apiKey: 'router-secret', model: 'router-model' }
const LOCAL = { provider: 'local' }
const response = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) })
const route = (message, more = {}) => routeMessage({ message, aiSettings: LOCAL, ...more })
const uncertainResume = '这份简历我想另存一份可以编辑的文件'
const uncertainInterview = '我需要一回仿真的面试环节'

function denyFetch(t) {
  return t.mock.method(globalThis, 'fetch', async () => { throw new Error('不应请求网络') })
}

test('制作请求输出简历模板，填回的模板材料在本机派发优化，不把姓名或年龄发给路由模型', async (t) => {
  const fetch = denyFetch(t)
  const generate = await route('帮我制作一份简历', { aiSettings: REMOTE })
  assert.equal(generate.skillId, 'resume.generate')
  assert.equal(generate.mode, 'inline')
  assert.equal(generate.skill.exec, 'resumeTemplate')
  const optimize = await route('姓名：虚构测试稿\n年龄：23\n求职意向：界面测试\n自我评价：想优化简历', { aiSettings: REMOTE })
  assert.equal(optimize.skillId, 'resume.optimize')
  assert.equal(optimize.mode, 'inline')
  assert.equal(optimize.skill.exec, 'resumeOptimizeContent')
  assert.equal(fetch.mock.callCount(), 0)
})

test('问候、产品使用与基础练习在所有模型模式下直接由基础识别回答', async (t) => {
  const fetch = denyFetch(t)
  const cases = new Map([
    ['你好！', /你好/], ['Hello!', /你好/], ['怎么上传简历 PDF？', /回形针/],
    ['怎么开始模拟面试？', /交接卡/], ['怎么配置模型？', /齿轮/],
    ['面试自我介绍怎么说？', /真实经历/], ['如何准备面试？', /岗位要求/],
    ['如何找实习？', /目标岗位/], ['STAR 是什么？', /情境、任务、行动、结果/],
    ['面试后怎么复盘？', /对照自己的原回答/],
  ])
  for (const aiSettings of [LOCAL, REMOTE]) {
    for (const [message, expected] of cases) {
      const result = await route(message, { aiSettings, context: { latestPracticeId: 'unrelated', currentPracticeId: 'current', hasQuestion: true } })
      assert.equal(result.skillId, 'basic.reply', message)
      const { messages } = basicReply({ message, args: result.args })
      assert.deepEqual(messages.map(({ agentId, kind }) => [agentId, kind]), [['basic', 'text']])
      assert.match(messages[0].text, expected)
    }
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('模糊、不支持、否定和多种请求只澄清，不套用上轮意图', async (t) => {
  const fetch = denyFetch(t)
  for (const message of ['帮我弄一下', '明天会下雨吗', '不要复盘我的面试', '生成简历，再开始模拟面试', '我想练习面试']) {
    const result = await route(message, { aiSettings: REMOTE, recentMessages: [{ kind: 'coach-summary', text: '上轮复盘' }] })
    assert.equal(result.skillId, 'basic.reply', message)
    assert.match(basicReply({ message, args: result.args }).messages[0].text, /？$/)
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('明确任务在离线和已授权远程模式均本地派发，保留简历和面试技能的执行方式', async (t) => {
  const fetch = denyFetch(t)
  const cases = [
    ['你好，帮我生成简历', 'resume.generate', 'inline'],
    ['检查一下我的简历', 'resume.analyze', 'inline'],
    ['能不能用这个简历面试？', 'resume.analyze', 'inline'],
    ['把求职意向改为前端工程师', 'resume.modify', 'inline'],
    ['简历模板库', 'resume.templates', 'inline'],
    ['看看历史简历', 'resume.history', 'inline'],
    ['开始模拟面试', 'interview.full', 'handoff'],
    ['请出一道面试题', 'interview.quick', 'inline'],
  ]
  for (const aiSettings of [LOCAL, REMOTE]) {
    for (const [message, skillId, mode] of cases) {
      const result = await route(message, { aiSettings })
      assert.deepEqual([result.skillId, result.mode], [skillId, mode], message)
    }
  }
  const full = await route('开始模拟面试，公司：示例公司，岗位：前端工程师，难度：中等')
  assert.deepEqual(full.args, { company: '示例公司', role: '前端工程师', difficulty: 'medium' })
  assert.equal(fetch.mock.callCount(), 0)
})

test('只在新附件、当前题和已保存练习有效时使用任务语境', async () => {
  assert.equal((await route('帮我看看', { context: { hasNewResume: true } })).skillId, 'resume.analyze')
  assert.equal((await route('帮我看看')).skillId, 'basic.reply')
  assert.equal((await route('这题怎么答？', { context: { hasQuestion: true } })).skillId, 'interview.hint')
  assert.equal((await route('这题怎么答？')).args.topic, 'no-question')
  assert.equal((await route('继续追问', { context: { hasQuestion: true } })).args.topic, 'followup')
  const context = { latestPracticeId: 'elsewhere', currentPracticeId: 'current' }
  assert.deepEqual((await route('帮我复盘这次面试', { context })).args, { entryId: 'current' })
  const latest = await route('复盘上次面试', { context })
  assert.equal(latest.skillId, 'coach.review')
  assert.deepEqual(latest.args, { entryId: 'elsewhere' })
  assert.equal((await route('看当前练习报告', { context })).skillId, 'coach.report')
  assert.equal((await route('根据上次面试给我改进建议', { context })).skillId, 'coach.advice')
  assert.deepEqual((await route('结合上次面试和当前简历给我改进建议', { context })).args, { entryId: 'elsewhere' })
  assert.equal((await route('帮我复盘这次面试', { context: { latestPracticeId: 'elsewhere' } })).args.topic, 'choose-practice')
  assert.equal((await route('复盘上次面试')).args.topic, 'no-practice')
})

test('显式 @ 优先，包括题卡、基础识别和无效选择，调度不可递归调用', async (t) => {
  const fetch = denyFetch(t)
  const hint = await route('你好！', { aiSettings: REMOTE, selection: { agentId: 'interviewer', skillId: 'interview.hint', questionId: 'q1' } })
  assert.equal(hint.skillId, 'interview.hint')
  assert.deepEqual(hint.args, { questionId: 'q1' })
  assert.equal((await route('生成简历', { selection: { agentId: 'basic', skillId: 'basic.reply' } })).agentId, 'basic')
  assert.equal(await route('你好', { selection: { agentId: 'router', skillId: 'router.route' } }), null)
  assert.equal(fetch.mock.callCount(), 0)
})

test('补充分配只在远程已授权时发送本条短消息，不发送任何任务私有上下文', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_, init) => {
    assert.deepEqual(JSON.parse(init.body).messages.filter((m) => m.role === 'user'), [{ role: 'user', content: uncertainResume }])
    assert.doesNotMatch(init.body, /private|router-secret/)
    return response('```json\n{"agentId":"resume","skillId":"resume.templates","mode":"inline"}\n```')
  })
  const context = { latestPracticeId: 'private-history', resumeFileName: 'private.pdf', resumeInfo: 'private-content' }
  const recentMessages = [{ role: 'user', text: 'private-prior-message' }]
  assert.equal((await route(uncertainResume, { context, recentMessages })).agentId, 'basic')
  assert.equal((await route(`${uncertainResume}\n教育背景：私有简历正文`, { aiSettings: REMOTE })).agentId, 'basic')
  const result = await route(uncertainResume, { aiSettings: REMOTE, context, recentMessages })
  assert.deepEqual([result.skillId, result.mode], ['resume.templates', 'inline'])
  assert.equal(fetch.mock.callCount(), 1)
})

test('远程入口建议的 args 白名单不能伪造题号、模式或转交目标', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => response(JSON.stringify({
    agentId: 'interviewer', skillId: 'interview.full', mode: 'inline', target: 'other',
    args: { company: ' 示例公司 ', role: '前端', difficulty: 'senior', questionId: 'q1', entryId: 'other', extra: {} },
  })))
  const result = await route(uncertainInterview, { aiSettings: REMOTE })
  assert.equal(result.mode, 'handoff')
  assert.equal(result.skill.target, 'classic-configure')
  assert.deepEqual(result.args, { company: '示例公司', role: '前端', difficulty: 'senior' })
})

test('远程不确定、越权、输出非法或网络失败，一次尝试后只回复基础识别', async (t) => {
  for (const output of [
    '{"agentId":"basic","skillId":"basic.reply"}',
    '{"agentId":"coach","skillId":"coach.review"}',
    '{"agentId":"router","skillId":"router.route"}',
    '{"agentId":"interviewer","skillId":"resume.export"}',
    '{"agentId":"resume","skillId":"resume.modify"}',
    'not json', 429, undefined,
  ]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => {
      if (output === undefined) throw new Error('offline')
      if (typeof output === 'number') return { ok: false, status: output, json: async () => ({}) }
      return response(output)
    })
    const result = await route(uncertainResume, { aiSettings: REMOTE, context: { latestPracticeId: 'elsewhere' } })
    assert.equal(result.skillId, 'basic.reply')
    assert.equal(result.args.topic, 'clarify')
    assert.equal(fetch.mock.callCount(), 1)
    fetch.mock.restore()
  }
})
