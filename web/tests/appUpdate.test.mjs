import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { hasUpdate, parseVersionInfo, resolveApkUrl, shouldPromptUpdate, updateCheckMessage } from '../src/lib/appUpdate.js'
import { normalizeAppVersion } from '../server/appVersion.mjs'

test('版本信息解析：校验 versionCode/versionName，过滤非法更新说明', () => {
  assert.equal(parseVersionInfo(null), null)
  assert.equal(parseVersionInfo({ versionCode: 0, versionName: '1.0' }), null)
  assert.equal(parseVersionInfo({ versionCode: 'abc', versionName: '1.0' }), null)
  assert.equal(parseVersionInfo({ versionCode: 3, versionName: '' }), null)
  const parsed = parseVersionInfo({
    versionCode: 3, versionName: '1.2', apkUrl: '/OfferCatcher.apk',
    releaseNotes: ['新增更新提示', '', 123, '修复白屏'], force: true, publishedAt: '2026-12-17',
  })
  assert.deepEqual(parsed, {
    versionCode: 3, versionName: '1.2', apkUrl: '/OfferCatcher.apk',
    releaseNotes: ['新增更新提示', '修复白屏'], force: true, publishedAt: '2026-12-17',
  })
  assert.equal(parseVersionInfo({ versionCode: 3, versionName: '1.2' }).apkUrl, '/OfferCatcher.apk')
})

test('版本比较：只有 versionCode 更大才算有新版本', () => {
  assert.equal(hasUpdate({ versionCode: 2 }, { versionCode: 3 }), true)
  assert.equal(hasUpdate({ versionCode: 3 }, { versionCode: 3 }), false)
  assert.equal(hasUpdate({ versionCode: 4 }, { versionCode: 3 }), false)
  assert.equal(hasUpdate(null, { versionCode: 3 }), false)
  assert.equal(hasUpdate({ versionCode: 2 }, null), false)
})

test('下载地址解析：站内相对路径拼服务端源，仅接受 HTTPS 绝对地址', () => {
  assert.equal(resolveApkUrl('/OfferCatcher.apk', 'https://59.110.70.148:8081'), 'https://59.110.70.148:8081/OfferCatcher.apk')
  assert.equal(resolveApkUrl('/OfferCatcher.apk', 'https://59.110.70.148:8081/'), 'https://59.110.70.148:8081/OfferCatcher.apk')
  assert.equal(resolveApkUrl('https://cdn.example/app.apk', 'https://59.110.70.148:8081'), 'https://cdn.example/app.apk')
  assert.equal(resolveApkUrl('//evil.example/app.apk', 'https://59.110.70.148:8081'), null)
  assert.equal(resolveApkUrl('javascript:alert(1)', 'https://59.110.70.148:8081'), null)
  assert.equal(resolveApkUrl('http://insecure.example/app.apk', 'https://59.110.70.148:8081'), null)
  assert.equal(resolveApkUrl('/OfferCatcher.apk', ''), '/OfferCatcher.apk')
})

test('更新提示策略：强制更新总是提示，普通更新点击稍后后不再自动弹窗', () => {
  const update = { status: 'update', latest: { versionCode: 3, force: false } }
  const forced = { status: 'update', latest: { versionCode: 3, force: true } }
  assert.equal(shouldPromptUpdate({ status: 'latest' }), false)
  assert.equal(shouldPromptUpdate(update), true)
  assert.equal(shouldPromptUpdate(update, { dismissedVersionCode: 3 }), false)
  assert.equal(shouldPromptUpdate(update, { dismissedVersionCode: 2 }), true)
  assert.equal(shouldPromptUpdate(update, { dismissedVersionCode: 3, manual: true }), true)
  assert.equal(shouldPromptUpdate(forced, { dismissedVersionCode: 3 }), true)
  assert.match(updateCheckMessage({ status: 'update', latest: { versionName: '1.2' } }), /1\.2/)
  assert.equal(updateCheckMessage({ status: 'latest' }), '当前已是最新版本')
})

test('服务端版本清单校验：拒绝非法地址与无效版本', () => {
  assert.equal(normalizeAppVersion({ versionCode: 0, versionName: '1.2' }), null)
  assert.equal(normalizeAppVersion({ versionCode: 3, versionName: '1.2', apkUrl: 'javascript:alert(1)' }).apkUrl, '/OfferCatcher.apk')
  assert.equal(normalizeAppVersion({ versionCode: 3, versionName: '1.2', apkUrl: '//evil.example/a.apk' }).apkUrl, '/OfferCatcher.apk')
  assert.equal(normalizeAppVersion({ versionCode: 3, versionName: '1.2', apkUrl: 'https://cdn.example/a.apk' }).apkUrl, 'https://cdn.example/a.apk')
  assert.deepEqual(normalizeAppVersion({ versionCode: 3, versionName: '1.2', releaseNotes: ['a', '', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }).releaseNotes.length, 8)
})

test('服务端 /api/app-version 返回清单并允许原生壳跨域读取', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'offer-catcher-version-'))
  const file = path.join(dir, 'app-version.json')
  await writeFile(file, JSON.stringify({ versionCode: 3, versionName: '1.2', apkUrl: '/OfferCatcher.apk', releaseNotes: ['支持检查更新'], force: false }))
  const { createApiServer } = await import('../server/index.mjs')
  const server = createApiServer({ dataDir: path.join(dir, 'data'), appVersionFile: file })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    await rm(dir, { recursive: true, force: true })
  })
  const res = await fetch(`${base}/api/app-version`, { headers: { Origin: 'https://localhost' } })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://localhost')
  const body = await res.json()
  assert.deepEqual(body, { ok: true, versionCode: 3, versionName: '1.2', apkUrl: '/OfferCatcher.apk', releaseNotes: ['支持检查更新'], force: false })
  assert.equal((await fetch(`${base}/api/app-version`, { method: 'POST' })).status, 405)

  const broken = createApiServer({ dataDir: path.join(dir, 'data2'), appVersionFile: path.join(dir, 'missing.json') })
  broken.listen(0, '127.0.0.1')
  await once(broken, 'listening')
  t.after(async () => { await new Promise((resolve) => { broken.close(resolve); broken.closeAllConnections() }) })
  const unavailable = await fetch(`http://127.0.0.1:${broken.address().port}/api/app-version`)
  assert.equal(unavailable.status, 503)
  assert.equal((await unavailable.json()).code, 'APP_VERSION_UNAVAILABLE')
})
