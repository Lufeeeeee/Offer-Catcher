import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, readFile, writeFile, readdir } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { ownerHash } from './store.mjs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import { readZip } from '../src/lib/zip.js'
import { parseXml, deepEls, textOf } from '../scripts/xmlmini.mjs'

const INFO = {
  name: '林然',
  intent: '软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}

const ownerToken = randomBytes(32).toString('hex')
const ownerHeaders = { 'X-Resume-Owner': ownerToken }
const post = (base, route, body, owner = ownerHeaders) => fetch(base + route, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...owner },
  body: JSON.stringify(body),
})

test('简历 Agent 后端：模板/优化/生成/历史/再次下载', async (t) => {
  // 测试数据写入独立临时目录，不污染正式简历历史。
  const dataDir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-api-'))
  const { createApiServer } = await import('./index.mjs')
  const server = createApiServer({ dataDir })
  const ownerDir = path.join(dataDir, 'owners', ownerHash(ownerToken))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const owned = (route, options) => fetch(base + route, { ...options, headers: ownerHeaders })
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    await rm(dataDir, { recursive: true, force: true })
  })

  await t.test('health 与 157 款轻量模板目录，名称更新且自然排序', async () => {
    const health = await (await fetch(base + '/api/health')).json()
    assert.equal(health.ok, true)
    assert.equal(health.templates, 157)
    const res = await fetch(base + '/api/templates')
    assert.equal(res.status, 200)
    const list = await res.json()
    assert.equal(list.length, 157)
    assert.equal(new Set(list.map((x) => x.name)).size, 157)
    assert.equal(list[0].id, '单页02')
    assert.equal(list[1].id, '单页05')
    assert.ok(list.every((x) => x.name && x.originalName && x.pageW && x.pageH && !x.slots))
    const nums = list.map((x) => Number(x.id.replace(/\D/g, '')))
    assert.deepEqual(nums, [...nums].sort((a, b) => a - b))
  })

  await t.test('模板详情保留完整填充配方，未知模板返回 404', async () => {
    const detail = await (await fetch(base + '/api/templates/' + encodeURIComponent('单页44'))).json()
    assert.equal(detail.id, '单页44')
    assert.ok(detail.slots.length > 0)
    assert.ok(detail.name !== detail.originalName)
    const missing = await fetch(base + '/api/templates/not-found')
    assert.equal(missing.status, 404)
  })

  await t.test('后端内容优化返回结构化分区与面试文本输入', async () => {
    const res = await post(base, '/api/optimize', INFO)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.sections.name, '林然')
    assert.equal(body.sections.projects.length, 2)
    assert.ok(body.sections.projects[1].bullets.join('').includes('1.1s'))
    assert.ok(body.info.projectsRaw.includes('活动报名平台'))
    assert.ok(body.info.skills.includes('前端开发'))
  })

  let resumeId
  let secondId
  let generated
  await t.test('单页44 由后端生成 Word，姓名与第二项目落位', async () => {
    const res = await post(base, '/api/generate', { templateId: '单页44', info: INFO })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /wordprocessingml/)
    resumeId = res.headers.get('x-resume-id')
    assert.ok(resumeId)
    generated = new Uint8Array(await res.arrayBuffer())
    assert.ok(generated.length > 10000)
    const zip = await readZip(generated)
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    const text = deepEls(root, 'w:t').map((n) => textOf(n)).join('')
    assert.ok(text.includes('林然'))
    assert.ok(text.includes('活动报名平台'))
    assert.ok(!text.includes('王冰冰'))
  })

  await t.test('历史列表脱敏、详情含原始信息，原文件可再次下载', async () => {
    const list = await (await owned('/api/resumes')).json()
    const rec = list.find((x) => x.id === resumeId)
    assert.ok(rec)
    assert.equal(rec.name, '林然')
    assert.equal(rec.templateId, '单页44')
    assert.equal(rec.size, generated.length)
    assert.deepEqual(Object.keys(rec).sort(), ['createdAt', 'id', 'intent', 'name', 'size', 'templateId'].sort())
    const meta = await (await owned('/api/resumes/' + resumeId + '/meta')).json()
    assert.equal(meta.sourceInfo.name, '林然')
    assert.equal(meta.sourceInfo.projectsRaw, INFO.projectsRaw)
    assert.equal(meta.file, undefined)
    const res = await owned('/api/resumes/' + resumeId)
    assert.equal(res.status, 200)
    const again = new Uint8Array(await res.arrayBuffer())
    assert.deepEqual(again, generated)
  })

  await t.test('无主旧记录原样保留，不进入任何所有者的历史或详情', async () => {
    const db = path.join(dataDir, 'resumes.json')
    const legacyId = randomUUID()
    const legacyDocx = path.join(dataDir, 'resumes', `${legacyId}.docx`)
    const legacyDb = JSON.stringify([{ id: legacyId, name: '旧简历', file: `${legacyId}.docx` }])
    await mkdir(path.dirname(legacyDocx))
    await writeFile(legacyDocx, generated)
    await writeFile(db, legacyDb)
    assert.equal((await owned(`/api/resumes/${legacyId}/meta`)).status, 404)
    assert.equal((await owned(`/api/resumes/${legacyId}`)).status, 404)
    assert.equal((await owned(`/api/resumes/${legacyId}`, { method: 'DELETE' })).status, 404)
    assert.ok(!(await (await owned('/api/resumes')).json()).some((rec) => rec.id === legacyId))
    assert.equal(await readFile(db, 'utf8'), legacyDb)
    assert.deepEqual(new Uint8Array(await readFile(legacyDocx)), generated)
  })

  await t.test('另一浏览器及无凭据请求无法枚举、读取、下载或删除所有者的记录', async () => {
    const stranger = (route, method = 'GET') => fetch(base + route, { method, headers: { 'X-Resume-Owner': '4f'.repeat(32) } })
    assert.deepEqual(await (await stranger('/api/resumes')).json(), [])
    assert.equal((await stranger(`/api/resumes/${resumeId}/meta`)).status, 404)
    assert.equal((await stranger(`/api/resumes/${resumeId}`)).status, 404)
    assert.equal((await stranger(`/api/resumes/${resumeId}`, 'DELETE')).status, 404)
    assert.equal((await fetch(base + '/api/resumes')).status, 401)
    assert.equal((await fetch(base + `/api/resumes/${resumeId}/meta`)).status, 401)
    assert.equal((await fetch(base + `/api/resumes/${resumeId}`)).status, 401)
    assert.equal((await fetch(base + `/api/resumes/${resumeId}`, { method: 'DELETE' })).status, 401)
    assert.equal((await post(base, '/api/generate', { templateId: '单页44', info: INFO }, {})).status, 401)
    const mine = await owned(`/api/resumes/${resumeId}`)
    assert.equal(mine.status, 200)
    assert.equal(mine.headers.get('Cache-Control'), 'no-store')
  })

  await t.test('读取历史信息并修改后生成新 ID，旧版本保持可下载', async () => {
    const meta = await (await owned('/api/resumes/' + resumeId + '/meta')).json()
    const res = await post(base, '/api/generate', {
      templateId: meta.templateId,
      info: { ...meta.sourceInfo, name: '林然新版' },
    })
    assert.equal(res.status, 200)
    secondId = res.headers.get('x-resume-id')
    assert.ok(secondId)
    assert.notEqual(secondId, resumeId)
    assert.equal((await owned('/api/resumes/' + resumeId)).status, 200)
    assert.equal((await owned('/api/resumes/' + secondId)).status, 200)
  })

  await t.test('坏 JSON、超限、字段类型、错误方法与未知资源返回稳定错误', async () => {
    const invalidJson = await fetch(base + '/api/optimize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":',
    })
    assert.equal(invalidJson.status, 400)
    assert.equal((await invalidJson.json()).code, 'INVALID_JSON')

    const huge = await fetch(base + '/api/optimize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'x'.repeat(2 * 1024 * 1024 + 100) }),
    })
    assert.equal(huge.status, 413)
    assert.equal((await huge.json()).code, 'PAYLOAD_TOO_LARGE')

    const badField = await post(base, '/api/generate', { templateId: '单页44', info: { ...INFO, skills: 42 } })
    assert.equal(badField.status, 400)
    assert.equal((await badField.json()).code, 'VALIDATION_ERROR')
    assert.equal((await post(base, '/api/generate', { templateId: '单页44', info: {} })).status, 400)
    assert.equal((await post(base, '/api/generate', { templateId: 'missing', info: INFO })).status, 404)
    assert.equal((await post(base, '/api/preview', { templateId: '单页44', info: {} })).status, 400)
    assert.equal((await post(base, '/api/preview', { templateId: 'missing', info: INFO })).status, 404)
    const previewMethod = await fetch(base + '/api/preview')
    assert.equal(previewMethod.status, 405)
    assert.equal(previewMethod.headers.get('allow'), 'POST')

    const wrongMethod = await fetch(base + '/api/templates', { method: 'POST' })
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.get('allow'), 'GET')
    assert.equal((await wrongMethod.json()).code, 'METHOD_NOT_ALLOWED')
    assert.equal((await fetch(base + '/api/not-found')).status, 404)
    assert.equal((await owned('/api/resumes/missing')).status, 404)
  })

  await t.test('并发生成串行提交索引，不丢记录且 JSON 始终可解析', async () => {
    const before = (await (await owned('/api/resumes')).json()).length
    const results = await Promise.all(Array.from({ length: 4 }, async (_, i) => {
      const res = await post(base, '/api/generate', {
        templateId: '单页44', info: { ...INFO, name: `并发候选人${i}` },
      })
      const bytes = await res.arrayBuffer()
      return { status: res.status, id: res.headers.get('x-resume-id'), size: bytes.byteLength }
    }))
    assert.ok(results.every((x) => x.status === 200 && x.id && x.size > 10000))
    const list = await (await owned('/api/resumes')).json()
    assert.equal(list.length, before + 4)
    assert.ok(results.every((x) => list.some((rec) => rec.id === x.id)))
    const disk = JSON.parse(await readFile(path.join(ownerDir, 'resumes.json'), 'utf8'))
    assert.equal(disk.length, before + 4)
    assert.equal(new Set(disk.map((x) => x.id)).size, disk.length)
  })

  await t.test('删除返回 204，文件移除且详情、下载、重复删除均为 404', async () => {
    const res = await owned('/api/resumes/' + secondId, { method: 'DELETE' })
    assert.equal(res.status, 204)
    assert.equal((await owned('/api/resumes/' + secondId + '/meta')).status, 404)
    assert.equal((await owned('/api/resumes/' + secondId)).status, 404)
    assert.equal((await owned('/api/resumes/' + secondId, { method: 'DELETE' })).status, 404)
    assert.ok(!(await readdir(ownerDir)).includes(secondId + '.docx'))
    assert.equal((await owned('/api/resumes/' + resumeId)).status, 200)
  })

  await t.test('损坏数据库返回 500 且不被重置，生成失败不遗留新文件', async () => {
    const db = path.join(ownerDir, 'resumes.json')
    const dir = ownerDir
    const before = (await readdir(dir)).sort()
    await writeFile(db, '{broken')
    const list = await owned('/api/resumes')
    assert.equal(list.status, 500)
    assert.equal((await list.json()).code, 'INTERNAL_ERROR')
    assert.equal(await readFile(db, 'utf8'), '{broken')
    const generatedRes = await post(base, '/api/generate', { templateId: '单页44', info: INFO })
    assert.equal(generatedRes.status, 500)
    assert.equal(await readFile(db, 'utf8'), '{broken')
    assert.deepEqual((await readdir(dir)).sort(), before)
  })
})
