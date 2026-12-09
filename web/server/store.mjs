// 新记录按所有者存放，永不回读旧的全局索引或 web/data。
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = fileURLToPath(new URL('..', import.meta.url))
const DEFAULT_DATA_DIR = path.resolve(WEB, '..', '.offer-catcher-runtime')
const RESUME_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function realLocation(dir) {
  try {
    return realpathSync(dir)
  } catch (e) {
    if (e.code !== 'ENOENT' || path.dirname(dir) === dir) throw e
    return path.join(realLocation(path.dirname(dir)), path.basename(dir))
  }
}

export function resolveDataDir(value = process.env.OFFER_CATCHER_DATA_DIR) {
  const relative = path.relative(realpathSync(WEB), realLocation(path.resolve(value || DEFAULT_DATA_DIR)))
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new Error('OFFER_CATCHER_DATA_DIR must be outside the web root')
  }
  return path.resolve(value || DEFAULT_DATA_DIR)
}

export function ownerHash(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null
  return createHash('sha256').update(token).digest('hex')
}

// 同目录临时文件 + rename，读取方只会看到完整旧版本或完整新版本。
export async function writeAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`)
  try {
    await writeFile(tmp, data, { mode: 0o600, flag: 'wx' })
    await rename(tmp, file)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}

const queues = new Map()

function enqueue(key, operation) {
  const result = (queues.get(key) || Promise.resolve()).then(operation)
  const tail = result.then(() => undefined, () => undefined)
  queues.set(key, tail)
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return result
}

export function createResumeStore(dataDir) {
  function files(owner) {
    if (typeof owner !== 'string' || !/^[a-f0-9]{64}$/.test(owner)) throw new Error('Valid owner required')
    const directory = path.join(dataDir, 'owners', owner)
    return { directory, index: path.join(directory, 'resumes.json') }
  }

  async function listResumes(owner) {
    let raw
    try {
      raw = await readFile(files(owner).index, 'utf8')
    } catch (e) {
      if (e.code === 'ENOENT') return []
      throw e
    }
    const all = JSON.parse(raw)
    if (!Array.isArray(all)) throw new Error('Resume database must be an array')
    return all.filter((r) => r && typeof r.id === 'string' && RESUME_ID.test(r.id))
  }

  function saveResume(owner, bytes, meta) {
    const { directory, index } = files(owner)
    return enqueue(index, async () => {
      const all = await listResumes(owner)
      const id = randomUUID()
      const file = path.join(directory, `${id}.docx`)
      try {
        await writeAtomic(file, Buffer.from(bytes))
        const rec = { ...meta, id, size: bytes.length, createdAt: new Date().toISOString() }
        await writeAtomic(index, JSON.stringify([rec, ...all], null, 2))
        return rec
      } catch (e) {
        await unlink(file).catch(() => {})
        throw e
      }
    })
  }

  async function getResumeRecord(owner, id) {
    if (!RESUME_ID.test(id)) return null
    return (await listResumes(owner)).find((r) => r.id === id) || null
  }

  async function getResume(owner, id) {
    const rec = await getResumeRecord(owner, id)
    if (!rec) return null
    try {
      return { rec, buf: await readFile(path.join(files(owner).directory, `${rec.id}.docx`)) }
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }

  function deleteResume(owner, id) {
    if (!RESUME_ID.test(id)) return false
    const { directory, index } = files(owner)
    return enqueue(index, async () => {
      const all = await listResumes(owner)
      if (!all.some((r) => r.id === id)) return false
      await unlink(path.join(directory, `${id}.docx`)).catch((e) => { if (e.code !== 'ENOENT') throw e })
      await writeAtomic(index, JSON.stringify(all.filter((r) => r.id !== id), null, 2))
      return true
    })
  }

  return { listResumes, saveResume, getResumeRecord, getResume, deleteResume }
}
