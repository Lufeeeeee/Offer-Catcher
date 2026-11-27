// Word COM → PDF：动态请求串行执行，离线批量渲染复用同一实现。
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/word-to-pdf.ps1', import.meta.url))
const DYNAMIC_TIMEOUT = 60_000
const queue = []
let active = false

export class WordPdfError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function stopWordProcess(statusPath, waitMs = 0) {
  const deadline = Date.now() + waitMs
  let pid = 0
  // COM 启动期间 PID 可能尚未写入，先给本任务一个短暂的登记窗口。
  while (true) {
    try {
      pid = Number(await readFile(statusPath, 'utf8'))
    } catch {}
    if (Number.isInteger(pid) && pid > 0) break
    if (Date.now() >= deadline) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  await new Promise((resolve) => {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-Command', `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'WINWORD') { Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue }`,
    ], { stdio: 'ignore', windowsHide: true })
    child.on('error', resolve)
    child.on('close', resolve)
  })
}

async function runConversion(jobs, timeoutMs = 0) {
  const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-pdf-job-'))
  const manifest = path.join(work, 'jobs.json')
  const statusPath = path.join(work, 'word.pid')
  try {
    await writeFile(manifest, JSON.stringify(jobs), 'utf8')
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
    await rm(work, { recursive: true, force: true })
  }
}

// 离线脚本使用现有输入文件，可一次批量渲染并复用同一个 Word 实例。
export async function renderWordFiles(jobs, timeoutMs = 0) {
  return runConversion(jobs, timeoutMs)
}

async function renderTask(task) {
  const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-preview-'))
  try {
    const ext = /^\.docx?$/i.test(task.extension) ? task.extension.toLowerCase() : '.docx'
    const input = path.join(work, 'resume' + ext)
    const output = path.join(work, 'resume.pdf')
    await writeFile(input, Buffer.from(task.bytes))
    await runConversion([{ input, output }], DYNAMIC_TIMEOUT)
    return new Uint8Array(await readFile(output))
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

async function drain() {
  if (active) return
  const task = queue.shift()
  if (!task) return
  active = true
  try {
    task.resolve(await renderTask(task))
  } catch (e) {
    task.reject(e instanceof WordPdfError ? e : new WordPdfError(503, 'PREVIEW_UNAVAILABLE', 'Word 渲染不可用'))
  } finally {
    active = false
    void drain()
  }
}

export function renderWordPdf(bytes, extension = '.docx') {
  if (queue.length >= 2) {
    return Promise.reject(new WordPdfError(429, 'PREVIEW_BUSY', 'Word 预览排队已满，请稍后重试'))
  }
  return new Promise((resolve, reject) => {
    queue.push({ bytes, extension, resolve, reject })
    void drain()
  })
}
