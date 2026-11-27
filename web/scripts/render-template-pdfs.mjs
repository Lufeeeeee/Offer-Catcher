// 从用户原 ZIP 直接渲染原版 PDF：DOC/DOCX 均不经过 HTML 转换。
import { mkdtemp, readFile, writeFile, mkdir, readdir, rm, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readZip } from '../src/lib/zip.js'
import { renderWordFiles } from '../server/wordPdf.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ZIP = process.env.RESUME_TEMPLATE_ZIP || 'c:\\Users\\admin\\Desktop\\单页简历326款.zip'
const OUT = path.join(ROOT, 'public', 'templates', 'pdf')
const requested = new Set(process.argv.slice(2))
const work = await mkdtemp(path.join(tmpdir(), 'offer-catcher-originals-'))
const STAGE = path.join(work, 'pdf')

try {
  const templates = JSON.parse(await readFile(path.join(ROOT, 'src', 'templates', 'index.json'), 'utf8'))
  const expected = new Set(templates.map((t) => t.id))
  const archive = await readZip(new Uint8Array(await readFile(ZIP)))
  const names = archive.names().filter((name) => /\.docx?$/i.test(name) && !name.startsWith('__MACOSX'))
  await mkdir(STAGE, { recursive: true })
  const jobs = []
  for (const name of names) {
    const ext = path.extname(name).toLowerCase()
    const id = path.basename(name, ext)
    if (requested.size && !requested.has(id)) continue
    if (!expected.has(id)) throw new Error('原 ZIP 中存在未知模板：' + id)
    const input = path.join(work, id + ext)
    const output = path.join(STAGE, id + '.pdf')
    await writeFile(input, Buffer.from(await archive.get(name)))
    await rm(output, { force: true })
    jobs.push({ id, input, output })
  }
  if (requested.size) {
    const missing = [...requested].filter((id) => !jobs.some((job) => job.id === id))
    if (missing.length) throw new Error('原 ZIP 缺少：' + missing.join(', '))
  } else if (jobs.length !== expected.size) {
    throw new Error(`模板数量不符：ZIP ${jobs.length} / 索引 ${expected.size}`)
  }

  let conversionError = null
  try {
    await renderWordFiles(jobs)
  } catch (e) {
    conversionError = e
  }

  const failures = []
  for (const job of jobs) {
    try {
      const loading = getDocument({ url: job.output, useSystemFonts: true })
      const doc = await loading.promise
      if (doc.numPages !== 1) throw new Error(`页数 ${doc.numPages}`)
      const page = await doc.getPage(1)
      const viewport = page.getViewport({ scale: 1 })
      const operators = await page.getOperatorList()
      if (viewport.width < 100 || viewport.height < 100 || !operators.fnArray.length) throw new Error('页面内容为空')
      await loading.destroy()
      console.log('OK', job.id, Math.round(viewport.width), Math.round(viewport.height))
    } catch (e) {
      failures.push(`${job.id}: ${e.message}`)
    }
  }
  if (failures.length) throw new Error(failures.join('\n'))
  // Word 的 mso*.tmp 只留在暂存目录，校验通过后再发布正式 PDF。
  await mkdir(OUT, { recursive: true })
  for (const job of jobs) await copyFile(job.output, path.join(OUT, job.id + '.pdf'))
  const disk = (await readdir(OUT)).filter((name) => name.endsWith('.pdf')).map((name) => path.basename(name, '.pdf'))
  if (!requested.size) {
    for (const id of expected) if (!disk.includes(id)) failures.push(`${id}: PDF 缺失`)
    for (const id of disk) if (!expected.has(id)) failures.push(`${id}: 额外 PDF`)
  }
  if (failures.length) throw new Error(failures.join('\n'))
  if (conversionError) console.error(conversionError.message)
  console.log(`TOTAL ${jobs.length} OK ${jobs.length} FAIL 0`)
} finally {
  await rm(work, { recursive: true, force: true })
}
