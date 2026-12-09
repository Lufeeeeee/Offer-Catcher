import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createStaticWeb } from './staticWeb.mjs'

test('production hosting serves only safe, regular dist assets via GET or HEAD', async (t) => {
  const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-static-test-'))
  const dist = path.join(work, 'dist')
  const outside = path.join(work, 'runtime')
  const secret = 'synthetic private runtime data'
  await Promise.all([mkdir(path.join(dist, 'assets'), { recursive: true }), mkdir(outside)])
  await Promise.all([
    writeFile(path.join(dist, 'index.html'), '<html>public build</html>'),
    writeFile(path.join(dist, 'assets', 'script.mjs'), 'export const build = 1'),
    writeFile(path.join(dist, 'assets', '.env'), secret),
    writeFile(path.join(outside, 'runtime.html'), secret),
    symlink(outside, path.join(dist, 'assets', 'redirect'), process.platform === 'win32' ? 'junction' : 'dir'),
  ])
  const staticWeb = createStaticWeb(dist)
  const server = http.createServer(async (req, res) => {
    if (!await staticWeb(req, res)) { res.writeHead(404); res.end() }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    await rm(work, { recursive: true, force: true })
  })
  function request(url, method = 'GET') {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port: server.address().port, path: url, method }, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve({ res, body: Buffer.concat(chunks).toString() }))
        res.on('error', reject)
      })
      req.on('error', reject)
      req.end()
    })
  }
  const page = await request('/')
  assert.equal(page.res.statusCode, 200)
  assert.equal(page.body, '<html>public build</html>')
  assert.equal(page.res.headers['content-type'], 'text/html; charset=utf-8')
  const script = await request('/assets/script.mjs?v=1', 'HEAD')
  assert.equal(script.res.statusCode, 200)
  assert.equal(script.body, '')
  assert.equal(script.res.headers['content-type'], 'text/javascript; charset=utf-8')
  for (const url of ['/api/missing', '/assets', '/assets/redirect/runtime.html', '/assets/%2eenv', '/assets/../index.html', '/assets/%2e%2e/index.html', '/assets/%5c..%5cindex.html', '/assets/index.html%3a%3a%24DATA', '/%2e%2e/runtime/runtime.html', '/assets/%']) {
    const missing = await request(url)
    assert.equal(missing.res.statusCode, 404, url)
    assert.equal(missing.body, '')
  }
  assert.equal((await request('/index.html', 'POST')).res.statusCode, 404)
})
