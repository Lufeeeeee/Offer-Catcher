// 端侧简历历史：localStorage 存索引与 base64 文件内容，记录结构与 server/store.mjs 对齐。
const KEY = 'offer-catcher-resumes-local'

function readAll() {
  try {
    const raw = localStorage.getItem(KEY)
    const all = raw ? JSON.parse(raw) : []
    return Array.isArray(all) ? all : []
  } catch {
    return []
  }
}

function writeAll(all) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    throw new Error('本机存储空间不足，请先删除部分历史简历')
  }
}

function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function fromBase64(b64) {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function publicRec(rec) {
  return { id: rec.id, name: rec.name, intent: rec.intent || '', templateId: rec.templateId, size: rec.size, createdAt: rec.createdAt, editable: !!rec.sourceInfo }
}

export function listLocalResumes() {
  return readAll().map(publicRec)
}

export function saveLocalResume(bytes, meta) {
  const rec = {
    id: crypto.randomUUID(),
    ...meta,
    size: bytes.length,
    createdAt: new Date().toISOString(),
    data: toBase64(bytes),
  }
  const all = readAll()
  all.unshift(rec)
  writeAll(all)
  return publicRec(rec)
}

export function getLocalResumeRecord(id) {
  return readAll().find((r) => r.id === id) || null
}

export function getLocalResume(id) {
  const rec = getLocalResumeRecord(id)
  if (!rec || !rec.data) return null
  return { rec, bytes: fromBase64(rec.data) }
}

export function deleteLocalResume(id) {
  const all = readAll()
  const next = all.filter((r) => r.id !== id)
  if (next.length === all.length) return false
  writeAll(next)
  return true
}
