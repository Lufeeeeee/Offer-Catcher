import { readFileSync, writeFileSync } from 'node:fs'
import { parseXml } from './xmlmini.mjs'

function pretty(node, depth = 0, out = []) {
  const pad = '  '.repeat(depth)
  if (node.type === 'text') {
    const t = node.value.trim()
    if (t) out.push(pad + JSON.stringify(t.length > 60 ? t.slice(0, 60) + '…' : t))
    return out
  }
  const attrs = Object.entries(node.attrs).map(([k, v]) => `${k}="${v.length > 500 ? v.slice(0, 500) + '…' : v}"`).join(' ')
  const kids = node.children || []
  if (!kids.length) { out.push(`${pad}<${node.tag} ${attrs}/>`); return out }
  out.push(`${pad}<${node.tag} ${attrs}>`)
  for (const c of kids) pretty(c, depth + 1, out)
  out.push(`${pad}</${node.tag}>`)
  return out
}

const root = parseXml(readFileSync(process.argv[2], 'utf8'))
const lines = pretty(root)
writeFileSync(process.argv[3], lines.join('\n'), 'utf8')
console.log('lines:', lines.length)
