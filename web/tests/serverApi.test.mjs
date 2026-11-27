import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readZip } from '../src/lib/zip.js'

const previousDataDir = process.env.OFFER_CATCHER_DATA_DIR
const dataDir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-api-'))
process.env.OFFER_CATCHER_DATA_DIR = dataDir
const { createApiServer } = await import('../server/index.mjs')
const server = createApiServer()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
const base = `http://127.0.0.1:${address.port}`
const photoBytes = await readFile(new URL('../public/templates/docx/_placeholder.png', import.meta.url))
const photoData = `data:image/png;base64,${photoBytes.toString('base64')}`

after(async () => {
  await new Promise((resolve) => {
    server.close(resolve)
    server.closeAllConnections()
  })
  await rm(dataDir, { recursive: true, force: true })
  if (previousDataDir === undefined) delete process.env.OFFER_CATCHER_DATA_DIR
  else process.env.OFFER_CATCHER_DATA_DIR = previousDataDir
})

function post(route, body) {
  return fetch(base + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('模板摘要：157 款均带色系与版式密度，可用于组合筛选', async () => {
  const response = await fetch(base + '/api/templates')
  assert.equal(response.status, 200)
  const templates = await response.json()
  assert.equal(templates.length, 157)
  assert.ok(templates.every((item) => item.colorFamily && ['简约', '经典', '专业'].includes(item.density)))
  assert.ok(!('slots' in templates[0]))
})

test('AI 对话修改不创建历史，照片及未编辑字段原样保留', async () => {
  const before = await (await fetch(base + '/api/resumes')).json()
  const info = {
    name: '离线验收',
    intent: '前端开发工程师',
    education: '某学院 · 软件技术 · 专科',
    skills: 'React、TypeScript',
    photoData,
    photoMime: 'image/png',
  }
  const response = await post('/api/agent/chat', {
    info,
    message: '把 求职意向 改为 后端开发工程师',
    history: [],
    settings: { provider: 'local' },
  })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.info.intent, '后端开发工程师')
  assert.equal(result.info.name, info.name)
  assert.equal(result.info.photoData, photoData)
  assert.equal(result.info.photoMime, 'image/png')
  assert.deepEqual(result.changedFields, ['intent'])
  const afterChat = await (await fetch(base + '/api/resumes')).json()
  assert.deepEqual(afterChat, before)
})

test('正式生成才写入历史：头像进入 DOCX，sourceInfo 可完整恢复', async () => {
  const info = {
    name: '离线验收',
    intent: '前端开发工程师',
    education: '某学院 · 软件技术 · 专科 · 2023—2026',
    skills: 'React、TypeScript',
    projectsRaw: '活动平台 · 前端开发\n负责报名页面。',
    workRaw: '',
    selfEval: '关注用户体验。',
    contactRaw: '13800138000',
    photoData,
    photoMime: 'image/png',
  }
  const response = await post('/api/generate', { templateId: '单页02', info })
  assert.equal(response.status, 200)
  const id = response.headers.get('X-Resume-Id')
  assert.ok(id)
  const zip = await readZip(new Uint8Array(await response.arrayBuffer()))
  assert.deepEqual(new Uint8Array(await zip.get('word/media/image1.png')), new Uint8Array(photoBytes))
  const contentTypes = new TextDecoder().decode(await zip.get('[Content_Types].xml'))
  assert.match(contentTypes, /<Override PartName="\/word\/media\/image1\.png" ContentType="image\/png"\/>/)

  const resumes = await (await fetch(base + '/api/resumes')).json()
  assert.equal(resumes.length, 1)
  assert.equal(resumes[0].id, id)
  const meta = await (await fetch(`${base}/api/resumes/${encodeURIComponent(id)}/meta`)).json()
  assert.deepEqual(meta.sourceInfo, info)
})

test('预览接口拒绝非法头像，不进入 Word 渲染', async () => {
  const response = await post('/api/preview', {
    templateId: '单页02',
    info: { name: '离线验收', photoData: 'data:image/png;base64,bm90LXBuZw==', photoMime: 'image/png' },
  })
  assert.equal(response.status, 400)
  const body = await response.json()
  assert.equal(body.code, 'INVALID_PHOTO')
})
