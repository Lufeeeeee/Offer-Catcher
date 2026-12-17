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
  function compressedData(entry) {
    const lo = entry.offset
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true)
    return u8.subarray(start, start + entry.compressedSize)
  }
  async function get(name) {
    const entry = byName.get(name)
    if (!entry) return null
    const raw = compressedData(entry)
    if (entry.method === 0) return raw.slice()
    if (entry.method === 8) return inflateRaw(raw)
    throw new Error('zip: unsupported method ' + entry.method)
  }
  function getRaw(name) {
    const entry = byName.get(name)
    if (!entry) return null
    const { method, crc32, compressedSize, uncompressedSize } = entry
    return { data: compressedData(entry).slice(), method, crc32, compressedSize, uncompressedSize }
  }
  return { entries, get, getRaw, names: () => entries.map((e) => e.name), has: (n) => byName.has(n) }
}

// writeZip(entries) → Uint8Array。entries:[{name, data:Uint8Array, method?, crc32?, compressedSize?}]
// 默认 stored；若条目带 method=8 + 原始压缩数据则原样保留（用于未改动条目）。
export function writeZip(entries) {
  const encoder = new TextEncoder()
  let centralStart = 0
  let centralSize = 0
  const parts = entries.map((entry) => {
    const name = encoder.encode(entry.name)
    const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data)
    centralStart += 30 + name.length + data.length
    centralSize += 46 + name.length
    return { entry, name, data }
  })
  const out = new Uint8Array(centralStart + centralSize + 22)
  const view = new DataView(out.buffer)
  const u16 = (at, value) => view.setUint16(at, value, true)
  const u32 = (at, value) => view.setUint32(at, value, true)
  let local = 0
  let central = centralStart
  for (const { entry, name, data } of parts) {
    u32(local, 0x04034b50)
    u16(local + 4, 20)
    u16(local + 6, 0x0800)
    u16(local + 8, entry.method ?? 0)
    u16(local + 12, 0x21)
    u32(local + 14, entry.crc32 ?? crc32(data))
    u32(local + 18, entry.compressedSize ?? data.length)
    u32(local + 22, entry.uncompressedSize ?? data.length)
    u16(local + 26, name.length)
    out.set(name, local + 30)
    out.set(data, local + 30 + name.length)

    u32(central, 0x02014b50)
    u16(central + 4, 20)
    // The central directory repeats the local header fields after its creator version.
    out.copyWithin(central + 6, local + 4, local + 30)
    u32(central + 42, local)
    out.set(name, central + 46)
    local += 30 + name.length + data.length
    central += 46 + name.length
  }
  u32(central, 0x06054b50)
  u16(central + 8, entries.length)
  u16(central + 10, entries.length)
  u32(central + 12, centralSize)
  u32(central + 16, centralStart)
  return out
}
