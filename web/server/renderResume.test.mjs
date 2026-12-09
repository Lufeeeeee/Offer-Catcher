import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApiServer } from './index.mjs'
import { WordPdfError } from './wordPdf.mjs'
import { readZip } from '../src/lib/zip.js'

const input = {
  templateId: '单页44',
  info: { name: '渲染测试姓名', projectsRaw: '虚构项目\n保留这句原话', skills: 'React、SQL' },
}
const fixturePdf = Buffer.from('%PDF-1.7\n%%EOF\n')

async function fixture(t, options = {}) {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-render-test-'))
  const server = createApiServer({ dataDir, renderResume: true, serveWeb: false, ...options })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    await rm(dataDir, { recursive: true, force: true })
  })
  const origin = `http://127.0.0.1:${server.address().port}`
  return {
    origin, dataDir,
    post(body, headers = {}, route = '/api/render-resume') {
      return fetch(origin + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
    },
  }
}

test('exact preview renders the same DOCX once, returns the pair, and creates no history', async (t) => {
  const rendered = []
  const { post, origin, dataDir } = await fixture(t, {
    previewRenderer: { name: 'LibreOffice', render: async (docx) => { rendered.push(Buffer.from(docx)); return fixturePdf } },
  })
  const res = await post(input, { Origin: origin })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.headers.get('x-resume-id'), null)
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  const body = await res.json()
  assert.deepEqual(Object.keys(body).sort(), ['docx', 'pdf', 'renderer'])
  assert.equal(body.renderer, 'LibreOffice')
  assert.deepEqual(Buffer.from(body.pdf, 'base64'), fixturePdf)
  const docx = Buffer.from(body.docx, 'base64')
  assert.deepEqual(rendered, [docx])
  const zip = await readZip(docx)
  const xml = new TextDecoder().decode(await zip.get('word/document.xml'))
  assert.match(xml, /渲染测试姓名/)
  assert.match(xml, /保留这句原话/)
  assert.doesNotMatch(xml, /确保相关工作高质量落地|具备扎实的专业基础/)
  assert.deepEqual(await readdir(dataDir), [])

  const old = await post(input, {}, '/api/preview')
  assert.equal(old.status, 200)
  assert.equal(old.headers.get('content-type'), 'application/pdf')
  assert.equal(old.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Buffer.from(await old.arrayBuffer()), fixturePdf)
  assert.equal(rendered.length, 2)
  assert.deepEqual(await readdir(dataDir), [])
})

test('exact preview requires opt-in; disabling it does not disable legacy preview', async (t) => {
  const { post } = await fixture(t, {
    renderResume: false,
    previewRenderer: { name: 'Word', render: async () => fixturePdf },
  })
  const res = await post(input)
  assert.equal(res.status, 503)
  assert.equal((await res.json()).code, 'PREVIEW_DISABLED')
  const old = await post(input, {}, '/api/preview')
  assert.equal(old.status, 200)
  assert.deepEqual(Buffer.from(await old.arrayBuffer()), fixturePdf)
})

test('exact preview rejects files, unknown templates, oversized fields and cross-origin browser requests', async (t) => {
  let calls = 0
  const { post, origin } = await fixture(t, { previewRenderer: { name: 'Word', render: async () => { calls += 1; return fixturePdf } } })
  const rejected = [
    [{ ...input, url: 'https://not-allowed.invalid/x.docx' }, {}, 400],
    [{ ...input, info: { ...input.info, docx: 'ZmlsZQ==' } }, {}, 400],
    [{ ...input, templateId: '../private.docx' }, {}, 404],
    [{ ...input, info: { ...input.info, selfEval: 'a'.repeat(64 * 1024) } }, {}, 413],
    [{ ...input, info: { ...input.info, selfEval: 'a'.repeat(2 * 1024 * 1024) } }, {}, 413],
    [{ ...input, info: { ...input.info, photoData: 'data:image/png;base64,iVBORw0KGgo=' } }, {}, 400],
    [input, { Origin: 'https://unrelated.invalid' }, 403],
    [input, { Origin: 'null' }, 403],
    [input, { 'Sec-Fetch-Site': 'cross-site' }, 403],
    [input, { 'Content-Type': 'application/octet-stream' }, 415],
  ]
  for (const [body, headers, expected] of rejected) {
    const res = await post(body, headers)
    assert.equal(res.status, expected)
    assert.equal(res.headers.get('access-control-allow-origin'), null)
    assert.equal(typeof (await res.json()).error, 'string')
  }
  const method = await fetch(origin + '/api/render-resume')
  assert.equal(method.status, 405)
  assert.equal(method.headers.get('allow'), 'POST')
  assert.equal(calls, 0)
})

test('preview errors expose the renderer label but not process diagnostics', async (t) => {
  const { post } = await fixture(t, {
    previewRenderer: { name: 'LibreOffice', render: async () => { throw new WordPdfError(504, 'PREVIEW_TIMEOUT', 'synthetic private diagnostic', 'LibreOffice') } },
  })
  const res = await post(input)
  assert.equal(res.status, 504)
  assert.deepEqual(await res.json(), { code: 'PREVIEW_TIMEOUT', error: 'LibreOffice 渲染超时' })
})
