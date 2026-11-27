// 通用 ZIP 读写（Node 与浏览器共用）。docx 运行时手术依赖：读取原始条目 + 仅重写 document.xml。
// 读取：EOCD 扫描 → 中央目录 → 按需 inflate（Node zlib.inflateRawSync / 浏览器 DecompressionStream）。
// 写入：全部 stored(method 0) + 自实现 CRC32 + 本地头/中央目录/EOCD，保留未改动条目的原始压缩数据。

const isNode = typeof process !== 'undefined' && !!process.versions?.node

let nodeInflate = null

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function findEOCD(buf) {
  // 从尾部向前扫描 EOCD 签名 0x06054b50（注释最长 65535）
  const min = Math.max(0, buf.length - 22 - 65535)
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) return i
  }
  return -1
}

async function inflateRaw(data) {
  if (isNode) {
    // 懒加载，避免顶层 await（Vite 默认 build target 不支持）
    if (!nodeInflate) nodeInflate = (await import('node:zlib')).inflateRawSync
    return new Uint8Array(nodeInflate(Buffer.from(data)))
  }
  const ds = new DecompressionStream('deflate-raw')
  const stream = new Blob([data]).stream().pipeThrough(ds)
  const ab = await new Response(stream).arrayBuffer()
  return new Uint8Array(ab)
}

// readZip(buf) → { entries:[{name,method,crc32,compressedSize,uncompressedSize,offset}], get(name)→Promise<Uint8Array>, names() }
export async function readZip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  const eocd = findEOCD(u8)
  if (eocd < 0) throw new Error('zip: EOCD not found')
  const count = dv.getUint16(eocd + 10, true)
  let ptr = dv.getUint32(eocd + 16, true)
  const entries = []
  const decoder = new TextDecoder('utf-8')
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(ptr, true) !== 0x02014b50) break
    const method = dv.getUint16(ptr + 10, true)
    const crc = dv.getUint32(ptr + 16, true)
    const compressedSize = dv.getUint32(ptr + 20, true)
    const uncompressedSize = dv.getUint32(ptr + 24, true)
    const nameLen = dv.getUint16(ptr + 28, true)
    const extraLen = dv.getUint16(ptr + 30, true)
    const commentLen = dv.getUint16(ptr + 32, true)
    const offset = dv.getUint32(ptr + 42, true)
    const name = decoder.decode(u8.subarray(ptr + 46, ptr + 46 + nameLen))
    entries.push({ name, method, crc32: crc, compressedSize, uncompressedSize, offset })
    ptr += 46 + nameLen + extraLen + commentLen
  }
  const byName = new Map(entries.map((e) => [e.name, e]))
  async function get(name) {
    const e = byName.get(name)
    if (!e) return null
    // 本地头：30 字节固定 + nameLen + extraLen
    const lo = e.offset
    const nameLen = dv.getUint16(lo + 26, true)
    const extraLen = dv.getUint16(lo + 28, true)
    const start = lo + 30 + nameLen + extraLen
    const raw = u8.subarray(start, start + e.compressedSize)
    if (e.method === 0) return raw.slice()
    if (e.method === 8) return inflateRaw(raw)
    throw new Error('zip: unsupported method ' + e.method)
  }
  // 原始压缩字节（不解压），用于未改动条目原样保留 method/crc/size
  function getRaw(name) {
    const e = byName.get(name)
    if (!e) return null
    const lo = e.offset
    const nameLen = dv.getUint16(lo + 26, true)
    const extraLen = dv.getUint16(lo + 28, true)
    const start = lo + 30 + nameLen + extraLen
    return { data: u8.slice(start, start + e.compressedSize), method: e.method, crc32: e.crc32, compressedSize: e.compressedSize, uncompressedSize: e.uncompressedSize }
  }
  return { entries, get, getRaw, names: () => entries.map((e) => e.name), has: (n) => byName.has(n) }
}

// writeZip(entries) → Uint8Array。entries:[{name, data:Uint8Array, method?, crc32?, compressedSize?}]
// 默认 stored；若条目带 method=8 + 原始压缩数据则原样保留（用于未改动条目）。
export function writeZip(entries) {
  const encoder = new TextEncoder()
  const locals = []
  const centrals = []
  let offset = 0
  for (const e of entries) {
    const nameBytes = encoder.encode(e.name)
    const data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data)
    const method = e.method ?? 0
    const crc = e.crc32 ?? crc32(data)
    const csize = e.compressedSize ?? data.length
    const usize = e.uncompressedSize ?? data.length
    const local = new Uint8Array(30 + nameBytes.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true) // version needed
    lv.setUint16(6, 0x0800, true) // UTF-8 flag
    lv.setUint16(8, method, true)
    lv.setUint16(10, 0, true) // time
    lv.setUint16(12, 0x21, true) // date (1980-01-01)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, csize, true)
    lv.setUint32(22, usize, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    local.set(data, 30 + nameBytes.length)
    locals.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true) // version made by
    cv.setUint16(6, 20, true) // version needed
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, method, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0x21, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, csize, true)
    cv.setUint32(24, usize, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true) // extra
    cv.setUint16(32, 0, true) // comment
    cv.setUint16(34, 0, true) // disk
    cv.setUint16(36, 0, true) // internal attrs
    cv.setUint32(38, 0, true) // external attrs
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((s, c) => s + c.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  const total = offset + centralSize + 22
  const out = new Uint8Array(total)
  let p = 0
  for (const l of locals) { out.set(l, p); p += l.length }
  for (const c of centrals) { out.set(c, p); p += c.length }
  out.set(eocd, p)
  return out
}
