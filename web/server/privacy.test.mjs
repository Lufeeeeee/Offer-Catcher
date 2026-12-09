import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApiServer } from './index.mjs'
import { createResumeStore, ownerHash, resolveDataDir } from './store.mjs'

async function sandbox(t, options) {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-privacy-'))
  const server = createApiServer({ dataDir, ...options })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    await rm(dataDir, { recursive: true, force: true })
  })
  const origin = `http://127.0.0.1:${server.address().port}`
  const post = (route, body) => fetch(origin + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  return { origin, dataDir, post }
}

const config = { baseURL: 'https://provider.example/v1', model: 'fixed-model', apiKey: 'sample-provider-key' }
const adminPassword = 'sample-password-for-test'
const prompt = { messages: [{ role: 'user', content: 'Synthetic message' }] }

test('admin is disabled without a deployed password and legacy settings are not imported', async (t) => {
  const { origin, post, dataDir } = await sandbox(t, { adminPassword: '', allowedOrigins: 'https://provider.example' })
  await writeFile(path.join(dataDir, 'ai-config.json'), JSON.stringify(config))
  await writeFile(path.join(dataDir, 'admin.json'), JSON.stringify({ password: adminPassword }))
  const response = await fetch(origin + '/api/ai-config')
  assert.deepEqual(await response.json(), { config: null })
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  for (const password of ['admin123', adminPassword]) {
    const rejected = await post('/api/admin/ai-config', { ...config, password })
    assert.equal(rejected.status, 503)
    assert.equal((await rejected.json()).code, 'ADMIN_DISABLED')
  }
  assert.equal((await post('/api/ai/chat', prompt)).status, 503)
})

test('shared requests use fixed upstream configuration, bounded fields, generic errors and no secret response', async (t) => {
  let call
  let calls = 0
  let outcome = 'success'
  const { origin, post } = await sandbox(t, {
    adminPassword,
    allowedOrigins: 'https://provider.example',
    fetchUpstream: async (url, init) => {
      calls += 1
      call = { url, init, body: JSON.parse(init.body) }
      if (outcome === 'error') return new Response(config.apiKey, { status: 500 })
      if (outcome === 'tooLarge') return new Response('x'.repeat(128 * 1024 + 1))
      return Response.json({ choices: [{ message: { content: `Model response (${config.apiKey})` } }], upstreamSecret: config.apiKey })
    },
  })
  assert.equal((await post('/api/admin/ai-config', { ...config, password: 'wrong' })).status, 401)
  assert.equal((await post('/api/admin/ai-config', { ...config, password: adminPassword, baseURL: 'https://unapproved.example/v1' })).status, 400)
  assert.equal((await post('/api/admin/ai-config', { ...config, password: adminPassword, baseURL: config.baseURL.replace('https:', 'http:') })).status, 400)
  const saved = await post('/api/admin/ai-config', { ...config, password: adminPassword })
  assert.deepEqual(await saved.json(), { ok: true })

  const metadata = await fetch(origin + '/api/ai-config', { headers: { Origin: 'https://localhost' } })
  assert.deepEqual(await metadata.json(), { config: { available: true } })
  assert.equal(metadata.headers.get('Access-Control-Allow-Origin'), 'https://localhost')
  const unrelated = await fetch(origin + '/api/ai-config', { headers: { Origin: 'https://unrelated.example' } })
  assert.equal(unrelated.headers.get('Access-Control-Allow-Origin'), null)

  const reply = await post('/api/ai/chat', {
    baseURL: 'https://unapproved.example/v1', apiKey: 'ignored-key', model: 'ignored-model', stream: true,
    max_tokens: 90000, tools: [{ name: 'ignored-tool' }], enable_search: true, temperature: 0.3,
    messages: [{ ...prompt.messages[0], extra: 'ignored' }],
  })
  assert.equal(reply.status, 200)
  assert.deepEqual(await reply.json(), { text: 'Model response ([已隐藏])' })
  assert.equal(call.url, 'https://provider.example/v1/chat/completions')
  assert.equal(call.init.headers.Authorization, `Bearer ${config.apiKey}`)
  assert.equal(call.init.redirect, 'error')
  assert.ok(call.init.signal instanceof AbortSignal)
  assert.deepEqual(call.body, { ...prompt, temperature: 0.3, model: config.model, stream: false, max_tokens: 2048 })
  for (const input of [
    { messages: [{ role: 'tool', content: '' }] },
    { messages: [{ role: 'user', content: 'x'.repeat(40_001) }] },
    { messages: Array(65).fill(prompt.messages[0]) },
    { ...prompt, temperature: 10 },
  ]) assert.equal((await post('/api/ai/chat', input)).status, 400)
  assert.equal((await post('/api/ai/chat', { ...prompt, unused: 'x'.repeat(128 * 1024) })).status, 413)
  assert.equal(calls, 1)
  for (const invalid of ['tooLarge', 'error']) {
    outcome = invalid
    const failed = await post('/api/ai/chat', prompt)
    assert.equal(failed.status, 502)
    assert.deepEqual(await failed.json(), { error: '共享模型暂不可用', code: 'SHARED_AI_UPSTREAM' })
  }

  let limited
  for (let i = 0; i < 30 && !limited; i++) {
    const res = await post('/api/ai/chat', prompt)
    if (res.status === 429) limited = res
    else await res.json()
  }
  assert.ok(limited)
  assert.equal(limited.headers.get('Retry-After'), '60')
  const before = calls
  assert.equal((await post('/api/ai/chat', prompt)).status, 429)
  assert.equal(calls, before)
})

test('runtime stores do not share contents, and refuse data paths within the web root', async (t) => {
  const first = await mkdtemp(path.join(tmpdir(), 'offer-catcher-store-'))
  const second = await mkdtemp(path.join(tmpdir(), 'offer-catcher-store-'))
  t.after(() => Promise.all([first, second].map((dir) => rm(dir, { recursive: true, force: true }))))
  assert.throws(() => resolveDataDir(fileURLToPath(new URL('../data', import.meta.url))), /outside the web root/)
  const owner = ownerHash('a1'.repeat(32))
  const one = createResumeStore(resolveDataDir(first))
  const two = createResumeStore(resolveDataDir(second))
  const record = await one.saveResume(owner, Buffer.from('fake file'), { name: 'Only in store one' })
  assert.equal((await one.listResumes(owner)).length, 1)
  assert.deepEqual(await two.listResumes(owner), [])
  assert.equal(await two.getResume(owner, record.id), null)
  assert.equal(await two.deleteResume(owner, record.id), false)
})
