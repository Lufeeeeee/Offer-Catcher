// DOCX → PDF：动态请求串行执行；离线批量渲染仍使用 Word COM。
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/word-to-pdf.ps1', import.meta.url))
const DYNAMIC_TIMEOUT = 60_000
const MAX_PDF_BYTES = 32 * 1024 * 1024
const queue = []
let active = false

const cleanup = (dir) => rm(dir, { recursive: true, force: true, maxRetries: 3 })

export class WordPdfError extends Error {
  constructor(status, code, message, renderer = 'Word') {
    super(message)
    this.status = status
    this.code = code
    this.renderer = renderer
  }
}

const unavailable = (renderer) => new WordPdfError(503, 'PREVIEW_UNAVAILABLE', `${renderer} 渲染不可用`, renderer)
const timeout = (renderer) => new WordPdfError(504, 'PREVIEW_TIMEOUT', `${renderer} 渲染超时`, renderer)


async function stopWordProcess(statusPath, waitMs = 0) {
  const deadline = Date.now() + waitMs
  let pid = 0
  // COM 启动期间 PID 可能尚未写入，先给本任务一个短暂的登记窗口。
  while (true) {
    try {
      pid = Number(await readFile(statusPath, 'utf8'))
    } catch {}
    if (Number.isInteger(pid) && pid > 0 && pid <= 0xFFFFFFFF) break
    if (Date.now() >= deadline) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await new Promise((resolve) => {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-Command', `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'WINWORD') { Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue }`,
    ], { stdio: 'ignore', windowsHide: true })
    const timer = setTimeout(() => { child.kill(); resolve() }, 5000)
    const done = () => { clearTimeout(timer); resolve() }
    child.once('error', done)
    child.once('close', done)
  })
}

async function runConversion(jobs, timeoutMs = 0) {
  const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-pdf-job-'))
  const manifest = path.join(work, 'jobs.json')
  const statusPath = path.join(work, 'word.pid')
  try {
    await writeFile(manifest, JSON.stringify(jobs), { encoding: 'utf8', mode: 0o600 })
    let timedOut = false
    await new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
        '-ManifestPath', manifest, '-StatusPath', statusPath,
      ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk) => { if (stdout.length < 16000) stdout += chunk.toString() })
      child.stderr.on('data', (chunk) => { if (stderr.length < 16000) stderr += chunk.toString() })
      let stopPromise = null
      const timer = timeoutMs > 0 ? setTimeout(() => {
        timedOut = true
        stopPromise = (async () => {
          await stopWordProcess(statusPath, 15000)
          child.kill()
        })()
      }, timeoutMs) : null
      child.on('error', (e) => {
        if (timer) clearTimeout(timer)
        reject(new WordPdfError(503, 'PREVIEW_UNAVAILABLE', '无法启动 Word 渲染器：' + e.message))
      })
      child.on('close', async (code) => {
        if (timer) clearTimeout(timer)
        if (timedOut) {
          if (stopPromise) await stopPromise
          else await stopWordProcess(statusPath)
          reject(new WordPdfError(504, 'PREVIEW_TIMEOUT', 'Word 渲染超时'))
          return
        }
        if (code !== 0) {
          reject(new WordPdfError(503, 'PREVIEW_UNAVAILABLE', `Word 渲染失败${stderr ? '：' + stderr.slice(-1200) : ''}`))
          return
        }
        resolve(stdout)
      })
    })
    for (const job of jobs) {
      const info = await stat(job.output)
      if (!info.size) throw new Error('empty pdf')
    }
  } catch (e) {
    if (e instanceof WordPdfError) throw e
    throw new WordPdfError(503, 'PREVIEW_UNAVAILABLE', 'Word 渲染不可用：' + e.message)
  } finally {
    await cleanup(work)
  }
}

// 离线脚本使用现有输入文件，可一次批量渲染并复用同一个 Word 实例。
export async function renderWordFiles(jobs, timeoutMs = 0) {
  return runConversion(jobs, timeoutMs)
}

async function renderTask(bytes, extension, convert) {
  const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-preview-'))
  try {
    const ext = /^\.docx?$/i.test(extension) ? extension.toLowerCase() : '.docx'
    const input = path.join(work, 'resume' + ext)
    const output = path.join(work, 'resume.pdf')
    await writeFile(input, Buffer.from(bytes), { mode: 0o600, flag: 'wx' })
    await convert({ input, output }, work)
    const info = await stat(output)
    if (!info.isFile() || info.size < 5 || info.size > MAX_PDF_BYTES) throw new Error('invalid pdf size')
    const pdf = await readFile(output)
    if (pdf.toString('ascii', 0, 5) !== '%PDF-') throw new Error('invalid pdf header')
    return new Uint8Array(pdf)
  } finally {
    await cleanup(work)
  }
}

async function drain() {
  if (active) return
  const task = queue.shift()
  if (!task) return
  active = true
  try {
    task.resolve(await task.convert())
  } catch (e) {
    task.reject(e instanceof WordPdfError ? e : unavailable(task.renderer))
  } finally {
    active = false
    void drain()
  }
}

function enqueue(renderer, convert) {
  if (queue.length >= 2) {
    return Promise.reject(new WordPdfError(429, 'PREVIEW_BUSY', `${renderer} 预览排队已满，请稍后重试`, renderer))
  }
  return new Promise((resolve, reject) => {
    queue.push({ renderer, convert, resolve, reject })
    void drain()
  })
}

export function renderWordPdf(bytes, extension = '.docx') {
  return enqueue('Word', () => renderTask(bytes, extension, (job) => runConversion([job], DYNAMIC_TIMEOUT)))
}

async function runLibreOffice({ input }, work, executable, timeoutMs, spawnProcess) {
  const renderer = 'LibreOffice'
  const profile = path.join(work, 'profile')
  const temp = path.join(work, 'tmp')
  await Promise.all([mkdir(profile, { mode: 0o700 }), mkdir(temp, { mode: 0o700 })])
  // 隔离实例配置与临时文件，不将应用环境变量（例如共享 AI 密钥）传给子进程。
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => (
    /^(?:PATH|LANG|LANGUAGE|LC_[A-Z_]+|FONTCONFIG_(?:FILE|PATH)|SYSTEMROOT|WINDIR)$/i.test(key)
  )))
  Object.assign(env, { HOME: work, XDG_CACHE_HOME: work, TMPDIR: temp, TEMP: temp, TMP: temp })
  const grouped = process.platform !== 'win32'
  await new Promise((resolve, reject) => {
    const child = spawnProcess(executable, [
      `-env:UserInstallation=${pathToFileURL(profile).href}`,
      '--headless', '--nologo', '--nodefault', '--norestore',
      '--convert-to', 'pdf:writer_pdf_Export', '--outdir', work, input,
    ], { cwd: work, env, shell: false, stdio: 'ignore', windowsHide: true, detached: grouped })
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      // soffice 可能启动 soffice.bin；在 Linux 上结束整个专用进程组。
      if (grouped && child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); return } catch { /* 回退到直接子进程 */ }
      }
      try { child.kill('SIGKILL') } catch { /* 进程可能已退出 */ }
    }, timeoutMs)
    child.once('error', () => {
      clearTimeout(timer)
      reject(timedOut ? timeout(renderer) : unavailable(renderer))
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (timedOut) reject(timeout(renderer))
      else if (code !== 0) reject(unavailable(renderer))
      else resolve()
    })
  })
}

export function createPreviewRenderer({
  backend = process.env.OFFER_CATCHER_PDF_RENDERER ?? (process.platform === 'linux' ? 'libreoffice' : 'word'),
  soffice = process.env.OFFER_CATCHER_SOFFICE || 'soffice',
  timeoutMs = DYNAMIC_TIMEOUT,
  spawnProcess = spawn,
} = {}) {
  if (backend === 'word' && process.platform === 'win32') return { name: 'Word', render: renderWordPdf }
  if (backend === 'libreoffice') {
    const name = 'LibreOffice'
    return {
      name,
      render: (bytes) => enqueue(name, () => renderTask(bytes, '.docx', (job, work) => (
        runLibreOffice(job, work, soffice, timeoutMs, spawnProcess)
      ))),
    }
  }
  return { name: 'PDF', render: async () => { throw unavailable('PDF') } }
}
