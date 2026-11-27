import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readZip } from '../src/lib/zip.js'

const dir = 'c:/Users/admin/temp/resume326_all'
const id = process.argv[2]
const zip = await readZip(readFileSync(join(dir, id + '.docx')))
const xml = new TextDecoder().decode(await zip.get('word/document.xml'))
writeFileSync('c:/Users/admin/temp/doc_' + id + '.xml', xml, 'utf8')
const rels = await zip.get('word/_rels/document.xml.rels')
if (rels) writeFileSync('c:/Users/admin/temp/rels_' + id + '.xml', new TextDecoder().decode(rels), 'utf8')
console.log('extracted', id, 'xmlLen', xml.length, 'entries', zip.names().filter((n) => n.startsWith('word/media')).join(','))
