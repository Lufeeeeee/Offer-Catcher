// 迷你 XML 解析器：仅用于 docx 的 WordprocessingML/VML，无依赖，Node 与浏览器通用
export function parseXml(xml) {
  let i = 0
  const n = xml.length
  function decode(s) {
    return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (_, e) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return String.fromCodePoint(code)
      }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e]
    })
  }
  function skipMisc() {
    for (;;) {
      if (xml.startsWith('<?', i)) { i = xml.indexOf('?>', i) + 2; continue }
      if (xml.startsWith('<!--', i)) { i = xml.indexOf('-->', i) + 3; continue }
      if (xml.startsWith('<!', i)) { i = xml.indexOf('>', i) + 1; continue }
      if (/\s/.test(xml[i] || '')) { i++; continue }
      break
    }
  }
  function parseEl() {
    // xml[i] === '<'
    i++
    let start = i
    while (i < n && !/[\s/>]/.test(xml[i])) i++
    const tag = xml.slice(start, i)
    const attrs = {}
    for (;;) {
      while (i < n && /\s/.test(xml[i])) i++
      if (xml[i] === '/' ) { i += 2; return { type: 'el', tag, attrs, children: [] } }
      if (xml[i] === '>') { i++; break }
      start = i
      while (i < n && !/[\s=/>]/.test(xml[i])) i++
      const name = xml.slice(start, i)
      while (i < n && /\s/.test(xml[i])) i++
      let value = ''
      if (xml[i] === '=') {
        i++
        while (i < n && /\s/.test(xml[i])) i++
        const q = xml[i]
        i++
        start = i
        while (i < n && xml[i] !== q) i++
        value = decode(xml.slice(start, i))
        i++
      }
      if (name) attrs[name] = value
    }
    const children = []
    for (;;) {
      if (i >= n) break
      if (xml.startsWith('</', i)) {
        const end = xml.indexOf('>', i)
        i = end + 1
        break
      }
      if (xml.startsWith('<!--', i)) { i = xml.indexOf('-->', i) + 3; continue }
      if (xml.startsWith('<![CDATA[', i)) {
        const end = xml.indexOf(']]>', i)
        children.push({ type: 'text', value: xml.slice(i + 9, end) })
        i = end + 3
        continue
      }
      if (xml[i] === '<') { children.push(parseEl()); continue }
      start = i
      while (i < n && xml[i] !== '<') i++
      const text = decode(xml.slice(start, i))
      if (text) children.push({ type: 'text', value: text })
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

const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escAttr = (s) => escText(s).replace(/"/g, '&quot;')

// 序列化回 XML：保留 tag/attrs 前缀，空元素自闭合，文本/属性转义
export function serializeXml(node) {
  if (!node) return ''
  if (node.type === 'text') return escText(node.value)
  const attrs = Object.entries(node.attrs || {}).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('')
  const kids = node.children || []
  if (!kids.length) return `<${node.tag}${attrs}/>`
  return `<${node.tag}${attrs}>${kids.map(serializeXml).join('')}</${node.tag}>`
}
