import { readFileSync } from 'node:fs'
import { parseXml, els, el, deepEls, textOf } from './xmlmini.mjs'

const file = process.argv[2]
const root = parseXml(readFileSync(file, 'utf8'))
const body = deepEls(root, 'w:body')[0]
const sect = el(body, 'w:sectPr')
const pgSz = el(sect, 'w:pgSz')
const pgMar = el(sect, 'w:pgMar')
console.log('FILE', file)
console.log('pgSz', JSON.stringify(pgSz?.attrs), 'pgMar', JSON.stringify(pgMar?.attrs))
const kids = els(body)
console.log('body children:', kids.length, kids.map((k) => k.tag).join(','))
let idx = 0
for (const k of kids) {
  if (k.tag === 'w:p') {
    const shapes = deepEls(k, 'v:shape')
    const drawings = deepEls(k, 'w:drawing')
    const txt = textOf(k).replace(/\s+/g, ' ').trim()
    if (shapes.length || drawings.length) {
      console.log(`[${idx}] P shapes=${shapes.length} drawings=${drawings.length}`)
      for (const s of shapes) {
        const fill = el(s, 'v:fill')
        const stroke = el(s, 'v:stroke')
        const tb = el(s, 'v:textbox')
        const img = el(s, 'v:imagedata')
        const inner = tb ? textOf(tb).replace(/\s+/g, ' ').trim().slice(0, 70) : ''
        console.log(`    shape type=${s.attrs.type || ''} style=${(s.attrs.style || '').slice(0, 140)}`)
        console.log(`      fill=${fill?.attrs.fillcolor || ''} on=${fill?.attrs.on || ''} stroke=${stroke?.attrs.color || ''}/${stroke?.attrs.on || ''} img=${img ? 'Y' : 'N'} text="${inner}"`)
      }
      for (const d of drawings) {
        const anchor = deepEls(d, 'wp:anchor')[0] || deepEls(d, 'wp:inline')[0]
        const extent = deepEls(d, 'wp:extent')[0]
        const txbx = deepEls(d, 'w:txbxContent')[0]
        const posH = deepEls(d, 'wp:positionH')[0]
        const posV = deepEls(d, 'wp:positionV')[0]
        console.log(`    drawing anchor=${anchor?.tag} extent=${JSON.stringify(extent?.attrs)} posH=${posH?.attrs.relativeFrom}:${textOf(posH)} posV=${posV?.attrs.relativeFrom}:${textOf(posV)} text="${txbx ? textOf(txbx).replace(/\s+/g, ' ').trim().slice(0, 60) : ''}"`)
      }
    } else if (txt) {
      console.log(`[${idx}] P text="${txt.slice(0, 80)}"`)
    }
  } else if (k.tag === 'w:tbl') {
    const grid = deepEls(k, 'w:gridCol').map((g) => g.attrs['w:w'])
    const rows = els(k, 'w:tr')
    console.log(`[${idx}] TBL grid=[${grid}] rows=${rows.length}`)
    rows.slice(0, 6).forEach((r, ri) => {
      const cells = els(r, 'w:tc').map((c) => {
        const shd = el(el(c, 'w:tcPr'), 'w:shd')
        const t = textOf(c).replace(/\s+/g, ' ').trim().slice(0, 40)
        const shapes = deepEls(c, 'v:shape').length
        return `{shd:${shd?.attrs.fill || '-'} shapes:${shapes} "${t}"}`
      })
      console.log(`    row${ri}: ${cells.join(' | ')}`)
    })
  }
  idx++
}
