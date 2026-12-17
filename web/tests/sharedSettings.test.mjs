import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApiServer } from '../server/index.mjs'
import { fetchCloudConfig, fetchSharedStatus, missingAdminFields, postAdminConfig } from '../src/lib/cloudConfig.js'
import { testConnection } from '../src/lib/ai.js'

const cfg = { baseURL: 'https://provider.example/v1', apiKey: 'synthetic-test-key', model: 'test-model' }
const examplePassword = 'fixture-only-long-password'
const shared = { provider: 'shared' }
function mockFetch(t, fn) {
  const prev = globalThis.fetch
  globalThis.fetch = fn
  t.after(() => { globalThis.fetch = prev })
}

test('服务已连但无配置、代理离线和静态页误接的状态不同', async (t) => {
  let response
  mockFetch(t, async () => response.clone())
  response = Response.json({ config: null })
  assert.equal(await fetchSharedStatus(), 'unconfigured')
  response = Response.json({ config: { available: true, ignored: 'ignore-extra' } })
  assert.equal(await fetchSharedStatus(), 'ready')
  assert.deepEqual(await fetchCloudConfig(), { available: true })
  for (response of [new Response('<html/>'), Response.json({}), Response.json({ code: 'API_BACKEND_UNREACHABLE' }, { status: 503 })]) {
    assert.equal(await fetchSharedStatus(), 'unreachable')
  }
  assert.deepEqual(missingAdminFields({ password: 'provided', baseURL: ' ', model: '', apiKey: '' }), ['接口地址', 'API Key', '模型名称'])
})

test('相同 HTTP 503 按后端错误码提示；错误体和秘密不直接回显', async (t) => {
  let code
  mockFetch(t, async () => Response.json({ code, error: 'untrusted-text', message: 'untrusted-text' }, { status: 503 }))
  code = 'API_BACKEND_UNREACHABLE'
  await assert.rejects(postAdminConfig(examplePassword, cfg), /无法连接 Offer Catcher 后端/)
  assert.match((await testConnection(shared)).message, /无法连接 Offer Catcher 后端/)
  code = 'ADMIN_DISABLED'
  await assert.rejects(postAdminConfig(examplePassword, cfg), /ADMIN_PASSWORD/)
  code = 'SHARED_AI_UNAVAILABLE'
  const result = await testConnection(shared)
  assert.equal(result.ok, false)
  assert.match(result.message, /尚无可用的共享模型/)
  assert.doesNotMatch(result.message, /untrusted-text/)
})

test('局域网明文网页不能提交管理员密码或供应商密钥', async (t) => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: false, location: { protocol: 'http:', hostname: '192.168.1.8' } } })
  t.after(() => { if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else delete globalThis.window })
  let calls = 0
  mockFetch(t, async () => { calls++; throw new Error('unexpected request') })
  await assert.rejects(postAdminConfig(examplePassword, cfg), /HTTPS/)
  assert.equal(calls, 0)
})

test('属性：任意 2xx 和响应正文组合只有 JSON ok:true 才算保存成功', async (t) => {
  let response
  mockFetch(t, async () => response.clone())
  for (const status of [200, 201, 202, 203, 206, 299]) {
    for (const body of [null, '<html/>', '{}', '{"success":true}', '{"ok":1}', '{"ok":"true"}', '{"ok":false}']) {
      response = new Response(body, { status })
      await assert.rejects(postAdminConfig(examplePassword, cfg), /未确认保存/)
    }
    response = Response.json({ ok: true }, { status })
    await postAdminConfig(examplePassword, cfg)
  }
  for (const status of [204, 205]) {
    response = new Response(null, { status })
    await assert.rejects(postAdminConfig(examplePassword, cfg), /未确认保存/)
  }
})

test('浏览器客户端经真实 HTTP API 保存、读取公开状态、测试共享模型（隔离目录和模拟上游）', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-settings-test-'))
  const calls = []
  const server = createApiServer({ dataDir: dir, adminPassword: examplePassword, allowedOrigins: 'https://provider.example',
    fetchUpstream: async (url, init) => {
      calls.push(url)
      assert.equal(init.headers.Authorization, `Bearer ${cfg.apiKey}`)
      assert.equal(JSON.parse(init.body).model, cfg.model)
      return Response.json({ choices: [{ message: { content: '正常' } }] })
    },
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  t.after(async () => { await new Promise(resolve => { server.close(resolve); server.closeAllConnections() }); await rm(dir, { recursive: true, force: true }) })
  const base = `http://127.0.0.1:${server.address().port}`
  const nativeFetch = globalThis.fetch
  mockFetch(t, (url, init) => { assert.match(url, /^\/api\//); return nativeFetch(base + url, init) })
  assert.equal(await fetchSharedStatus(), 'unconfigured')
  await assert.rejects(postAdminConfig('wrong', cfg), /管理员密码不正确/)
  await assert.rejects(postAdminConfig(examplePassword, { ...cfg, baseURL: 'https://not-approved.example/v1' }), /许可名单/)
  assert.equal(await fetchSharedStatus(), 'unconfigured')
  for (const [address, endpoint] of [['https://provider.example', 'https://provider.example/v1/chat/completions'], [cfg.baseURL, cfg.baseURL + '/chat/completions'], ['https://provider.example/compat/v1/chat/completions/', 'https://provider.example/compat/v1/chat/completions']]) {
    const previous = calls.length
    await postAdminConfig(examplePassword, { ...cfg, baseURL: address })
    assert.equal(await fetchSharedStatus(), 'ready')
    assert.deepEqual(await (await nativeFetch(base + '/api/ai-config')).json(), { config: { available: true } })
    assert.equal(calls.length, previous, '保存配置不调用上游')
    assert.deepEqual(await testConnection(shared), { ok: true, message: '连接成功' })
    assert.equal(calls.at(-1), endpoint)
  }
})
