import test from 'node:test'
import assert from 'node:assert/strict'
import { runAgentChat as runServerAgentChat } from '../server/agentChat.mjs'
import { polishResumeIntake, runAgentChat, runAgentFallback } from '../src/lib/agentChatLocal.js'

const ENV_KEYS = ['AI_BASE_URL', 'AI_API_KEY', 'AI_MODEL']
const SETTINGS = {
  provider: 'custom',
  baseURL: 'https://request.example/v1',
  apiKey: 'request-secret',
  model: 'request-model',
}
const makeInfo = () => ({
  name: '林然',
  intent: '软件开发',
  education: '某学院 · 软件技术 · 专科',
  skills: 'React、Node.js',
  projectsRaw: '订单系统 · 核心开发\n负责订单接口。',
  workRaw: '某公司 · 实习生\n负责组件测试。',
  selfEval: '关注工程效率。',
  contactRaw: '13800138000',
  photoData: 'data:image/png;base64,U09NRV9QUklWQVRFX0RBVEE=',
  photoMime: 'image/png',
  internalNote: '不发送的私密字段',
})
const modelResponse = (content) => ({
  ok: true,
  json: async () => ({ choices: [{ message: { content } }] }),
})

function useFetch(t, implementation) {
  const original = globalThis.fetch
  globalThis.fetch = implementation
  t.after(() => { globalThis.fetch = original })
}

function useEnv(t, values) {
  const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]))
  t.after(() => {
    for (const key of ENV_KEYS) {
      if (previous.get(key) === undefined) delete process.env[key]
      else process.env[key] = previous.get(key)
    }
  })
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) delete process.env[key]
    else process.env[key] = values[key]
  }
}

test('制作简历润色只发送经历和自评，网络失败或改动事实时保留本机整理稿', async (t) => {
  const info = { ...makeInfo(), age: '23', projectsRaw: '示例项目\n调整 2 处对齐问题' }
  const requests = []
  let output = { projectsRaw: '示例项目\n修正 2 处界面对齐问题。' }
  useFetch(t, async (_, options) => {
    requests.push(JSON.parse(options.body).messages)
    if (!output) throw new Error('offline')
    return modelResponse(JSON.stringify({ reply: '已润色', changes: output }))
  })
  const local = await polishResumeIntake(info, { provider: 'local' })
  assert.equal(local.source, 'local')
  assert.equal(requests.length, 0)
  const polished = await polishResumeIntake(info, SETTINGS)
  assert.equal(polished.source, 'remote')
  assert.equal(polished.info.projectsRaw, output.projectsRaw)
  assert.equal(polished.info.photoData, info.photoData)
  assert.deepEqual(JSON.parse(requests[0].at(-1).content), { projectsRaw: info.projectsRaw, workRaw: info.workRaw, selfEval: info.selfEval })
  assert.doesNotMatch(JSON.stringify(requests[0]), /photoData|13800138000|林然|不发送的私密字段/)
  for (output of [{ projectsRaw: '示例项目\n修正 3 处界面对齐问题。' }, { projectsRaw: '虚构项目\n修正 2 处界面对齐问题。' }, { name: '更名' }, null]) {
    assert.deepEqual(await polishResumeIntake(info, SETTINGS), local)
  }
})

test('无模型回退：仅执行明确修改和清空，开放指令不修改', async (t) => {
  useEnv(t, {})
  let calls = 0
  useFetch(t, async () => { calls += 1; throw new Error('不应请求网络') })
  const info = makeInfo()
  const edited = runAgentFallback({ info, message: '把 求职意向 改为 前端工程师' })
  assert.equal(edited.fallback, true)
  assert.deepEqual(edited.changedFields, ['intent'])
  assert.equal(edited.info.intent, '前端工程师')
  assert.equal(info.intent, '软件开发')
  assert.equal(edited.info.photoData, info.photoData)
  assert.equal(edited.info.internalNote, info.internalNote)

  const cleared = await runAgentChat({ info, message: '清空技能', history: [] })
  assert.equal(cleared.fallback, true)
  assert.deepEqual(cleared.changedFields, ['skills'])
  assert.equal(cleared.info.skills, '')
  assert.equal(info.skills, 'React、Node.js')

  for (const message of ['请把项目经历润色得更专业', '把照片换成新的头像', '把姓名改为']) {
    const result = await runAgentChat({ info, message, history: [] })
    assert.equal(result.fallback, true)
    assert.equal(result.info, info)
    assert.deepEqual(result.changedFields, [])
    assert.match(result.reply, /本地模式.*主动启用远程模型/)
  }
  assert.equal(calls, 0)
})

test('远程成功：代码围栏 JSON、八字段白名单合并且隐私字段不发给模型', async (t) => {
  useEnv(t, { AI_BASE_URL: 'https://env.example/v1', AI_API_KEY: 'env-secret', AI_MODEL: 'env-model' })
  const info = makeInfo()
  let request
  useFetch(t, async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) }
    return modelResponse(`\`\`\`json
${JSON.stringify({
    reply: '已按要求更新简历。',
    changes: {
      name: '林小然',
      intent: '前端工程师',
      education: '某学院 · 软件技术 · 专科 · 2023—2026',
      skills: 'React、Vue',
      projectsRaw: '订单系统 · 前端开发\n负责页面重构。',
      workRaw: '某公司 · 前端实习生\n负责组件开发。',
      selfEval: '',
      contactRaw: 'lin@example.com',
    },
  })}
\`\`\``)
  })
  const result = await runAgentChat({
    info,
    message: '请按我的说明更新这些字段',
    history: [{ role: 'user', content: '之前的指令' }, { role: 'assistant', content: '之前的回复' }],
    settings: SETTINGS,
  })
  assert.equal(result.fallback, false)
  assert.equal(result.reply, '已按要求更新简历。')
  assert.deepEqual(result.changedFields, ['name', 'intent', 'education', 'skills', 'projectsRaw', 'workRaw', 'selfEval', 'contactRaw'])
  assert.equal(result.info.name, '林小然')
  assert.equal(result.info.selfEval, '')
  assert.equal(result.info.photoData, info.photoData)
  assert.equal(result.info.photoMime, info.photoMime)
  assert.equal(result.info.internalNote, info.internalNote)
  assert.equal(info.name, '林然')

  assert.equal(request.url, 'https://request.example/v1/chat/completions')
  assert.equal(request.options.headers.Authorization, 'Bearer request-secret')
  assert.equal(request.body.model, 'request-model')
  assert.match(request.body.messages[0].content, /禁止编造/)
  const wire = JSON.stringify(request.body)
  assert.ok(!wire.includes('photoData'))
  assert.ok(!wire.includes('photoMime'))
  assert.ok(!wire.includes('internalNote'))
  assert.ok(!wire.includes(info.photoData))
  assert.ok(!wire.includes(info.internalNote))
})

test('历史与消息限长：非法输入不请求模型，十二条合法历史完整转发', async (t) => {
  const info = makeInfo()
  let calls = 0
  let body
  useFetch(t, async (_url, options) => {
    calls += 1
    body = JSON.parse(options.body)
    return modelResponse(JSON.stringify({ reply: '无需修改。', changes: {} }))
  })
  const history = Array.from({ length: 13 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `第${index}条` }))
  for (const payload of [
    { info, message: '修改姓名', history, settings: SETTINGS },
    { info, message: '修改姓名', history: [{ role: 'system', content: '越权消息' }], settings: SETTINGS },
    { info, message: '   ', history: [], settings: SETTINGS },
    { info, message: 'x'.repeat(1001), history: [], settings: SETTINGS },
  ]) {
    const result = await runAgentChat(payload)
    assert.equal(result.fallback, true)
    assert.equal(result.info, info)
    assert.deepEqual(result.changedFields, [])
  }
  assert.equal(calls, 0)

  const validHistory = history.slice(0, 12)
  const result = await runAgentChat({ info, message: '保持现状即可', history: validHistory, settings: SETTINGS })
  assert.equal(result.fallback, false)
  assert.deepEqual(result.changedFields, [])
  assert.equal(calls, 1)
  assert.equal(body.messages.length, 14)
  assert.deepEqual(body.messages.slice(1, 13), validHistory)
  assert.deepEqual(body.messages[13], { role: 'user', content: '保持现状即可' })
})

test('坏响应与网络错误：未知字段、非字符串值均原子失败', async (t) => {
  const info = makeInfo()
  const responses = [
    '不是 JSON',
    JSON.stringify({ reply: '部分更新不应生效', changes: { name: '不应写入', photoData: '伪造照片' } }),
    JSON.stringify({ reply: '部分更新不应生效', changes: { name: '不应写入', skills: 42 } }),
    JSON.stringify({ reply: '缺少 changes' }),
  ]
  let calls = 0
  useFetch(t, async () => {
    calls += 1
    if (calls > responses.length) throw new Error('模拟网络失败')
    return modelResponse(responses[calls - 1])
  })
  for (let index = 0; index <= responses.length; index += 1) {
    const result = await runAgentChat({ info, message: '把姓名改为新名字', history: [], settings: SETTINGS })
    assert.equal(result.fallback, true)
    assert.equal(result.info, info)
    assert.deepEqual(result.changedFields, [])
    assert.equal(result.info.name, '林然')
  }
  assert.equal(calls, responses.length + 1)
})

test('服务器拒绝隐式环境配置和客户端自定义或共享设置；网页本地模式也不请求网络', async (t) => {
  useEnv(t, { AI_BASE_URL: 'https://env.example/v1/', AI_API_KEY: 'env-secret', AI_MODEL: 'env-model' })
  let calls = 0
  useFetch(t, async () => { calls += 1; throw new Error('不应请求网络') })
  const info = makeInfo()
  const payload = { info, message: '把联系方式改为 new@example.com', history: [] }
  for (const settings of [undefined, SETTINGS, { provider: 'shared' }]) {
    const result = await runServerAgentChat({ ...payload, settings })
    assert.equal(result.fallback, true)
    assert.equal(result.info.contactRaw, 'new@example.com')
  }
  for (const settings of [undefined, { ...SETTINGS, provider: 'local' }, { ...SETTINGS, provider: 'remote' }]) {
    const result = await runAgentChat({ ...payload, settings })
    assert.equal(result.fallback, true)
    assert.equal(result.info.contactRaw, 'new@example.com')
  }
  assert.equal(calls, 0)
})
