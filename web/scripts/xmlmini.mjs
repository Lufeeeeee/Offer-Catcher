// 迷你 XML 解析器：仅用于 docx 的 WordprocessingML/VML，无依赖，Node 与浏览器通用
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escapeChar = (char) => escapes[char]
const isSpace = (code) => code === 32 || (code >= 9 && code <= 13)
  || (code > 127 && /\s/.test(String.fromCharCode(code)))

function decodeEntity(_, entity) {
  if (entity[0] !== '#') return entities[entity]
  return String.fromCodePoint(entity[1] === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10))
}

const decode = (s) => s.includes('&') ? s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, decodeEntity) : s

export function parseXml(xml) {
  let i = 0
  const n = xml.length
  const skipSpace = () => { while (isSpace(xml.charCodeAt(i))) i++ }
  function readName(attribute) {
    const start = i
    while (i < n) {
      const code = xml.charCodeAt(i)
      if (code === 47 || code === 62 || (attribute && code === 61) || isSpace(code)) break
      i++
    }
    return xml.slice(start, i)
  }
  function endOf(marker, start) {
    const end = xml.indexOf(marker, start)
    if (end < 0) throw new Error(`XML: missing ${marker}`)
    return end
  }
  function skipMisc() {
    skipSpace()
    while (xml.startsWith('<?', i) || xml.startsWith('<!', i)) {
      if (xml.startsWith('<?', i)) i = endOf('?>', i + 2) + 2
      else if (xml.startsWith('<!--', i)) i = endOf('-->', i + 4) + 3
      else i = endOf('>', i + 2) + 1
      skipSpace()
    }
  }
  function parseEl() {
    i++
    const tag = readName(false)
    const attrs = {}
    for (;;) {
      skipSpace()
      if (xml[i] === '/') { i += 2; return { type: 'el', tag, attrs, children: [] } }
      if (xml[i] === '>') { i++; break }
      const name = readName(true)
      skipSpace()
      let value = ''
      if (xml[i] === '=') {
        i++
        skipSpace()
        const end = endOf(xml[i], i + 1)
        value = decode(xml.slice(i + 1, end))
        i = end + 1
      }
      if (!name) throw new Error('XML: missing attribute name')
      attrs[name] = value
    }
    const children = []
    for (;;) {
      if (i >= n) break
      if (xml.startsWith('</', i)) {
        i = endOf('>', i + 2) + 1
        break
      }
      if (xml.startsWith('<!--', i)) { i = endOf('-->', i + 4) + 3; continue }
      if (xml.startsWith('<![CDATA[', i)) {
        const end = endOf(']]>', i + 9)
        children.push({ type: 'text', value: xml.slice(i + 9, end) })
        i = end + 3
        continue
      }
      if (xml[i] === '<') { children.push(parseEl()); continue }
      const start = i
      const end = xml.indexOf('<', i)
      i = end < 0 ? n : end
      if (i > start) children.push({ type: 'text', value: decode(xml.slice(start, i)) })
    }
    return { type: 'el', tag, attrs, children }
  }
  skipMisc()
  const root = parseEl()
  return root
}

export function els(node, tag) {
  return (node?.children || []).filter((c) => c.type === 'el' && (!tag || c.tag === tag))
}
export function el(node, tag) {
  return (node?.children || []).find((c) => c.type === 'el' && c.tag === tag) || null
}
export function deepEl(node, tag) {
  if (!node) return null
  if (node.type === 'el' && node.tag === tag) return node
  for (const c of node.children || []) {
    if (c.type === 'el') { const hit = deepEl(c, tag); if (hit) return hit }
  }
  return null
}
export function deepEls(node, tag, out = []) {
  if (!node) return out
  if (node.type === 'el' && node.tag === tag) out.push(node)
  for (const c of node.children || []) if (c.type === 'el') deepEls(c, tag, out)
  return out
}
export function textOf(node) {
  if (!node) return ''
  if (node.type === 'text') return node.value
  return (node.children || []).map(textOf).join('')
}

const escText = (s) => String(s).replace(/[&<>]/g, escapeChar)
const escAttr = (s) => String(s).replace(/[&<>"]/g, escapeChar)

// 序列化回 XML：保留 tag/attrs 前缀，空元素自闭合，文本/属性转义
export function serializeXml(node) {
  if (!node) return ''
  if (node.type === 'text') return escText(node.value)
  const attrs = Object.entries(node.attrs || {}).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('')
  const kids = node.children || []
  if (!kids.length) return `<${node.tag}${attrs}/>`
  return `<${node.tag}${attrs}>${kids.map(serializeXml).join('')}</${node.tag}>`
}
