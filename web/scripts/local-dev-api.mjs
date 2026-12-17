// 本机启动器；不属于浏览器代码，生产 API 和普通 preview 不调用启动函数。
import http from 'node:http'
import https from 'node:https'
import { randomBytes, randomUUID } from 'node:crypto'
import { chmod, link, lstat, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LOCAL_API_PORT = 8081
const HOST = '127.0.0.1'
const projectRoot = fileURLToPath(new URL('../..', import.meta.url))
const runtimeName = '.offer-catcher-runtime'
const passwordName = 'dev-admin-password.txt'
export class LocalApiError extends Error {}

export function isLoopbackAddress(address) {
  return typeof address === 'string' && (address === '::1' || /^(?:::ffff:)?127(?:\.\d{1,3}){3}$/.test(address))
}

const transportFor = (origin) => new URL(origin).protocol === 'https:' ? https : http

// 不只在启动时探测端口：每条新的本机代理连接先做无凭据的 health 请求，
// 成功后才把 *同一条 TCP 连接* 交给代理。已有 API 退出、端口被替换也不会转发正文。
function verifiedSocket(origin) {
  return new Promise((resolve, reject) => {
    const transport = transportFor(origin)
    const agent = new transport.Agent({ keepAlive: true, rejectUnauthorized: true })
    const probe = transport.get(new URL('/api/health', origin), { agent }) // 原生客户端不跟随重定向
    const mismatch = new Error('Not a reachable Offer Catcher API')
    let settled = false
    const timer = setTimeout(() => fail(mismatch), 1500)
    function fail(error) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      probe.destroy()
      agent.destroy()
      reject(error)
    }
    let healthy = false
    probe.on('error', fail)
    probe.on('response', (res) => {
      if (res.statusCode !== 200 || !isLoopbackAddress(res.socket.remoteAddress)) return fail(mismatch)
      const chunks = []
      let size = 0
      res.on('error', fail)
      res.on('data', (chunk) => {
        size += chunk.length
        if (size > 4096) return fail(mismatch)
        chunks.push(chunk)
      })
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          healthy = data?.ok === true && data.service === 'offer-catcher-api'
        } catch { /* 非本服务的响应，禁止代理 */ }
        if (!healthy) fail(mismatch)
      })
    })
    agent.once('free', (socket) => {
      if (settled || !healthy || socket.destroyed) return fail(mismatch)
      settled = true
      clearTimeout(timer)
      // 先用 Agent 的复用接口取出空闲连接（包括 Node 的空闲 socket 读保护），再交接所有权。
      agent.reuseSocket(socket, probe)
      socket.emit('agentRemove')
      socket.setTimeout(0)
      resolve(socket)
    })
  })
}

export function verifiedLocalAgent(origin) {
  const transport = transportFor(origin)
  const agent = new transport.Agent({ keepAlive: true, maxSockets: 32, maxFreeSockets: 4 })
  agent.createConnection = (_options, callback) => { verifiedSocket(origin).then((s) => callback(null, s), callback) }
  return agent
}

// 仅保护本次新建的对象。既有运行目录可能也供另一个服务账号使用，不能替换它的 ACL。
const privateWindowsAcl = `
$ErrorActionPreference = 'Stop'
$item = $env:OC_PRIVATE_ITEM
if ([IO.File]::GetAttributes($item) -band [IO.FileAttributes]::ReparsePoint) { throw 'Invalid private path' }
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
switch ($env:OC_ACL_ACTION) {
  'new-directory' {
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    [IO.Directory]::SetAccessControl($item, $acl)
  }
  'new-file' {
    $acl = [Security.AccessControl.FileSecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'Allow'))
    [IO.File]::SetAccessControl($item, $acl)
  }
  'check-file' {
    $rules = [IO.File]::GetAccessControl($item).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
    foreach ($r in $rules) { if ($r.AccessControlType -eq 'Allow' -and $r.IdentityReference -ne $sid) { throw 'Non-private file' } }
  }
}`
async function windowsAcl(item, action) {
  const systemRoot = process.env.SystemRoot
  await promisify(execFile)(path.join(systemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', privateWindowsAcl], {
      env: { SystemRoot: systemRoot, OC_PRIVATE_ITEM: item, OC_ACL_ACTION: action }, windowsHide: true, timeout: 15_000,
    })
}

async function privateDirectory(dir) {
  let created = false
  try { await mkdir(dir, { mode: 0o700 }); created = true } catch (error) { if (error.code !== 'EEXIST') throw error }
  const info = await lstat(dir)
  if (!info.isDirectory()) throw new Error('Not a private directory')
  if (process.platform === 'win32') {
    if (created) await windowsAcl(dir, 'new-directory')
  } else {
    if (info.uid !== process.getuid() || (info.mode & 0o022)) throw new Error('Unsafe runtime directory')
    if (created && (info.mode & 0o777) !== 0o700) await chmod(dir, 0o700)
  }
}

export async function devPassword(dir) {
  const file = path.join(dir, passwordName)
  async function existing() {
    const info = await lstat(file)
    if (!info.isFile() || info.size > 80 || (process.platform !== 'win32'
      && (info.uid !== process.getuid() || (info.mode & 0o777) !== 0o600))) throw new Error('Not a private file')
    if (process.platform === 'win32') await windowsAcl(file, 'check-file')
    const value = (await readFile(file, 'utf8')).trimEnd()
    if (!/^[a-f0-9]{64}$/.test(value)) throw new Error('Invalid password file')
    return value
  }
  try {
    await privateDirectory(dir)
    try { return await existing() } catch (error) { if (error.code !== 'ENOENT') throw error }
    // wx + link（不是覆盖式 rename）：竞争者只可能看到完整密码，不会读到半写文件。
    const tmp = path.join(dir, `.dev-admin-${randomUUID()}.tmp`)
    const value = randomBytes(32).toString('hex')
    const handle = await open(tmp, 'wx', 0o600)
    try {
      try {
        if (process.platform === 'win32') await windowsAcl(tmp, 'new-file')
        else await handle.chmod(0o600)
        await handle.writeFile(`${value}\n`)
      } finally { await handle.close() }
      try { await link(tmp, file) } catch (error) {
        if (error.code !== 'EEXIST') throw error
        return await existing()
      }
      return value
    } finally { await unlink(tmp) }
  } catch {
    throw new LocalApiError(`无法安全使用 ${runtimeName}/${passwordName}；请检查私有目录、文件及权限，或显式设置 ADMIN_PASSWORD 后重启。`)
  }
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ port, host: HOST, exclusive: true }, () => { server.off('error', reject); resolve() })
  })
}

const reused = () => ({ owned: false, notice: '已识别并复用本机 Offer Catcher API，渲染开关保持不变。请使用该服务自己的管理员密码。', close() {} })
const conflict = (port) => new LocalApiError(`本机端口 ${port} 未通过 Offer Catcher API 健康检查。请检查端口占用或设置有效的 API_TARGET，再重启前端。`)
async function alreadyRunning(origin, port) {
  try { (await verifiedSocket(origin)).destroy(); return true } catch (error) {
    if (error.code === 'ECONNREFUSED') return false
    throw conflict(port)
  }
}

export async function startLocalDevApi({ port = LOCAL_API_PORT, env = process.env, root = projectRoot,
  loadApi = () => import(new URL('../server/index.mjs', import.meta.url).href) } = {}) {
  if (env.API_TARGET !== undefined || (env.NODE_ENV !== undefined && env.NODE_ENV !== 'development')) {
    throw new LocalApiError('当前模式不允许自动启动本机开发 API。')
  }
  const origin = `http://${HOST}:${port}`
  if (port && await alreadyRunning(origin, port)) return reused() // 不读取/创建本机凭据，也不更改该服务
  const { createApiServer } = await loadApi()
  const defaultDir = path.join(root, runtimeName)
  let adminPassword = env.ADMIN_PASSWORD
  let notice = '使用环境变量 ADMIN_PASSWORD。'
  if (adminPassword !== undefined) {
    if (adminPassword.trim().length < 12) throw new LocalApiError('ADMIN_PASSWORD 至少需要 12 个字符；请修正环境变量并重启。')
  } else if (env.OFFER_CATCHER_DATA_DIR) {
    adminPassword = ''
    notice = '已指定 OFFER_CATCHER_DATA_DIR，管理员配置保持禁用；如需启用，请显式设置 ADMIN_PASSWORD 并重启。'
  } else {
    adminPassword = await devPassword(defaultDir)
    notice = `请在本机打开项目根目录的 ${runtimeName}/${passwordName} 获取管理员密码，请勿分享此文件。`
  }
  const server = createApiServer({ dataDir: env.OFFER_CATCHER_DATA_DIR || defaultDir, adminPassword,
    allowedOrigins: env.AI_SHARED_ALLOWED_ORIGINS, renderResume: env.OFFER_CATCHER_RENDER_RESUME === '1', serveWeb: false })
  try { await listen(server, port) } catch (error) {
    if (error.code === 'EADDRINUSE' && await alreadyRunning(origin, port)) return reused()
    throw new LocalApiError(`无法监听本机端口 ${port}。请检查端口和权限，再重启前端。`)
  }
  return {
    owned: true, port: server.address().port, notice: `已启动本机 API。${notice}`,
    close() {
      return new Promise((resolve) => { server.close(resolve); server.closeAllConnections() })
    },
  }
}
