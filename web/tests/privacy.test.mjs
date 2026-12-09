import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  chatRemote, chatRemoteStream, isRemoteReady, loadAISettings, remoteAssessment, remoteCoachNarrative,
  remoteQuestion, researchRole, saveAISettings,
} from '../src/lib/ai.js'
import { fetchCloudConfig, parseSharedOrigin, postAdminConfig, sharedApiAvailable } from '../src/lib/cloudConfig.js'
import * as api from '../src/lib/api.js'
import { blockPrivateFiles, safeApiTarget } from '../vite.config.js'

const CUSTOM = { provider: 'custom', baseURL: 'https://provider.example/v1', apiKey: 'test-custom-key', model: 'test-custom-model', enableSearch: true }
const SUMMARY = { skills: [], projects: [], work: [], rawText: 'Synthetic data' }
const INFO = { name: '测试用户', skills: 'Node.js', sourceFaithful: true }
const MESSAGES = [{ role: 'user', content: 'Synthetic message' }]

function replaceGlobal(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous)
    else delete globalThis[key]
  })
}

function localStorageMock(t, initial = {}) {
  const data = new Map(Object.entries(initial))
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }
  replaceGlobal(t, 'localStorage', storage)
  return { data, storage }
}

test('fresh and ambiguous legacy settings are local; no interview, review or resume agent request occurs', async (t) => {
  const { data } = localStorageMock(t, {
    'offer-catcher-ai-settings': JSON.stringify({ ...CUSTOM, provider: 'remote' }),
    'offer-catcher-cloud-ai-config': JSON.stringify(CUSTOM),
  })
  let calls = 0
  replaceGlobal(t, 'fetch', async () => { calls++; throw new Error('Network must not be used') })
  const defaults = loadAISettings()
  assert.equal(defaults.provider, 'local')
  assert.equal(loadAISettings().provider, 'local')
  assert.ok(!data.has('offer-catcher-cloud-ai-config'))
  assert.ok(!data.has('offer-catcher-ai-settings'))
  for (const aiSettings of [defaults, { ...CUSTOM, provider: 'local' }, undefined]) {
    assert.equal(isRemoteReady(aiSettings), false)
    const input = { aiSettings, summary: SUMMARY, settings: {}, tier: 1, history: [], rounds: [] }
    assert.equal(await remoteQuestion(input), null)
    assert.equal(await remoteAssessment(input), null)
    assert.equal(await remoteCoachNarrative(input), null)
    assert.equal(await researchRole('测试岗位', aiSettings), null)
    await assert.rejects(chatRemote(aiSettings, MESSAGES), /未启用/)
    await assert.rejects(chatRemoteStream(aiSettings, MESSAGES), /未启用/)
    const edited = await api.agentChat(INFO, '把技能改为 TypeScript', [], aiSettings)
    assert.equal(edited.info.skills, 'TypeScript')
    assert.equal(edited.fallback, true)
  }
  assert.equal(calls, 0)
})

test('shared settings and metadata cannot carry credentials; explicit shared request sends only allowed fields', async (t) => {
  const { data } = localStorageMock(t)
  const shared = { ...CUSTOM, provider: 'shared' }
  saveAISettings(shared)
  const settings = loadAISettings()
  assert.equal(settings.provider, 'shared')
  assert.equal(settings.apiKey, '')
  assert.ok(!JSON.stringify([...data.values()]).includes(CUSTOM.apiKey))
  const requests = []
  replaceGlobal(t, 'fetch', async (url, init) => {
    requests.push({ url, init })
    return Response.json(url.endsWith('ai-config') ? { config: { ...CUSTOM, available: true } } : { text: 'Sample reply' })
  })
  assert.deepEqual(await fetchCloudConfig(), { available: true })
  assert.equal(await chatRemote(shared, MESSAGES, { extraBody: { model: 'ignored', enable_search: true } }), 'Sample reply')
  assert.deepEqual(requests.map(({ url }) => url), ['/api/ai-config', '/api/ai/chat'])
  assert.deepEqual(requests[1].init.headers, { 'Content-Type': 'application/json' })
  assert.deepEqual(JSON.parse(requests[1].init.body), { messages: MESSAGES, temperature: 0.7 })
  assert.ok(requests.every(({ init }) => init.redirect === 'error'))
  assert.ok(!JSON.stringify([...data.values()]).includes(CUSTOM.apiKey))
})

test('native shared mode stays offline without an HTTPS build origin; web proxy permits HTTP loopback only', async (t) => {
  replaceGlobal(t, 'window', { Capacitor: { isNativePlatform: () => true } })
  let calls = 0
  replaceGlobal(t, 'fetch', async () => { calls++; throw new Error('Network must not be used') })
  assert.equal(sharedApiAvailable(), false)
  assert.equal(await fetchCloudConfig(), null)
  await assert.rejects(chatRemote({ provider: 'shared' }, MESSAGES), /未启用/)
  for (const url of ['http://provider.example', 'https://name:pwd@provider.example', 'https://provider.example/path', 'https://provider.example/?anything', 'https://provider.example/#anything']) {
    assert.equal(parseSharedOrigin(url), null)
    assert.equal(safeApiTarget(url), null)
  }
  assert.equal(parseSharedOrigin('https://provider.example'), 'https://provider.example')
  assert.equal(safeApiTarget('https://provider.example'), 'https://provider.example')
  assert.equal(parseSharedOrigin('http://127.0.0.1:8081'), null)
  assert.equal(safeApiTarget('http://127.0.0.1:8081'), 'http://127.0.0.1:8081')
  assert.equal(calls, 0)
})

test('an insecure web page cannot send shared model content or credentials', async (t) => {
  replaceGlobal(t, 'window', { isSecureContext: false })
  let calls = 0
  replaceGlobal(t, 'fetch', async () => { calls++; throw new Error('Network must not be used') })
  assert.equal(sharedApiAvailable(), false)
  await assert.rejects(chatRemote({ provider: 'shared' }, MESSAGES), /未启用/)
  await assert.rejects(postAdminConfig('mock-password', CUSTOM), /HTTPS/)
  assert.equal(calls, 0)
})

test('device resume generation uses only public template assets and exports despite storage failures', async (t) => {
  const { data, storage } = localStorageMock(t)
  replaceGlobal(t, 'fetch', async (url) => {
    assert.match(url, /^\/templates\//)
    return new Response(await readFile(new URL(`../public${url}`, import.meta.url)))
  })
  assert.ok((await api.listTemplates()).length > 0)
  await assert.rejects(api.previewResume('单页02', INFO), { code: 'PREVIEW_UNAVAILABLE' })
  const saved = await api.generateDocx('单页02', INFO)
  assert.ok(saved.bytes.length > 1000)
  assert.equal((await api.listResumes())[0].editable, true)
  assert.equal((await api.getResumeMeta(saved.resumeId)).sourceInfo.sourceFaithful, true)
  assert.deepEqual(await api.downloadResume(saved.resumeId), saved.bytes)
  const existing = JSON.parse(data.get('offer-catcher-resumes-local'))
  delete existing[0].sourceInfo
  storage.setItem('offer-catcher-resumes-local', JSON.stringify(existing))
  assert.equal((await api.listResumes())[0].editable, false)
  await api.deleteResume(saved.resumeId)
  assert.deepEqual(await api.listResumes(), [])
  storage.setItem = () => { throw new Error('Device storage unavailable') }
  const unsaved = await api.generateDocx('单页02', INFO)
  assert.ok(unsaved.bytes.length > 1000)
  assert.equal(unsaved.resumeId, null)
  assert.deepEqual(await api.listResumes(), [])
})

test('dev and preview static middleware block legacy data and private runtime paths', () => {
  const status = (url) => {
    const response = { status: null, writeHead(code) { this.status = code }, end() {} }
    blockPrivateFiles({ url }, response, () => { response.status = 'next' })
    return response.status
  }
  for (const url of ['/data/resumes.json?raw', '/data/ai-config.json', '/%64ata/resumes/example.docx', '/@fs/C:/project/web/DATA/resumes.json', '/.offer-catcher-runtime/shared-ai-v2.json', '/.env.local', '/.git/config']) {
    assert.equal(status(url), 404)
  }
  assert.equal(status('/src/lib/localApi.js'), 'next')
  assert.equal(status('/templates/example.docx'), 'next')
})
