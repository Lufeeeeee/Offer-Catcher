import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readZip } from '../src/lib/zip.js'
import { parseXml, els, el, deepEls, textOf } from './xmlmini.mjs'

const dir = 'c:/Users/admin/temp/resume326_all'
const files = readdirSync(dir).filter((f) => f.endsWith('.docx')).sort()
const stats = { tbl: 0, group: 0, drawing: 0, alt: 0, vshape: 0, flowText: 0 }
const rows = []
for (const f of files) {
  const zip = await readZip(readFileSync(join(dir, f)))
  const xml = new TextDecoder().decode(await zip.get('word/document.xml'))
  const root = parseXml(xml)
  const body = deepEls(root, 'w:body')[0]
  const sect = el(body, 'w:sectPr')
  const pgSz = el(sect, 'w:pgSz')
  const kids = els(body)
  const tbl = deepEls(body, 'w:tbl').length
  const group = deepEls(body, 'v:group').length
  const drawing = deepEls(body, 'w:drawing').length
  const alt = deepEls(body, 'mc:AlternateContent').length
  const vshape = deepEls(body, 'v:shape').length + deepEls(body, 'v:rect').length + deepEls(body, 'v:line').length + deepEls(body, 'v:oval').length
  const txbx = deepEls(body, 'w:txbxContent').length
  const flowP = kids.filter((k) => k.tag === 'w:p' && textOf(k).trim() && !deepEls(k, 'v:shape').length && !deepEls(k, 'w:drawing').length).length
  if (tbl) stats.tbl++
  if (group) stats.group++
  if (drawing) stats.drawing++
  if (alt) stats.alt++
  if (vshape) stats.vshape++
  if (flowP) stats.flowText++
  rows.push(`${f.replace('.docx', '')}\tpg=${pgSz?.attrs['w:w']}x${pgSz?.attrs['w:h']}\tkids=${kids.length}\ttbl=${tbl}\tgrp=${group}\tdraw=${drawing}\talt=${alt}\tvsh=${vshape}\ttxbx=${txbx}\tflowP=${flowP}`)
}
console.log(rows.join('\n'))
console.log('STATS', JSON.stringify(stats), 'TOTAL', files.length)
