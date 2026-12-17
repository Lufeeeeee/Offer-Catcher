import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { EventEmitter } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apiIntegration } from '../vite.config.js'
import { LocalApiError, startLocalDevApi } from '../scripts/local-dev-api.mjs'
import { createApiServer } from '../server/index.mjs'

const config = { baseURL: 'https://fixture.invalid/v1', apiKey: 'fixture-key', model: 'fixture-model' }
const ENV = { NODE_ENV: 'development', AI_SHARED_ALLOWED_ORIGINS: 'https://fixture.invalid' }
const explicitPassword = 'synthetic-admin-for-test'
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'oc-startup-test-'))
  const runtime = path.join(root, '.offer-catcher-runtime')
  const file = path.join(runtime, 'dev-admin-password.txt')
  const handles = []
  t.after(async () => {
    await Promise.all(handles.map((handle) => handle.close()))
    await rm(root, { recursive: true, force: true })
  })
  async function start(env = {}, port = 0) {
    const handle = await startLocalDevApi({ root, env: { ...ENV, ...env }, port, loadApi: async () => ({
      createApiServer: (options) => createApiServer({ ...options, fetchUpstream: () => assert.fail('No upstream requests allowed') }),
    }) })
    handles.push(handle)
    return handle
  }
  return { root, runtime, file, start }
}

test('property: ASCII launcher finds the UTF-8 PowerShell script relative to itself', { skip: process.platform !== 'win32' }, async (t) => {
  const { root } = await fixture(t)
  const [batch, script] = await Promise.all(['一键启动.bat', 'start.ps1'].map((name) => readFile(new URL(`../../${name}`, import.meta.url))))
  assert.ok(batch.every((byte) => byte < 128))
  assert.deepEqual([...script.subarray(0, 3)], [0xef, 0xbb, 0xbf])
  await writeFile(path.join(root, 'npm.cmd'), '@exit /b 1\r\n')
  const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') || 'Path'
  for (const name of ['带空格 的项目', '括号 (&) 路径', '普通项目']) {
    const dir = path.join(root, name)
    await mkdir(path.join(dir, 'web', 'dist'), { recursive: true })
    await mkdir(path.join(dir, 'web', 'node_modules'))
    const OC_LAUNCHER = path.join(dir, '一键启动.bat')
    await Promise.all([
      writeFile(OC_LAUNCHER, batch), writeFile(path.join(dir, 'start.ps1'), script),
      writeFile(path.join(dir, 'web', 'dist', 'index.html'), ''),
    ])
    const result = new Promise((resolve, reject) => {
      const child = execFile('cmd.exe', ['/d', '/c', 'call', '"%OC_LAUNCHER%"'], {
        cwd: root, env: { ...process.env, OC_LAUNCHER, [pathKey]: `${root};${process.env[pathKey] || ''}` },
        windowsVerbatimArguments: true, timeout: 10000,
      }, (error, stdout) => error ? reject(error) : resolve(stdout))
      child.stdin.on('error', reject)
      child.stdin.end('0\r\n')
    })
    assert.match(await result, /请选择后端模式/, name)
  }
})

function request(port, pathname, body, agent = false) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: pathname, method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {}, agent }, (res) => {
      const chunks = []
      res.on('error', reject)
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks)) }) } catch (error) { reject(error) }
      })
    })
    req.on('error', reject)
    req.end(body && JSON.stringify(body))
  })
}
const save = (handle, password, agent) => request(handle.port, '/api/admin/ai-config', { ...config, password }, agent)

async function listen(server, port = 0) {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  return server.address().port
}
const close = (server) => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })

test('two simultaneous starts use one private password; real admin save makes metadata available without contacting a provider', async (t) => {
  const { start, runtime, file } = await fixture(t)
  const [first, second] = await Promise.all([start(), start()])
  const password = (await readFile(file, 'utf8')).trim()
  assert.ok(/^[0-9a-f]{64}$/.test(password), 'expected a 32-byte random credential')
  assert.deepEqual(await readdir(runtime), ['dev-admin-password.txt'])
  if (process.platform !== 'win32') {
    assert.equal((await stat(runtime)).mode & 0o777, 0o700)
    assert.equal((await stat(file)).mode & 0o777, 0o600)
  } else {
    const systemRoot = process.env.SystemRoot
    await promisify(execFile)(path.join(systemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
      $dir = [IO.Directory]::GetAccessControl($env:OC_DIR)
      if (-not $dir.AreAccessRulesProtected) { exit 1 }
      foreach ($acl in @($dir, [IO.File]::GetAccessControl($env:OC_FILE))) {
        foreach ($r in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
          if ($r.AccessControlType -eq 'Allow' -and $r.IdentityReference -ne $sid) { exit 1 }
        }
      }`], { env: { SystemRoot: systemRoot, OC_DIR: runtime, OC_FILE: file } })
  }
  for (const handle of [first, second]) {
    assert.equal(handle.owned, true)
    assert.ok(!handle.notice.includes(password))
    assert.equal((await save(handle, 'not-the-password')).status, 401)
    assert.deepEqual(await save(handle, password), { status: 200, body: { ok: true } })
    assert.deepEqual((await request(handle.port, '/api/ai-config')).body, { config: { available: true } })
  }
  await first.close()
  const next = await start({}, first.port)
  assert.equal(next.owned, true)
  assert.equal((await save(next, password)).status, 200)
})

test('independent Node processes publish one complete file and authenticate with it', async (t) => {
  const { root, runtime, file } = await fixture(t)
  const code = `
    import { readFile } from 'node:fs/promises'
    const { startLocalDevApi } = await import(process.argv[1])
    const api = await startLocalDevApi({ port: 0, root: process.argv[2], env: { AI_SHARED_ALLOWED_ORIGINS: '' } })
    try {
      const password = (await readFile(process.argv[3], 'utf8')).trim()
      const res = await fetch('http://127.0.0.1:' + api.port + '/api/admin/ai-config', {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      })
      if (res.status !== 400 || (await res.json()).code !== 'VALIDATION_ERROR') throw Error('Synthetic admin did not authenticate')
    } finally { await api.close() }`
  const args = ['--input-type=module', '-e', code, new URL('../scripts/local-dev-api.mjs', import.meta.url).href, root, file]
  const env = process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}
  await Promise.all([1, 2].map(() => promisify(execFile)(process.execPath, args, { env, timeout: 30_000 })))
  assert.deepEqual(await readdir(runtime), ['dev-admin-password.txt'])
})

test('creating a local credential does not replace an existing data directory’s permissions', async (t) => {
  const { start, runtime } = await fixture(t)
  await mkdir(runtime, { mode: 0o750 })
  const permissions = process.platform === 'win32' ? async () => {
    const systemRoot = process.env.SystemRoot
    const { stdout } = await promisify(execFile)(path.join(systemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', '[IO.Directory]::GetAccessControl($env:OC_TEST_DIR).Sddl'],
      { env: { SystemRoot: systemRoot, OC_TEST_DIR: runtime } })
    return stdout.trim()
  } : async () => (await stat(runtime)).mode & 0o777
  const before = await permissions()
  await start()
  assert.equal(await permissions(), before)
})

test('explicit password wins unchanged; empty/short passwords never fall back to a credential file', async (t) => {
  const { start, runtime, file } = await fixture(t)
  await mkdir(runtime, { mode: 0o700 })
  await writeFile(file, 'synthetic sentinel', { mode: 0o600 })
  const valid = `  ${explicitPassword}  `
  const handle = await start({ ADMIN_PASSWORD: valid })
  assert.ok(!handle.notice.includes(explicitPassword))
  assert.equal((await save(handle, valid)).status, 200)
  assert.equal((await save(handle, valid.trim())).status, 401)
  for (const password of ['', 'short', '       short      ']) {
    await assert.rejects(start({ ADMIN_PASSWORD: password }), /ADMIN_PASSWORD.*12/)
  }
  await assert.rejects(start(), /ADMIN_PASSWORD/) // corrupt files are not replaced
  assert.equal(await readFile(file, 'utf8'), 'synthetic sentinel')
})

test('custom data directory never receives generated credentials and stays disabled without an explicit admin', async (t) => {
  const { root, runtime, start } = await fixture(t)
  const custom = path.join(root, 'other-store')
  const disabled = await start({ OFFER_CATCHER_DATA_DIR: custom })
  assert.equal((await save(disabled, explicitPassword)).body.code, 'ADMIN_DISABLED')
  assert.match(disabled.notice, /ADMIN_PASSWORD/)
  const enabled = await start({ OFFER_CATCHER_DATA_DIR: custom, ADMIN_PASSWORD: explicitPassword })
  assert.equal((await save(enabled, explicitPassword)).status, 200)
  assert.deepEqual(await readdir(custom), ['shared-ai-v2.json'])
  await assert.rejects(stat(runtime), { code: 'ENOENT' })
})

test('managed API keeps exact document rendering opt-in; no renderer runs for these invalid payloads', async (t) => {
  const { start } = await fixture(t)
  const off = await start({ ADMIN_PASSWORD: explicitPassword })
  const on = await start({ ADMIN_PASSWORD: explicitPassword, OFFER_CATCHER_RENDER_RESUME: '1' })
  assert.equal((await request(off.port, '/api/render-resume', {})).body.code, 'PREVIEW_DISABLED')
  assert.equal((await request(on.port, '/api/render-resume', {})).body.code, 'VALIDATION_ERROR')
})

test('reused API is identified, not reconfigured or stopped; a replacement listener never receives a proxied POST', async (t) => {
  const local = await fixture(t)
  const other = await fixture(t)
  const owner = await other.start({ ADMIN_PASSWORD: explicitPassword })
  const { port } = owner
  const reused = await local.start({}, port)
  assert.equal(reused.owned, false)
  await reused.close()
  await assert.rejects(stat(local.runtime), { code: 'ENOENT' })
  const { proxy } = apiIntegration({ API_TARGET: `http://127.0.0.1:${port}` })
  const { agent } = proxy['/api']
  t.after(() => agent.destroy())
  assert.equal((await save(owner, explicitPassword, agent)).status, 200)
  await owner.close()

  const received = []
  const unrelated = http.createServer((req, res) => {
    received.push([req.method, req.url, req.headers.authorization, req.headers.cookie])
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, service: 'another-api' }))
  })
  await listen(unrelated, port)
  t.after(() => close(unrelated))
  await assert.rejects(local.start({}, port), /健康检查/)
  await assert.rejects(save(owner, explicitPassword, agent))
  assert.deepEqual(received, Array.from({ length: 2 }, () => ['GET', '/api/health', undefined, undefined]))
  await assert.rejects(stat(local.runtime), { code: 'ENOENT' })
  assert.equal(unrelated.listening, true)
})

function response() {
  return { writeHead(status, headers) { Object.assign(this, { status, headers }) }, end(text) { this.body = text && JSON.parse(text) } }
}
function viteFixture({ env = {}, start = async () => assert.fail('backend must not start'), preview, address = '127.0.0.1', mode = 'development', production, middleware } = {}) {
  const { plugin, proxy } = apiIntegration(env, start)
  const logs = [], stack = []
  const log = (text) => logs.push(text)
  const httpServer = new EventEmitter()
  httpServer.address = () => ({ address })
  plugin[preview ? 'configurePreviewServer' : 'configureServer']({
    config: { mode, isProduction: production, logger: { info: log, error: log, warn: log } },
    httpServer: middleware ? null : httpServer, middlewares: { use(fn) { stack.push(fn) } },
  })
  async function dispatch(url) {
    let i = 0
    const req = { url }, res = response()
    const next = () => stack[i++]?.(req, res, next)
    await next()
    return res
  }
  return { proxy, logs, dispatch, httpServer }
}

test('startup follows the actual bound listener; both eligible modes wait for initialization and close only their handle', async () => {
  for (const settings of [{}, { preview: true, mode: 'desktop-local', env: { NODE_ENV: 'development' } }]) {
    let starts = 0, closes = 0, finish
    const app = viteFixture({ ...settings, start: () => { starts++; return new Promise((resolve) => { finish = resolve }) } })
    assert.equal(starts, 0)
    assert.equal(app.proxy['/api'].target, 'http://127.0.0.1:8081')
    assert.equal(app.proxy['/api/render-resume'].changeOrigin, false)
    assert.equal(app.proxy['/api/render-resume'].proxyTimeout, 90_000)
    app.httpServer.emit('listening')
    const result = app.dispatch('/api/ai-config')
    assert.equal(starts, 1)
    if (settings.preview) app.httpServer.emit('close') // close during asynchronous initialization
    finish({ notice: 'ready', close() { closes++ } })
    assert.equal((await result).status, undefined)
    if (!settings.preview) app.httpServer.emit('close')
    assert.equal(closes, 1)
  }
})

test('ordinary preview, production, wildcard/LAN, middleware and all explicit targets never start a local admin', async () => {
  for (const settings of [{ preview: true }, { production: true }, { env: { NODE_ENV: 'production' } },
    { mode: 'production' }, { preview: true, mode: 'desktop-local', env: {} },
    { address: '::' }, { address: '0.0.0.0' }, { address: '192.168.1.12' }, { middleware: true },
    { env: { API_TARGET: 'http://127.0.0.1:8081' } }, { env: { API_TARGET: 'https://localhost' } },
    { env: { API_TARGET: 'https://fixture.invalid' } },
    { env: { API_TARGET: '' } }, { env: { API_TARGET: 'not an origin' } }]) {
    let calls = 0
    const app = viteFixture({ ...settings, start: async () => { calls++; throw new Error('unexpected start') } })
    app.httpServer.emit('listening')
    const { body } = await app.dispatch('/api/admin/ai-config')
    assert.equal(calls, 0)
    if (settings.env?.API_TARGET === '' || settings.env?.API_TARGET === 'not an origin') {
      assert.deepEqual(app.proxy, {})
      assert.equal(body.code, 'API_BACKEND_UNREACHABLE')
      assert.match(body.error, /API_TARGET/)
    }
    if (settings.env?.API_TARGET === 'https://localhost') {
      assert.equal(app.proxy['/api'].agent.protocol, 'https:')
      assert.equal(app.proxy['/api'].secure, true)
    }
    if (settings.address || settings.middleware) assert.equal(body.code, 'API_BACKEND_UNREACHABLE')
    app.httpServer.emit('close')
  }
})

test('proxy failures are structured and target-appropriate; private files and external document rendering remain blocked', async () => {
  for (const env of [{}, { API_TARGET: 'https://fixture.invalid' }]) {
    const app = viteFixture({ env, preview: true })
    app.httpServer.emit('listening')
    const events = new EventEmitter(), res = response()
    app.proxy['/api'].configure(events)
    events.emit('error', new Error('do not expose raw diagnostics'), {}, res)
    assert.equal(res.status, 503)
    assert.equal(res.headers['Cache-Control'], 'no-store')
    assert.deepEqual(Object.keys(res.body).sort(), ['code', 'error'])
    assert.equal(res.body.code, 'API_BACKEND_UNREACHABLE')
    assert.doesNotMatch(res.body.error, /raw diagnostics/)
    if (env.API_TARGET) {
      assert.doesNotMatch(res.body.error, /8081/)
      for (const url of ['/api/render-resume', '/api/preview', '/api/x/../render-resume?test=1']) {
        assert.equal((await app.dispatch(url)).status, 503)
      }
    }
    assert.equal((await app.dispatch('/@fs/project/.offer-catcher-runtime/dev-admin-password.txt?raw')).status, 404)
    app.httpServer.emit('close')
  }
  const failed = viteFixture({ start: async () => { throw new LocalApiError('请修正 ADMIN_PASSWORD 并重启。') } })
  failed.httpServer.emit('listening')
  const res = await failed.dispatch('/api/admin/ai-config')
  assert.equal(res.status, 503)
  assert.match(res.body.error, /ADMIN_PASSWORD/)
  assert.equal(res.body.code, 'API_BACKEND_UNREACHABLE')
  failed.httpServer.emit('close')
})
