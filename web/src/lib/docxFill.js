// 运行时 docx 手术：fetch 原始 docx → 按 index.json 配方改 word/document.xml → 重打包 .docx。
// Node 与浏览器通用（zip/xmlmini 均跨环境）。保留未改动条目的原始压缩数据，仅 document.xml 用 stored 写入。
import { readZip, writeZip } from './zip.js'
import { parseXml, serializeXml, els, el, deepEl, deepEls, textOf } from '../../scripts/xmlmini.mjs'
import { associateSlots } from './slotAssociate.js'
import { buildSections } from './resumeOptimize.js'
import { planFill, scrubText, identityText, needPx, fillIntentParts } from './fillPlan.js'

const norm = (s) => String(s || '').replace(/\s+/g, '').trim()
const clone = (n) => JSON.parse(JSON.stringify(n))

function navFrom(start, path) {
  let node = start
  for (const i of path || []) {
    const kids = els(node)
    node = kids[i]
    if (!node) return null
  }
  return node
}
function parentOf(start, path) {
  if (!path || !path.length) return { parent: null, idx: -1 }
  const parent = navFrom(start, path.slice(0, -1))
  return { parent, idx: path[path.length - 1] }
}

// 段落直接文本（仅 w:r/w:t，排除 pict/drawing/文本框）
function directText(p) {
  let out = ''
  for (const r of els(p, 'w:r')) {
    for (const c of els(r)) if (c.tag === 'w:t') out += textOf(c)
  }
  return out.replace(/\s+/g, ' ').trim()
}
function firstRunProps(p) {
  for (const r of els(p, 'w:r')) {
    const rPr = el(r, 'w:rPr')
    if (rPr) return clone(rPr)
  }
  return null
}
function makePara(pPr, rPr, text, bold, szHalf) {
  const runProps = rPr ? clone(rPr) : { type: 'el', tag: 'w:rPr', attrs: {}, children: [] }
  if (bold) {
    if (!el(runProps, 'w:b')) runProps.children.unshift({ type: 'el', tag: 'w:b', attrs: {}, children: [] })
  } else {
    runProps.children = runProps.children.filter((c) => c.tag !== 'w:b')
  }
  if (szHalf) {
    for (const t of ['w:sz', 'w:szCs']) {
      const n = el(runProps, t)
      if (n) n.attrs['w:val'] = String(szHalf)
      else runProps.children.push({ type: 'el', tag: t, attrs: { 'w:val': String(szHalf) }, children: [] })
    }
  }
  const run = { type: 'el', tag: 'w:r', attrs: {}, children: [runProps, { type: 'el', tag: 'w:t', attrs: { 'xml:space': 'preserve' }, children: [{ type: 'text', value: text }] }] }
  const children = []
  if (pPr) children.push(clone(pPr))
  children.push(run)
  return { type: 'el', tag: 'w:p', attrs: {}, children }
}
// 含形状（VML/DrawingML/AlternateContent）的 run：清空/替换段落文本时必须保留，否则整页文本框被销毁
function isShapeRun(r) {
  return r.tag === 'w:r' && (el(r, 'w:pict') || el(r, 'w:drawing') || el(r, 'mc:AlternateContent'))
}
// 用单段文本替换段落内容（保留 pPr、首 run 样式与所有形状 run）
function setParaText(p, text) {
  const pPr = el(p, 'w:pPr')
  const rPr = firstRunProps(p)
  const keep = els(p).filter((c) => isShapeRun(c) || (c.tag !== 'w:r' && c.tag !== 'w:pPr'))
  p.children = []
  if (pPr) p.children.push(pPr)
  p.children.push(makePara(null, rPr, text).children.find((c) => c.tag === 'w:r'))
  p.children.push(...keep)
}
// 仅移除直接文本 run，保留 pPr/形状 run/书签等结构（纯形状锚点段因此不会被清空）
function clearPara(p) {
  p.children = els(p).filter((c) => c.tag === 'w:pPr' || isShapeRun(c) || c.tag !== 'w:r')
}

// 文本框内容替换为多段（克隆首段样式）
function fillTxbx(txbx, paras, szHalf) {
  const firstP = els(txbx, 'w:p')[0]
  const pPr = firstP ? el(firstP, 'w:pPr') : null
  const rPr = firstP ? firstRunProps(firstP) : null
  const keep = els(txbx).filter((c) => c.tag !== 'w:p')
  txbx.children = [...keep]
  if (!paras.length) {
    txbx.children.push(makePara(pPr, rPr, ''))
    return
  }
  for (const pa of paras) txbx.children.push(makePara(pPr, rPr, pa.text, pa.bold, szHalf))
}

function rasterSize(bytes) {
  if (bytes.length >= 26 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) {
    const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0
    const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0
    return { width, height, alpha: bytes[25] === 4 || bytes[25] === 6 }
  }
  if (bytes.length >= 10 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue }
      const marker = bytes[offset + 1]
      offset += 2
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      const length = (bytes[offset] << 8) | bytes[offset + 1]
      if (length < 2) break
      if (sof.has(marker)) {
        return { height: (bytes[offset + 3] << 8) | bytes[offset + 4], width: (bytes[offset + 5] << 8) | bytes[offset + 6], alpha: false }
      }
      offset += length
    }
  }
  return null
}

function photoCandidate(bytes) {
  if (bytes.length < 10000) return null
  const size = rasterSize(bytes)
  if (!size || size.width < 180 || size.height < 180) return null
  if (bytes.length / (size.width * size.height) < 0.08) return null
  const ratio = size.width / size.height
  if (ratio < 0.55 || ratio > 1.35) return null
  return { ...size, ratio }
}

async function resolvePhotoPaths(zip, declared) {
  const valid = new Set()
  for (const name of new Set(declared)) {
    try {
      if (photoCandidate(await zip.get(name))) valid.add(name)
    } catch {}
  }
  if (valid.size) return valid
  let best = null
  for (const entry of zip.entries) {
    if (!entry.name.startsWith('word/media/') || entry.name.endsWith('/')) continue
    const bytes = await zip.get(entry.name)
    const candidate = photoCandidate(bytes)
    if (!candidate) continue
    const score = (candidate.alpha ? 4 : 0) + (2 - Math.abs(candidate.ratio - 0.8)) + Math.min(2, candidate.width * candidate.height / 500000)
    if (!best || score > best.score) best = { name: entry.name, score }
  }
  return new Set(best ? [best.name] : [])
}

function setParaHalfSize(p, szHalf) {
  if (!szHalf) return
  for (const r of els(p, 'w:r')) {
    let rp = el(r, 'w:rPr')
    if (!rp) { rp = { type: 'el', tag: 'w:rPr', attrs: {}, children: [] }; r.children.unshift(rp) }
    for (const tag of ['w:sz', 'w:szCs']) {
      const node = el(rp, tag)
      if (node) node.attrs['w:val'] = String(szHalf)
      else rp.children.push({ type: 'el', tag, attrs: { 'w:val': String(szHalf) }, children: [] })
    }
  }
}

export async function fillDocx(template, info, placeholderBytes, fetchAsset = fetch) {
  const sec = buildSections(info)
  const res = await fetchAsset(`/templates/docx/${template.id}.docx`)
  if (!res.ok) throw new Error('docx fetch failed ' + res.status)
  const buf = new Uint8Array(await res.arrayBuffer())
  const zip = await readZip(buf)
  const xml = new TextDecoder().decode(await zip.get('word/document.xml'))
  const root = parseXml(xml)
  const body = deepEl(root, 'w:body')

  // ---- 版式度量：样式继承 / 段高估算 / 页高拟合 ----
  const kid = (n, t) => (n ? el(n, t) : null)
  const styles = new Map()
  try {
    const sroot = parseXml(new TextDecoder().decode(await zip.get('word/styles.xml')))
    for (const st of deepEls(sroot, 'w:style')) styles.set(st.attrs['w:styleId'], st)
  } catch { /* 无 styles 用默认 */ }
  const styleChain = (id) => { const out = []; const seen = new Set(); let cur = styles.get(id); while (cur && !seen.has(cur)) { seen.add(cur); out.push(cur); cur = styles.get(kid(cur, 'w:basedOn')?.attrs['w:val']) } return out }
  const pAttr = (p, tag) => {
    const out = {}
    const pPr = kid(p, 'w:pPr')
    const st = kid(pPr, 'w:pStyle')
    for (const s of (st ? styleChain(st.attrs['w:val']).reverse() : [])) Object.assign(out, kid(kid(s, 'w:pPr'), tag)?.attrs || {})
    Object.assign(out, kid(pPr, tag)?.attrs || {})
    return out
  }
  const paraSz = (p) => {
    for (const r of els(p, 'w:r')) { const sz = kid(kid(r, 'w:rPr'), 'w:sz'); if (sz) return Number(sz.attrs['w:val']) }
    const pPr = kid(p, 'w:pPr')
    const sz0 = kid(kid(pPr, 'w:rPr'), 'w:sz')
    if (sz0) return Number(sz0.attrs['w:val'])
    const st = kid(pPr, 'w:pStyle')
    for (const s of (st ? styleChain(st.attrs['w:val']) : [])) { const sz = kid(kid(s, 'w:rPr'), 'w:sz'); if (sz) return Number(sz.attrs['w:val']) }
    return 21
  }
  const paraHeight = (p, widthTw) => {
    const ind = pAttr(p, 'w:ind')
    const wPx = Math.max(30, (widthTw - Number(ind['w:left'] || 0) - Number(ind['w:right'] || 0)) / 15)
    const fontPx = paraSz(p) / 2 * 96 / 72
    const sp = pAttr(p, 'w:spacing')
    const line = Number(sp['w:line'] || 0)
    const linePx = sp['w:lineRule'] === 'exact' || sp['w:lineRule'] === 'atLeast' ? line / 15 : (line ? (line / 240) * fontPx * 1.15 : fontPx * 2)
    const pad = (Number(sp['w:before'] || 0) + Number(sp['w:after'] || 0)) / 15 + (Number(sp['w:beforeLines'] || 0) + Number(sp['w:afterLines'] || 0)) / 100 * linePx
    const text = directText(p)
    if (!text && (deepEl(p, 'w:pict') || deepEl(p, 'w:drawing') || deepEl(p, 'mc:AlternateContent'))) return fontPx * 1.3 + pad
    let width = 0
    for (const ch of text) width += /[一-鿿]/.test(ch) ? fontPx : fontPx * 0.55
    return Math.max(1, Math.ceil(width / Math.max(20, wPx - 8))) * linePx + pad
  }
  const sect0 = deepEl(root, 'w:sectPr')
  const pgSz = kid(sect0, 'w:pgSz') || { attrs: {} }
  const pgMar = kid(sect0, 'w:pgMar') || { attrs: {} }
  const pageH = (Number(pgSz.attrs['w:h'] || 16840) - Number(pgMar.attrs['w:top'] || 0) - Number(pgMar.attrs['w:bottom'] || 0)) / 15
  const bodyW = Number(pgSz.attrs['w:w'] || 11906) - Number(pgMar.attrs['w:left'] || 0) - Number(pgMar.attrs['w:right'] || 0)
  const tcWidth = (tc) => Number(kid(kid(tc, 'w:tcPr'), 'w:tcW')?.attrs['w:w'] || 0)
  // 文本盒可用高度：min(自身高, 同列下方邻盒顶-自身顶)，防 autofit 扩高叠到邻盒
  const allBoxes = (template.slots || []).map((s) => s.box).filter(Boolean)
  const availH = (box) => {
    if (!box) return null
    let next = Infinity
    for (const b of allBoxes) {
      if (b.x === box.x && b.y === box.y && b.w === box.w && b.h === box.h) continue
      if (b.y <= box.y + 4) continue
      if (b.x < box.x + box.w && b.x + b.w > box.x) next = Math.min(next, b.y)
    }
    const pageBottom = template.pageH ? Math.max(24, template.pageH - 40 - box.y) : box.h
    return Math.min(box.h, pageBottom, next === Infinity ? box.h : next - box.y - 2)
  }

  const fitPara = (p, paras, box, minHalf = 18) => {
    if (!p || !box || !box.w || !box.h) return null
    const fontHalf = paraSz(p)
    const fontPx = fontHalf / 2 * 96 / 72
    const sp = pAttr(p, 'w:spacing')
    const line = Number(sp['w:line'] || 0)
    const exact = sp['w:lineRule'] === 'exact' || sp['w:lineRule'] === 'atLeast'
    const linePx = exact ? line / 15 : (line ? (line / 240) * fontPx * 1.15 : fontPx * 2)
    const pad = (Number(sp['w:before'] || 0) + Number(sp['w:after'] || 0)) / 15
      + (Number(sp['w:beforeLines'] || 0) + Number(sp['w:afterLines'] || 0)) / 100 * linePx
    const need = needPx(paras, box.w, fontPx) * (linePx / (fontPx * 1.3)) + pad * paras.length
    const scale = Math.min(1, (box.h - 4) / Math.max(1, need))
    if (scale >= 0.98) return null
    let pPr = el(p, 'w:pPr')
    if (!pPr) { pPr = { type: 'el', tag: 'w:pPr', attrs: {}, children: [] }; p.children.unshift(pPr) }
    let spacing = el(pPr, 'w:spacing')
    if (!spacing) { spacing = { type: 'el', tag: 'w:spacing', attrs: {}, children: [] }; pPr.children.push(spacing) }
    if (exact && line) spacing.attrs['w:line'] = String(Math.round(line * scale))
    for (const key of ['w:before', 'w:after', 'w:beforeLines', 'w:afterLines']) {
      if (sp[key]) spacing.attrs[key] = String(Math.round(Number(sp[key]) * scale))
    }
    return Math.max(minHalf, Math.round(fontHalf * Math.max(0.5, scale)))
  }

  const slots = associateSlots(template.slots)
  // 阶段1：解析所有槽位节点引用（先解析后修改，避免插入/删除导致路径索引失效）
  const resolved = slots.map((s) => {
    const node = navFrom(body, s.path)
    const { parent, idx } = parentOf(body, s.path)
    let txbxs = []
    let para = null
    if (!node) return { s, node: null, parent, idx, txbxs, para }
    if (node.tag === 'w:p') {
      para = node
    } else if (node.tag === 'w:txbxContent') {
      // 槽位 path 直指文本框内容节点；同时填充 Choice 对应文本框（Word 优先渲染 Choice）
      txbxs = [node]
      const alt = (template.altPaths || []).find((a) => JSON.stringify(a.path) === JSON.stringify(s.path))
      if (alt && alt.choice) { const n = navFrom(root, alt.choice); if (n && n !== node) txbxs.push(n) }
    } else if (node.tag === 'w:tc') {
      txbxs = [node]
    } else if (node.tag === 'mc:AlternateContent') {
      const alt = (template.altPaths || []).find((a) => JSON.stringify(a.path) === JSON.stringify(s.path))
      if (alt) {
        if (alt.choice) { const n = navFrom(root, alt.choice); if (n) txbxs.push(n) }
        if (alt.fallback) { const n = navFrom(root, alt.fallback); if (n) txbxs.push(n) }
      }
      if (!txbxs.length) txbxs = deepEls(node, 'w:txbxContent')
    } else if (node.tag === 'w:pict' || node.tag === 'w:drawing') {
      const all = deepEls(node, 'w:txbxContent')
      if (all.length === 1) txbxs = all
      else {
        const target = norm(s.text)
        txbxs = all.filter((n) => norm(textOf(n)).startsWith(target.slice(0, 20)) || target.startsWith(norm(textOf(n)).slice(0, 20)))
        if (!txbxs.length) txbxs = all
      }
    } else if (node.tag === 'w:tbl') {
      const cells = deepEls(node, 'w:tc')
      const target = norm(s.text)
      const hit = cells.find((c) => norm(textOf(c)).startsWith(target.slice(0, 16)))
      if (hit) txbxs = [hit]
    }
    return { s, node, parent, idx, txbxs, para }
  })

  // Choice/Fallback 文本框配对（修改前解析节点引用，填充后同步内容，确保 Word 渲染的 Choice 也含用户内容）
  const altPairs = (template.altPaths || []).map((a) => ({
    ch: a.choice ? navFrom(root, a.choice) : null,
    fb: a.fallback ? navFrom(root, a.fallback) : null,
  })).filter((p) => p.ch && p.fb && p.ch !== p.fb)

  // 阶段2：共享填充计划（与预览 templateFill 一致，键为槽位对象）
  const plan = planFill(slots, sec)

  // 窄框规范化：inject 槽继承标题窄缩进（有效宽<180px）时，改用兄弟长文段多数缩进（原明细列宽）
  for (const r of resolved) {
    r.flowInd = null
    if (!r.para || !plan.inject.has(r.s)) continue
    const par = r.parent
    if (!par || (par.tag !== 'w:body' && par.tag !== 'w:tc')) continue
    const widthTw = par.tag === 'w:tc' ? tcWidth(par) : bodyW
    const ind = pAttr(r.para, 'w:ind')
    const effW = (widthTw - Number(ind['w:left'] || 0) - Number(ind['w:right'] || 0)) / 15
    if (effW >= 180) continue
    const count = new Map()
    for (const q of els(par, 'w:p')) {
      if (q === r.para || directText(q).length <= 16) continue
      const i2 = pAttr(q, 'w:ind')
      const k = (i2['w:left'] || 0) + ',' + (i2['w:right'] || 0)
      count.set(k, (count.get(k) || 0) + 1)
    }
    const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0]
    if (best) { const [l, rt] = best[0].split(','); r.flowInd = { left: l, right: rt } }
  }
  const flowInjected = []

  // 阶段3：应用
  // 同一节点可能被多个槽位共享（Choice/Fallback、表格多槽同 path）：记录已填充节点，hide 不得清空已注入内容
  const filled = new Set()
  const markFilled = (r) => { if (r.para) filled.add(r.para); for (const tx of r.txbxs) filled.add(tx) }
  const cellSz = (r, paras) => {
    if (!r.node || r.node.tag !== 'w:tc') return null
    const fp = els(r.node, 'w:p')[0]
    return fitPara(fp, paras, r.s.box, 20)
  }
  const txSz = (r, paras) => {
    if (!r.s.box || !r.txbxs.length) return null
    const fp = els(r.txbxs[0], 'w:p')[0]
    return fitPara(fp, paras, { w: r.s.box.w, h: availH(r.s.box) }, 20)
  }
  const applyText = (r, text) => {
    if (r.para) setParaText(r.para, text)
    const sz = cellSz(r, [{ text, bold: false }]) ?? txSz(r, [{ text, bold: false }])
    for (const tx of r.txbxs) fillTxbx(tx, [{ text, bold: false }], sz)
    markFilled(r)
  }
  const applyHide = (r) => {
    if (r.para && r.parent && !filled.has(r.para)) {
      // 流式段落：直接移除以重排版面；锚点段落（含形状）仅清空文本
      const hasShape = deepEl(r.para, 'w:pict') || deepEl(r.para, 'w:drawing') || deepEl(r.para, 'mc:AlternateContent')
      if (hasShape) clearPara(r.para)
      else if (els(r.parent, 'w:p').length > 1) {
        const i = r.parent.children.indexOf(r.para)
        if (i >= 0) r.parent.children.splice(i, 1)
      } else {
        // w:tc/w:txbxContent 必须保留至少一个 w:p，空容器会被 Word 判为文件损坏
        clearPara(r.para)
      }
    }
    for (const tx of r.txbxs) if (!filled.has(tx)) fillTxbx(tx, [])
  }
  const applyInject = (r, paras) => {
    if (r.para && r.parent) {
      if (r.flowInd) {
        let pPr0 = el(r.para, 'w:pPr')
        if (!pPr0) { pPr0 = { type: 'el', tag: 'w:pPr', attrs: {}, children: [] }; r.para.children.unshift(pPr0) }
        pPr0.children = pPr0.children.filter((c) => c.tag !== 'w:ind' && c.tag !== 'w:jc')
        pPr0.children.push({ type: 'el', tag: 'w:ind', attrs: { 'w:left': r.flowInd.left, 'w:right': r.flowInd.right }, children: [] })
      }
      const pPr = el(r.para, 'w:pPr')
      const rPr = firstRunProps(r.para)
      const fittedSz = r.s.box ? fitPara(r.para, paras, { w: r.s.box.w, h: availH(r.s.box) }, 20) : null
      setParaText(r.para, paras[0].text)
      setParaHalfSize(r.para, fittedSz)
      if (paras[0].bold) {
        const run = els(r.para, 'w:r')[0]
        const rp = run && el(run, 'w:rPr')
        if (rp && !el(rp, 'w:b')) rp.children.unshift({ type: 'el', tag: 'w:b', attrs: {}, children: [] })
      }
      const at = r.parent.children.indexOf(r.para)
      const extra = paras.slice(1).map((pa) => makePara(pPr, rPr, pa.text, pa.bold, fittedSz))
      r.parent.children.splice(at + 1, 0, ...extra)
      if (r.parent.tag === 'w:body' || r.parent.tag === 'w:tc') {
        flowInjected.push({ p: r.para, container: r.parent })
        for (const x of extra) flowInjected.push({ p: x, container: r.parent })
      }
    }
    const sz = cellSz(r, paras) ?? txSz(r, paras)
    for (const tx of r.txbxs) fillTxbx(tx, paras, sz)
    markFilled(r)
  }

  for (const r of resolved) {
    const { s } = r
    if (!r.node) continue
    if (s.kind === 'name') {
      applyText(r, sec.name)
    } else if (s.kind === 'name-inline') {
      const repl = (t) => t.replace(/(姓\s*名[:：]\s*)([一-鿿]{2,4}?)(?=[\s·•▶|：:，,。;；]|$|籍|贯|年|龄|身|高|政|治|民|族|学|历|专|业|生|日|性|别|出|毕|求|健|婚|爱|好|电|手|邮|地)/g, '$1' + sec.name)
      if (r.para) setParaText(r.para, repl(directText(r.para)))
      for (const tx of r.txbxs) fillTxbx(tx, [{ text: repl(textOf(tx)), bold: false }])
    } else if (s.kind === 'title') {
      if (s.fill === 'intent') applyText(r, sec.intent || '未提及')
    } else if (s.kind === 'intent') {
      const fillIntentNode = (paragraphs) => {
        const current = paragraphs.map(directText)
        const next = fillIntentParts(current, sec)
        paragraphs.forEach((p, i) => { if (next[i] !== current[i]) setParaText(p, next[i]) })
        return next.some((text, i) => text !== current[i])
      }
      if (r.para && fillIntentNode([r.para])) filled.add(r.para)
      for (const tx of r.txbxs) if (fillIntentNode(els(tx, 'w:p'))) filled.add(tx)
    } else if (s.kind === 'contact') {
      if (plan.hide.has(s)) { applyHide(r); continue }
      const dk = s['data-kind'] || ''
      const t = r.para ? directText(r.para) : (r.txbxs[0] ? textOf(r.txbxs[0]) : '')
      let val = null
      if (/phone|信息|info/.test(dk) || /(电话|手机|Tel|Phone)/i.test(t)) val = sec.contact.phone ? t.replace(/1[3-9]\d[\dXx*]{6,}\d*|1[3-9]\d{9}/g, sec.contact.phone) : ''
      else if (/email/.test(dk) || /@|邮箱|Email/i.test(t)) val = sec.contact.email ? t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, sec.contact.email) : ''
      if (val !== null) applyText(r, val)
    } else if (s.kind === 'head') {
      if (plan.relabel.has(s)) applyText(r, plan.relabel.get(s))
      else if (plan.hide.has(s)) applyHide(r)
    } else if (s.kind === 'body') {
      if (plan.nameKeep.has(s)) {
        const raw = r.para ? directText(r.para) : (r.txbxs[0] ? textOf(r.txbxs[0]) : s.text)
        applyText(r, identityText(raw, sec))
      } else if (plan.inject.has(s)) applyInject(r, plan.inject.get(s))
      else if (plan.list.has(s)) applyText(r, plan.list.get(s))
      else if (plan.hide.has(s)) applyHide(r)
    }
  }

  // 同步 Choice/Fallback：保留已填充一侧，镜像到另一侧，避免空侧覆盖用户内容
  for (const p of altPairs) {
    if (filled.has(p.ch) && !filled.has(p.fb)) p.fb.children = clone(p.ch.children)
    else p.ch.children = clone(p.fb.children)
  }

  // 仅实际填充的文本框允许自动撑高，未触碰的原始形状保持 Word 原尺寸。
  const isFilledTextBox = (container) => {
    const tx = deepEl(container, 'w:txbxContent')
    if (!tx) return false
    if (filled.has(tx)) return true
    return altPairs.some((p) => (p.ch === tx && filled.has(p.fb)) || (p.fb === tx && filled.has(p.ch)))
  }
  for (const box of deepEls(root, 'wps:txbx')) {
    if (!isFilledTextBox(box)) continue
    const bp = deepEl(box, 'wps:bodyPr')
    if (!bp) continue
    bp.children = bp.children.filter((c) => !['a:noAutofit', 'a:normAutofit', 'a:spAutoFit'].includes(c.tag))
    bp.children.push({ type: 'el', tag: 'a:spAutoFit', attrs: {}, children: [] })
  }
  for (const tb of deepEls(root, 'v:textbox')) {
    if (isFilledTextBox(tb)) tb.attrs.style = (tb.attrs.style || '') + ';mso-fit-shape-to-text:t'
  }

  // 清理样张时，不把用户正文里类似号码/邮件的原话当作样张残留。
  const sourceTexts = info.sourceFaithful === true ? new Set([...plan.inject.values()].flatMap((paras) => paras.map(({ text }) => text)).concat([...plan.list.values()])) : null
  for (const t of deepEls(root, 'w:t')) {
    if (t.children[0]?.type === 'text' && !sourceTexts?.has(t.children[0].value)) {
      const v = scrubText(t.children[0].value, sec)
      t.children[0].value = v
    }
  }
  const RESIDUE = /王冰冰|1[3-9]\d{9}|1[3-9]\d[\dXx*]{6,}\d*|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/
  const directTextNodes = (p) => {
    const ts = []
    for (const r of els(p, 'w:r')) for (const c of els(r)) if (c.tag === 'w:t') ts.push(c)
    for (const h of els(p, 'w:hyperlink')) for (const r of els(h, 'w:r')) for (const c of els(r)) if (c.tag === 'w:t') ts.push(c)
    return ts
  }
  for (const p of deepEls(root, 'w:p')) {
    const ts = directTextNodes(p)
    if (ts.length < 2 || ts.some((t) => sourceTexts?.has(t.children[0]?.value))) continue
    const joined = ts.map((t) => (t.children[0]?.type === 'text' ? t.children[0].value : '')).join('')
    if (!RESIDUE.test(joined)) continue
    const scrubbed = scrubText(joined, sec)
    ts[0].children = [{ type: 'text', value: scrubbed }]
    for (let i = 1; i < ts.length; i++) ts[i].children = [{ type: 'text', value: '' }]
  }

  // 艺术字（v:textpath）姓名/样张 token 替换（WordArt 姓名不在 w:t 中）
  for (const tp of deepEls(root, 'v:textpath')) {
    if (tp.attrs.string) tp.attrs.string = scrubText(tp.attrs.string, sec)
  }
  if (plan.intentFallback) body.children.unshift(makePara(null, null, plan.intentFallback, false, 22))

  // 姓名兜底：纯图片姓名模板（无任何文本姓名）→ 顶部注入姓名段，确保姓名落位
  const allText = deepEls(root, 'w:t').map((n) => textOf(n)).join('') + deepEls(root, 'v:textpath').map((n) => n.attrs.string || '').join('')
  if (sec.name && !allText.includes(sec.name)) {
    const nameP = makePara(null, null, sec.name, true)
    const rp = el(els(nameP, 'w:r')[0], 'w:rPr')
    if (rp) rp.children.push({ type: 'el', tag: 'w:sz', attrs: { 'w:val': '44' }, children: [] })
    nameP.children.unshift({ type: 'el', tag: 'w:pPr', attrs: {}, children: [{ type: 'el', tag: 'w:jc', attrs: { 'w:val': 'center' }, children: [] }] })
    body.children.unshift(nameP)
  }

  // 页高拟合：表列/正文流总高超过页高时，按比例缩小注入段字号与行距保单页
  const containers = [{ node: body, width: bodyW, budget: pageH }]
  for (const tc of deepEls(body, 'w:tc')) { const w = tcWidth(tc); if (w) containers.push({ node: tc, width: w, budget: pageH - 150 }) }
  for (const c of containers) {
    const ps = els(c.node, 'w:p')
    const mine = flowInjected.filter((f) => f.container === c.node)
    if (!ps.length || !mine.length) continue
    const total = ps.reduce((a, p) => a + paraHeight(p, c.width), 0)
    if (total <= c.budget) continue
    const injH = mine.reduce((a, f) => a + paraHeight(f.p, c.width), 0)
    const scale = Math.max(0.5, Math.min(1, (c.budget - (total - injH)) / Math.max(1, injH)))
    if (scale >= 0.98) continue
    for (const f of mine) {
      const p = f.p
      const newSz = Math.max(20, Math.round(paraSz(p) * scale))
      for (const r of els(p, 'w:r')) {
        let rp = el(r, 'w:rPr')
        if (!rp) { rp = { type: 'el', tag: 'w:rPr', attrs: {}, children: [] }; r.children.unshift(rp) }
        for (const t of ['w:sz', 'w:szCs']) {
          const n = el(rp, t)
          if (n) n.attrs['w:val'] = String(newSz)
          else rp.children.push({ type: 'el', tag: t, attrs: { 'w:val': String(newSz) }, children: [] })
        }
      }
      const sp = kid(kid(p, 'w:pPr'), 'w:spacing')
      if (sp) {
        if (sp.attrs['w:line'] && (sp.attrs['w:lineRule'] === 'exact' || sp.attrs['w:lineRule'] === 'atLeast')) sp.attrs['w:line'] = String(Math.round(Number(sp.attrs['w:line']) * scale))
        for (const k of ['w:before', 'w:after', 'w:beforeLines', 'w:afterLines']) if (sp.attrs[k]) sp.attrs[k] = String(Math.round(Number(sp.attrs[k]) * scale))
      }
    }
  }

  // 空段（表后/段间/单元格内 spacer）压到 1pt，避免撑出空白页
  for (const p of deepEls(body, 'w:p')) {
    if (directText(p) || deepEl(p, 'w:pict') || deepEl(p, 'w:drawing') || deepEl(p, 'mc:AlternateContent')) continue
    let pPr = el(p, 'w:pPr')
    if (!pPr) { pPr = { type: 'el', tag: 'w:pPr', attrs: {}, children: [] }; p.children.unshift(pPr) }
    let sp = el(pPr, 'w:spacing')
    if (!sp) { sp = { type: 'el', tag: 'w:spacing', attrs: {}, children: [] }; pPr.children.push(sp) }
    sp.attrs['w:line'] = '20'; sp.attrs['w:lineRule'] = 'exact'
    sp.attrs['w:before'] = '0'; sp.attrs['w:after'] = '0'
    let rPr = el(pPr, 'w:rPr')
    if (!rPr) { rPr = { type: 'el', tag: 'w:rPr', attrs: {}, children: [] }; pPr.children.push(rPr) }
    for (const t of ['w:sz', 'w:szCs']) { const n = el(rPr, t); if (n) n.attrs['w:val'] = '2'; else rPr.children.push({ type: 'el', tag: t, attrs: { 'w:val': '2' }, children: [] }) }
  }

  // 全空 spacer 行（单元格均无文本/形状）行高压到 1pt，回收版面防超页
  for (const tr of deepEls(body, 'w:tr')) {
    const cells = els(tr, 'w:tc')
    if (!cells.length) continue
    const allEmpty = cells.every((tc) => els(tc, 'w:p').every((p) => !directText(p) && !deepEl(p, 'w:pict') && !deepEl(p, 'w:drawing') && !deepEl(p, 'mc:AlternateContent')))
    if (!allEmpty) continue
    let trPr = el(tr, 'w:trPr')
    if (!trPr) { trPr = { type: 'el', tag: 'w:trPr', attrs: {}, children: [] }; tr.children.unshift(trPr) }
    const th = el(trPr, 'w:trHeight')
    if (th) { th.attrs['w:val'] = '20'; th.attrs['w:hRule'] = 'exact' }
  }

  // Keep the slot geometry but never export a sample person's portrait.
  const newEntries = []
  const png = placeholderBytes || Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='),
    (char) => char.charCodeAt(0),
  )
  const photoSet = await resolvePhotoPaths(zip, template.photos || [])
  let ctXml = null
  if (photoSet.size) {
    ctXml = new TextDecoder().decode(await zip.get('[Content_Types].xml'))
    if (!/Extension="png"/i.test(ctXml)) {
      ctXml = ctXml.replace(/<Types([^>]*)>/, '<Types$1><Default Extension="png" ContentType="image/png"/>')
    }
    // 照片可能挂在 .jpeg/.jpg 路径，必须逐路径声明真实 PNG 内容类型。
    for (const media of photoSet) {
      const partName = '/' + media
      const escaped = partName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      ctXml = ctXml.replace(new RegExp(`<Override\\b[^>]*PartName="${escaped}"[^>]*(?:/>|>.*?</Override>)`, 'g'), '')
      ctXml = ctXml.replace('</Types>', `<Override PartName="${partName}" ContentType="image/png"/></Types>`)
    }
  }
  for (const e of zip.entries) {
    if (e.name === 'word/document.xml') {
      const out = new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + serializeXml(root))
      newEntries.push({ name: e.name, data: out, method: 0 })
    } else if (e.name === '[Content_Types].xml' && ctXml) {
      newEntries.push({ name: e.name, data: new TextEncoder().encode(ctXml), method: 0 })
    } else if (photoSet.has(e.name)) {
      newEntries.push({ name: e.name, data: png, method: 0 })
    } else {
      // 未改动条目原样保留压缩数据（method/crc/size 不变）
      const raw = zip.getRaw(e.name)
      newEntries.push({ name: e.name, data: raw.data, method: raw.method, crc32: raw.crc32, compressedSize: raw.compressedSize, uncompressedSize: raw.uncompressedSize })
    }
  }
  return writeZip(newEntries)
}
