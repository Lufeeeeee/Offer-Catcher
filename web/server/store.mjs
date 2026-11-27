// 简历历史持久化：data/resumes.json 存索引，data/resumes/<id>.docx 存文件。
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DATA = process.env.OFFER_CATCHER_DATA_DIR ? path.resolve(process.env.OFFER_CATCHER_DATA_DIR) : path.join(ROOT, 'data')
const RDIR = path.join(DATA, 'resumes')
const DB = path.join(DATA, 'resumes.json')
let writeQueue = Promise.resolve()

function enqueue(operation) {
  const result = writeQueue.then(operation)
  writeQueue = result.then(() => undefined, () => undefined)
  return result
}

async function readAll() {
  let raw
  try {
    raw = await readFile(DB, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  const all = JSON.parse(raw)
  if (!Array.isArray(all)) throw new Error('resume database must be an array')
  return all
}

// 同目录临时文件 + rename，读取方只会看到完整旧版本或完整新版本。
async function writeAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`)
  try {
    await writeFile(tmp, data)
    await rename(tmp, file)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

async function writeIndex(all) {
  await writeAtomic(DB, JSON.stringify(all, null, 2))
}

export async function listResumes() {
  return readAll()
}

export function saveResume(bytes, meta) {
  return enqueue(async () => {
    const id = randomUUID()
    const file = id + '.docx'
    const docxPath = path.join(RDIR, file)
    try {
      await writeAtomic(docxPath, Buffer.from(bytes))
      const rec = { id, ...meta, file, size: bytes.length, createdAt: new Date().toISOString() }
      const all = await readAll()
      all.unshift(rec)
      await writeIndex(all)
      return rec
    } catch (e) {
      // 索引未成功提交时不得留下无法管理的孤立 DOCX。
      await unlink(docxPath).catch(() => {})
      throw e
    }
  })
}

export async function getResumeRecord(id) {
  const all = await readAll()
  return all.find((r) => r.id === id) || null
}

export async function getResume(id) {
  const rec = await getResumeRecord(id)
  if (!rec) return null
  try {
    const buf = await readFile(path.join(RDIR, rec.file))
    return { rec, buf }
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}

export function deleteResume(id) {
  return enqueue(async () => {
    const all = await readAll()
    const rec = all.find((r) => r.id === id)
    if (!rec) return false
    await writeIndex(all.filter((r) => r.id !== id))
    try {
      await unlink(path.join(RDIR, rec.file))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
    return true
  })
}

export { writeAtomic, enqueue, DATA }
