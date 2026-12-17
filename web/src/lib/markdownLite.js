// 轻量 Markdown 解析器：支持标题、段落、列表、引用、代码块、表格、分隔线与常见行内格式。
// 纯函数，无 React / DOM 依赖；不解析原始 HTML，链接仅放行 http/https/mailto。

const FENCE = /^\s*(```+|~~~+)\s*([\w+-]*)\s*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/
const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const UL = /^\s{0,3}[-*+]\s+(.+)$/
const OL = /^\s{0,3}(\d+)[.)]\s+(.+)$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function splitTableRow(line) {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|')) text = text.slice(0, -1)
  const cells = []
  let current = ''
  let inCode = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '`') inCode = !inCode
    if (ch === '|' && !inCode) { cells.push(current.trim()); current = ''; continue }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function tableAlignments(separatorLine) {
  return splitTableRow(separatorLine).map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    return 'left'
  })
}

export function parseBlocks(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i += 1; continue }
    const fence = line.match(FENCE)
    if (fence) {
      const marker = fence[1][0]
      const lang = fence[2] || ''
      const body = []
      i += 1
      while (i < lines.length && !new RegExp(`^\\s*${marker === '`' ? '```+' : '~~~+'}\\s*$`).test(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      else if (body.at(-1) === '') body.pop()
      blocks.push({ type: 'code', lang, text: body.join('\n') })
      continue
    }
    const heading = line.match(HEADING)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      i += 1
      continue
    }
    if (HR.test(line)) { blocks.push({ type: 'hr' }); i += 1; continue }
    if (QUOTE.test(line)) {
      const body = []
      while (i < lines.length && QUOTE.test(lines[i])) { body.push(lines[i].match(QUOTE)[1]); i += 1 }
      blocks.push({ type: 'quote', text: body.join('\n') })
      continue
    }
    if (UL.test(line) || OL.test(line)) {
      const ordered = OL.test(line)
      const items = []
      while (i < lines.length) {
        const match = ordered ? lines[i].match(OL) : lines[i].match(UL)
        if (!match) {
          if (lines[i].trim() && items.length && /^\s{2,}/.test(lines[i])) {
            items[items.length - 1] += `\n${lines[i].trim()}`
            i += 1
            continue
          }
          break
        }
        items.push(ordered ? match[2] : match[1])
        i += 1
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const headers = splitTableRow(line)
      const align = tableAlignments(lines[i + 1])
      const rows = []
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitTableRow(lines[i])
        while (cells.length < headers.length) cells.push('')
        rows.push(cells.slice(0, headers.length))
        i += 1
      }
      blocks.push({ type: 'table', headers, align, rows })
      continue
    }
    const paragraph = []
    while (i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) && !HR.test(lines[i])
      && !QUOTE.test(lines[i]) && !UL.test(lines[i]) && !OL.test(lines[i])
      && !(lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]))) {
      paragraph.push(lines[i])
      i += 1
    }
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join('\n') })
    else i += 1
  }
  return blocks
}

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(~~[^~\n]+~~)|(\*[^*\n]+\*)|(\[[^\]\n]+\]\([^)\s]+\))/g

function safeHref(url) {
  const value = String(url || '').trim()
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value
  return null
}

export function parseInline(text) {
  const source = String(text ?? '')
  const tokens = []
  let last = 0
  for (const match of source.matchAll(INLINE)) {
    const index = match.index
    if (index > last) tokens.push({ type: 'text', text: source.slice(last, index) })
    const raw = match[0]
    if (match[1]) tokens.push({ type: 'code', text: raw.slice(1, -1) })
    else if (match[2] || match[3]) tokens.push({ type: 'strong', text: raw.slice(2, -2) })
    else if (match[4]) tokens.push({ type: 'del', text: raw.slice(2, -2) })
    else if (match[5]) tokens.push({ type: 'em', text: raw.slice(1, -1) })
    else if (match[6]) {
      const link = raw.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      const href = link ? safeHref(link[2]) : null
      if (href) tokens.push({ type: 'link', text: link[1], href })
      else tokens.push({ type: 'text', text: raw })
    }
    last = index + raw.length
  }
  if (last < source.length) tokens.push({ type: 'text', text: source.slice(last) })
  return tokens
}

export function isMarkdown(text) {
  const source = String(text ?? '')
  return /```|^#{1,6}\s|\n[-*+]\s|\n\d+[.)]\s|^\s*\||\*\*[^*\n]+\*\*|`[^`\n]+`|^\s*>\s|^[-*_]{3,}\s*$/m.test(source)
}
