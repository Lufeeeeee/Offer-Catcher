// 157 模板转换器：docx → 预渲染 HTML（data-slot 标注）+ 槽位配方 index.json + 原始 docx 副本 + 占位 PNG。
// 渲染模型见 c:\Users\admin\temp\converter-notes.txt。预览取 mc:Fallback(VML)；下载手术配方同时记录 Choice/Fallback。
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { readZip } from '../src/lib/zip.js'
import { parseXml, els, el, deepEl, deepEls, textOf } from './xmlmini.mjs'

const SRC = 'c:/Users/admin/temp/resume326_all'
const OUT_HTML = 'public/templates'
const OUT_DOCX = 'public/templates/docx'
const OUT_INDEX = 'src/templates'
const EMU = 9525
const TWIP = 15
const PT = 4 / 3

mkdirSync(OUT_HTML, { recursive: true })
mkdirSync(OUT_DOCX, { recursive: true })
mkdirSync(OUT_INDEX, { recursive: true })

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------- 样式解析 ----------
function parseStyle(style) {
  const m = {}
  for (const part of String(style || '').split(';')) {
    const i = part.indexOf(':')
    if (i > 0) m[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim()
  }
  return m
}
const num = (v) => parseFloat(v) || 0

// VML 定位三方言 → px + 锚定参考
function vmlBox(style, wrap, raw) {
  const s = parseStyle(style)
  const hasMarginPt = /pt$/.test(s['margin-left'] || '') || /pt$/.test(s['margin-top'] || '')
  let x = 0, y = 0, w = 0, h = 0, dialect
  if (raw) {
    // 组内子形状：left/top/width/height 是 coordsize 坐标单位的纯数值，不做 EMU/twip/pt 换算
    dialect = 'G'
    x = num(s.left); y = num(s.top); w = num(s.width); h = num(s.height)
  } else if (hasMarginPt) {
    dialect = 'B'
    x = num(s['margin-left']) * PT
    y = num(s['margin-top']) * PT
    w = num(s.width) * PT
    h = num(s.height) * PT
  } else {
    const L = num(s.left), T = num(s.top), W = num(s.width), H = num(s.height)
    const big = Math.max(Math.abs(L), Math.abs(T), Math.abs(W), Math.abs(H)) > 30000
    dialect = big ? 'C' : 'A'
    const div = big ? EMU : TWIP
    x = L / div; y = T / div; w = W / div; h = H / div
  }
  // 锚定参考
  let rx = s['mso-position-horizontal-relative'] || wrap?.attrs?.anchorx || (dialect === 'B' ? 'margin' : 'margin')
  let ry = s['mso-position-vertical-relative'] || wrap?.attrs?.anchory || (dialect === 'B' ? 'paragraph' : 'paragraph')
  if (rx === 'column') rx = 'margin'
  if (ry === 'column') ry = 'margin'
  const z = parseInt(s['z-index'] || '0', 10)
  const rotation = num(s.rotation)
  const flip = /scaleX\(-1\)/.test(s.transform || '') || s.flip === 'x'
  return { x, y, w, h, rx, ry, z, rotation, flip, dialect, style: s }
}

// 绝对页坐标：page→自身坐标；margin→加页边距；paragraph→相对段落（由调用方处理）
function absX(box, marginLeft) { return box.rx === 'page' ? box.x : marginLeft + box.x }
function absYPage(box, marginTop) { return box.ry === 'page' ? box.y : marginTop + box.y }

// ---------- run / 段落 ----------
function runStyle(rPr, base) {
  const st = { ...base }
  if (!rPr) return st
  const sz = el(rPr, 'w:sz')
  if (sz) st.fontSize = (num(sz.attrs['w:val']) * 2) / 3
  const color = el(rPr, 'w:color')
  if (color && color.attrs['w:val'] && color.attrs['w:val'] !== 'auto') st.color = '#' + color.attrs['w:val']
  if (el(rPr, 'w:b')) st.fontWeight = 'bold'
  if (el(rPr, 'w:i')) st.fontStyle = 'italic'
  if (el(rPr, 'w:u')) st.textDecoration = 'underline'
  if (el(rPr, 'w:strike')) st.textDecoration = 'line-through'
  const fonts = el(rPr, 'w:rFonts')
  if (fonts) {
    const f = fonts.attrs['w:eastAsia'] || fonts.attrs['w:ascii']
    if (f) st.fontFamily = `'${f}','Microsoft YaHei','PingFang SC',sans-serif`
  }
  const spacing = el(rPr, 'w:spacing')
  if (spacing) st.letterSpacing = num(spacing.attrs['w:val']) / TWIP + 'px'
  return st
}
function styleStr(st) {
  const map = { fontSize: 'font-size', color: 'color', fontWeight: 'font-weight', fontStyle: 'font-style', textDecoration: 'text-decoration', fontFamily: 'font-family', letterSpacing: 'letter-spacing' }
  return Object.entries(st).filter(([k]) => map[k]).map(([k, v]) => `${map[k]}:${k === 'fontSize' ? v + 'px' : v}`).join(';')
}
function renderRuns(p, base) {
  let html = ''
  for (const child of els(p)) {
    if (child.tag === 'w:r') {
      const rPr = el(child, 'w:rPr')
      const st = runStyle(rPr, base)
      let inner = ''
      for (const rc of els(child)) {
        if (rc.tag === 'w:t') inner += esc(textOf(rc))
        else if (rc.tag === 'w:tab') inner += '&emsp;'
        else if (rc.tag === 'w:br' || rc.tag === 'w:cr') inner += '<br/>'
        else if (rc.tag === 'w:noBreakHyphen') inner += '-'
      }
      if (inner) html += `<span style="${styleStr(st)}">${inner}</span>`
    } else if (child.tag === 'w:hyperlink') {
      for (const r of els(child, 'w:r')) {
        let inner = ''
        for (const rc of els(r)) if (rc.tag === 'w:t') inner += esc(textOf(rc))
        if (inner) html += `<span style="${styleStr(runStyle(el(r, 'w:rPr'), base))}">${inner}</span>`
      }
    }
  }
  return html
}
function paraMetrics(p, base) {
  const pPr = el(p, 'w:pPr')
  const st = { ...base }
  let before = 0, after = 0, lineH = null, align = 'left', indL = 0, indR = 0, firstLine = 0
  let maxSz = base.fontSize || 12
  if (pPr) {
    const jc = el(pPr, 'w:jc')
    if (jc) align = { left: 'left', center: 'center', right: 'right', both: 'justify', distribute: 'justify' }[jc.attrs['w:val']] || 'left'
    const spacing = el(pPr, 'w:spacing')
    if (spacing) {
      before = num(spacing.attrs['w:before']) / TWIP
      after = num(spacing.attrs['w:after']) / TWIP
      const line = num(spacing.attrs['w:line'])
      const rule = spacing.attrs['w:lineRule']
      if (line) lineH = rule === 'exact' || rule === 'atLeast' ? line / TWIP : (line / 240) * (base.fontSize || 12) * 1.15
    }
    const ind = el(pPr, 'w:ind')
    if (ind) {
      indL = num(ind.attrs['w:left']) / TWIP
      indR = num(ind.attrs['w:right']) / TWIP
      firstLine = num(ind.attrs['w:firstLine']) / TWIP
    }
    const rPr = el(pPr, 'w:rPr')
    if (rPr) {
      const sz = el(rPr, 'w:sz')
      if (sz) maxSz = (num(sz.attrs['w:val']) * 2) / 3
    }
    if (el(pPr, 'w:numPr')) st.bullet = true
  }
  for (const r of els(p, 'w:r')) {
    const sz = el(el(r, 'w:rPr'), 'w:sz')
    if (sz) maxSz = Math.max(maxSz, (num(sz.attrs['w:val']) * 2) / 3)
  }
  if (!lineH) lineH = maxSz * 1.4
  return { before, after, lineH, align, indL, indR, firstLine, maxSz, bullet: st.bullet }
}

// ---------- 图片 ----------
function mediaDataUrl(zip, mediaName, cache) {
  if (cache.has(mediaName)) return cache.get(mediaName)
  const ext = mediaName.split('.').pop().toLowerCase()
  const mime = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', emf: 'image/emf', wmf: 'image/wmf' }[ext] || 'image/png'
  let url = ''
  const data = zip.getSync(mediaName)
  if (data && (ext === 'png' || ext === 'jpeg' || ext === 'jpg' || ext === 'gif')) {
    url = `data:${mime};base64,${Buffer.from(data).toString('base64')}`
  }
  cache.set(mediaName, url)
  return url
}
function isPhoto(w, h) {
  const ratio = w / h
  return ratio >= 0.55 && ratio <= 0.95 && h >= 100
}
const PHOTO_SVG = `<svg xmlns='http://www.w3.org/2000/svg' width='100' height='130' viewBox='0 0 100 130'><rect width='100' height='130' fill='#e8eaed'/><circle cx='50' cy='46' r='20' fill='#c2c7cf'/><path d='M18 118c0-22 14-34 32-34s32 12 32 34z' fill='#c2c7cf'/></svg>`
const PHOTO_URL = `data:image/svg+xml;utf8,${encodeURIComponent(PHOTO_SVG)}`

// ---------- 形状渲染 ----------
// ctx: { zip, rels, cache, marginLeft, marginTop, pageW, pageH, slots, path, paraTop }
function shapeFillStroke(node) {
  let bg = '', border = ''
  const fill = el(node, 'v:fill')
  // 填充色可能在形状属性 fillcolor，或 v:fill 的 fillcolor/color（渐变取主色）
  let fillColor = node.attrs.fillcolor || fill?.attrs.fillcolor || fill?.attrs.color
  const filled = node.attrs.filled !== 'f' && fill?.attrs.on !== 'f'
  if (filled && fillColor && fillColor !== 'none') {
    if (/^[0-9a-fA-F]{6}$/.test(fillColor)) fillColor = '#' + fillColor
    bg = fillColor
    const op = fill?.attrs.opacity
    if (op) { const f = parseInt(op, 16) / 65536; if (f < 0.99) bg = hexToRgba(bg, f) }
  }
  const stroke = el(node, 'v:stroke')
  const strokeColor = node.attrs.strokecolor || stroke?.attrs.color
  const strokeOn = node.attrs.stroked !== 'f' && stroke?.attrs.on !== 'f'
  if (strokeOn && strokeColor && strokeColor !== 'none') {
    const weight = num(node.attrs.strokeweight || stroke?.attrs.weight || '1') * PT
    border = `${Math.max(weight, 0.5)}px solid ${strokeColor}`
  }
  return { bg, border }
}
function hexToRgba(hex, a) {
  const h = hex.replace('#', '')
  if (h.length !== 6) return hex
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${a.toFixed(3)})`
}
function insetPadding(tb) {
  const inset = tb?.attrs?.inset
  if (inset) {
    const parts = inset.split(',').map((v) => {
      const n = num(v)
      if (/mm$/.test(v)) return n * 96 / 25.4
      if (/pt$/.test(v)) return n * PT
      if (/in$/.test(v)) return n * 96
      return n / TWIP
    })
    // inset 顺序 left,top,right,bottom
    return `${parts[1] || 0}px ${parts[2] || 0}px ${parts[3] || 0}px ${parts[0] || 0}px`
  }
  return '4.8px 9.6px'
}

// 渲染文本框内容（流式段落 + 表格），返回 html
function renderTxbxContent(txbx, ctx, containerPath) {
  const saved = ctx.paraTop
  ctx.paraTop = 0
  const html = renderFlow(els(txbx), ctx, containerPath)
  ctx.paraTop = saved
  return html
}

function renderVShape(node, ctx, ox, oy, scaleX, scaleY, path, raw) {
  const type = node.attrs.type || ''
  const wrap = el(node, 'w10:wrap')
  const box = vmlBox(node.attrs.style, wrap, raw)
  const x = ox + box.x * scaleX
  const y = oy + box.y * scaleY
  const w = box.w * scaleX
  const h = box.h * scaleY
  const { bg, border } = shapeFillStroke(node)
  const z = box.z
  const t = type.match(/t(\d+)/)?.[1]
  const tb = el(node, 'v:textbox')
  const img = el(node, 'v:imagedata')
  const hasImg = img && img.attrs['r:id']
  let css = `position:absolute;left:${x.toFixed(2)}px;top:${y.toFixed(2)}px;width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;`
  if (z) css += `z-index:${Math.round(z / 1000)};`
  if (box.rotation) css += `transform:rotate(${box.rotation}deg);`
  if (box.flip) css += `transform:scaleX(-1);`
  if (bg) css += `background:${bg};`
  if (border) css += `border:${border};box-sizing:border-box;`
  if (t === '3' || node.tag === 'v:oval') css += 'border-radius:50%;'
  if (t === '32' || node.tag === 'v:line') css += `height:0;border-top:${border || '1px solid #999'};`
  if (t === '120' || t === '121') css += 'border-radius:50%;'

  // 图片
  if (hasImg) {
    const target = ctx.rels[img.attrs['r:id']]
    const mediaName = target ? 'word/' + target.replace(/^\//, '') : null
    if (isPhoto(w, h)) {
      ctx.photos.push({ media: mediaName, w, h })
      return `<div data-slot="photo" style="${css}background:#e8eaed url('${PHOTO_URL}') center/cover no-repeat;"></div>`
    }
    const url = mediaName ? mediaDataUrl(ctx.zip, mediaName, ctx.cache) : ''
    if (url) return `<div style="${css}background:url('${url}') center/contain no-repeat;"></div>`
    return `<div style="${css}"></div>`
  }
  // 艺术字（WordArt v:textpath）：渲染其字符串为文本，预览可见；姓名等样张 token 由全局 scrub 替换
  const textpath = el(node, 'v:textpath')
  if (textpath && textpath.attrs.string) {
    const fs = num(box.style['font-size']) || Math.max(h * 0.55, 12)
    const col = box.style.fillcolor && /^#?[0-9a-fA-F]{6}$/.test(box.style.fillcolor) ? (box.style.fillcolor[0] === '#' ? box.style.fillcolor : '#' + box.style.fillcolor) : '#333'
    return `<div style="${css}display:flex;align-items:center;justify-content:center;font-size:${fs.toFixed(1)}px;color:${col};font-weight:bold;overflow:hidden;">${esc(textpath.attrs.string)}</div>`
  }
  // 文本框
  if (tb) {
    const txbx = el(tb, 'w:txbxContent')
    css += `padding:${insetPadding(tb)};overflow:hidden;`
    const flow = txbx && isFlowTxbx(txbx, h)
    let attrs = ''
    if (txbx && !flow) {
      const slot = detectContainerSlot(txbx, ctx, { x, y, w, h })
      attrs = slotAttrs(slot, { x, y, w, h })
      if (slot) ctx.slots.push({ kind: slot.kind, path: findPath(ctx.body, txbx) || path, box: { x, y, w, h }, text: textOf(txbx).replace(/\s+/g, ' ').trim().slice(0, 80), order: ctx.slots.length })
    } else if (flow) {
      attrs = ' data-slot-group="flow"'
    }
    const savedIn = ctx.inContainer
    ctx.inContainer = !flow
    const inner = txbx ? renderTxbxContent(txbx, ctx, findPath(ctx.body, txbx)) : ''
    ctx.inContainer = savedIn
    return `<div${attrs} style="${css}">${inner}</div>`
  }
  // 纯装饰形状
  if (t === '202' || node.tag === 'v:rect' || node.tag === 'v:roundrect') {
    if (node.tag === 'v:roundrect') css += 'border-radius:8px;'
  }
  return `<div style="${css}"></div>`
}

function renderGroup(node, ctx, ox, oy, path, raw, psx, psy) {
  psx = psx || 1; psy = psy || 1
  const wrap = el(node, 'w10:wrap')
  const box = vmlBox(node.attrs.style, wrap, raw)
  // raw（嵌套组）时 box 为父坐标单位，需乘父缩放换算为 px；顶层 box 已是 px（psx=1）
  const gx = ox + box.x * psx
  const gy = oy + box.y * psy
  const gw = box.w * psx
  const gh = box.h * psy
  const co = (node.attrs.coordorigin || '0,0').split(',').map(num)
  const cs = (node.attrs.coordsize || '1,1').split(',').map(num)
  const sx = cs[0] ? gw / cs[0] : 1
  const sy = cs[1] ? gh / cs[1] : 1
  let html = ''
  for (const child of els(node)) {
    if (child.tag === 'v:group') html += renderGroup(child, ctx, gx - co[0] * sx, gy - co[1] * sy, path, true, sx, sy)
    else if (['v:shape', 'v:rect', 'v:oval', 'v:line', 'v:roundrect'].includes(child.tag)) {
      html += renderVShape(child, ctx, gx - co[0] * sx, gy - co[1] * sy, sx, sy, path, true)
    }
  }
  return html
}

// DrawingML（独立 w:drawing，无 fallback）
function renderDrawing(node, ctx, path) {
  const anchor = el(node, 'wp:anchor') || deepEl(node, 'wp:anchor')
  const inline = el(node, 'wp:inline') || deepEl(node, 'wp:inline')
  const extent = deepEl(node, 'wp:extent')
  const w = num(extent?.attrs?.cx) / EMU
  const h = num(extent?.attrs?.cy) / EMU
  const blip = deepEl(node, 'a:blip')
  const txbx = deepEl(node, 'w:txbxContent')
  const wsp = deepEl(node, 'wps:wsp')
  if (anchor) {
    const posH = el(anchor, 'wp:positionH')
    const posV = el(anchor, 'wp:positionV')
    const rx = posH?.attrs?.relativeFrom || 'margin'
    const ry = posV?.attrs?.relativeFrom || 'paragraph'
    const offH = deepEl(posH, 'wp:posOffset')
    const offV = deepEl(posV, 'wp:posOffset')
    let x = offH ? num(textOf(offH)) / EMU : 0
    let y = offV ? num(textOf(offV)) / EMU : 0
    const alignH = el(posH, 'wp:align')
    if (alignH) { const a = textOf(alignH); x = a === 'center' ? (ctx.pageW - w) / 2 : a === 'right' ? ctx.pageW - w : 0 }
    const ax = rx === 'page' ? x : ctx.marginLeft + x
    const ay = ry === 'page' ? y : ry === 'margin' ? ctx.marginTop + y : ctx.paraTop + y
    const behind = anchor.attrs.behindDoc === '1'
    return renderDrawingBody(node, ctx, ax, ay, w, h, behind, path, txbx, blip, wsp)
  }
  if (inline) {
    return renderDrawingBody(node, ctx, null, null, w, h, false, path, txbx, blip, wsp, true)
  }
  return ''
}
function renderDrawingBody(node, ctx, x, y, w, h, behind, path, txbx, blip, wsp, inline) {
  const posCss = inline ? 'display:inline-block;' : `position:absolute;left:${(x || 0).toFixed(2)}px;top:${(y || 0).toFixed(2)}px;`
  let css = `${posCss}width:${w.toFixed(2)}px;height:${h.toFixed(2)}px;`
  if (behind) css += 'z-index:-1;'
  if (blip) {
    const rid = blip.attrs['r:embed']
    const target = ctx.rels[rid]
    const mediaName = target ? 'word/' + target.replace(/^\//, '') : null
    if (isPhoto(w, h)) {
      ctx.photos.push({ media: mediaName, w, h })
      return `<div data-slot="photo" style="${css}background:#e8eaed url('${PHOTO_URL}') center/cover no-repeat;"></div>`
    }
    const url = mediaName ? mediaDataUrl(ctx.zip, mediaName, ctx.cache) : ''
    return `<div style="${css}${url ? `background:url('${url}') center/contain no-repeat;` : ''}"></div>`
  }
  if (txbx) {
    let bg = ''
    const solid = deepEl(wsp, 'a:solidFill')
    const clr = el(solid, 'a:srgbClr')
    if (clr) bg = '#' + clr.attrs.val
    if (bg) css += `background:${bg};`
    css += 'padding:4.8px 9.6px;overflow:hidden;'
    const bx = { x: x || 0, y: y || 0, w, h }
    const flow = isFlowTxbx(txbx, h)
    let attrs = ''
    if (!flow) {
      const slot = detectContainerSlot(txbx, ctx, bx)
      attrs = slotAttrs(slot, bx)
      if (slot) ctx.slots.push({ kind: slot.kind, path: findPath(ctx.body, txbx) || path, box: bx, text: textOf(txbx).replace(/\s+/g, ' ').trim().slice(0, 80), order: ctx.slots.length })
    } else {
      attrs = ' data-slot-group="flow"'
    }
    const savedIn = ctx.inContainer
    ctx.inContainer = !flow
    const inner = renderTxbxContent(txbx, ctx, findPath(ctx.body, txbx))
    ctx.inContainer = savedIn
    return `<div${attrs} style="${css}">${inner}</div>`
  }
  // 几何装饰
  const solid = deepEl(wsp, 'a:solidFill')
  const clr = el(solid, 'a:srgbClr')
  if (clr) css += `background:#${clr.attrs.val};`
  const geom = deepEl(wsp, 'a:prstGeom')
  if (geom?.attrs?.prst === 'ellipse') css += 'border-radius:50%;'
  return `<div style="${css}"></div>`
}

// ---------- 表格 ----------
function renderTable(tbl, ctx, path) {
  const grid = els(el(tbl, 'w:tblGrid'), 'w:gridCol').map((g) => num(g.attrs['w:w']) / TWIP)
  const totalW = grid.reduce((a, b) => a + b, 0)
  let html = `<table style="border-collapse:collapse;width:${totalW.toFixed(1)}px;table-layout:fixed;"><colgroup>`
  for (const w of grid) html += `<col style="width:${w.toFixed(1)}px"/>`
  html += '</colgroup>'
  const rows = els(tbl, 'w:tr')
  const mergeMap = {}
  rows.forEach((tr, ri) => {
    html += '<tr>'
    const cells = els(tr, 'w:tc')
    let ci = 0
    for (const tc of cells) {
      const tcPr = el(tc, 'w:tcPr')
      const shd = el(tcPr, 'w:shd')
      const tcW = el(tcPr, 'w:tcW')
      const gridSpan = el(tcPr, 'w:gridSpan')
      const vMerge = el(tcPr, 'w:vMerge')
      const vAlign = el(tcPr, 'w:vAlign')
      const span = gridSpan ? num(gridSpan.attrs['w:val']) : 1
      if (vMerge && vMerge.attrs['w:val'] !== 'restart') { ci += span; continue }
      let rowspan = 1
      if (vMerge?.attrs?.['w:val'] === 'restart') {
        for (let r2 = ri + 1; r2 < rows.length; r2++) {
          const c2 = els(rows[r2], 'w:tc')[ci]
          const vm2 = el(el(c2, 'w:tcPr'), 'w:vMerge')
          if (vm2 && vm2.attrs['w:val'] !== 'restart') rowspan++
          else break
        }
      }
      let css = 'position:relative;vertical-align:' + ({ top: 'top', center: 'middle', bottom: 'bottom' }[vAlign?.attrs?.['w:val']] || 'top') + ';'
      if (shd?.attrs?.fill && shd.attrs.fill !== 'auto') css += `background:#${shd.attrs.fill};`
      const borders = el(tcPr, 'w:tcBorders')
      if (borders) {
        for (const side of ['top', 'left', 'bottom', 'right']) {
          const b = el(borders, 'w:' + side)
          if (b && b.attrs['w:val'] && b.attrs['w:val'] !== 'none' && b.attrs['w:val'] !== 'nil') {
            css += `border-${side}:${Math.max(num(b.attrs['w:sz']) / 8, 0.5)}px solid ${b.attrs['w:color'] && b.attrs['w:color'] !== 'auto' ? '#' + b.attrs['w:color'] : '#999'};`
          }
        }
      }
      css += 'padding:2px 4px;'
      // 单元格按真实路径渲染流式段落（每段独立槽位），避免整格聚合导致多分区内容无法分离
      const cellPath = findPath(ctx.body, tc) || path
      const savedIn = ctx.inContainer
      ctx.inContainer = false
      const inner = renderFlow(els(tc), ctx, cellPath)
      ctx.inContainer = savedIn
      html += `<td colspan="${span}" rowspan="${rowspan}" style="${css}">${inner}</td>`
      ci += span
    }
    html += '</tr>'
  })
  html += '</table>'
  return html
}

// ---------- 流式内容（段落 + 表格 + 形状） ----------
function renderFlow(nodes, ctx, basePath) {
  let html = ''
  let idx = 0
  for (const node of nodes) {
    const path = [...basePath, idx]
    if (node.tag === 'w:p') {
      html += renderParagraph(node, ctx, path)
    } else if (node.tag === 'w:tbl') {
      html += renderTable(node, ctx, path)
    }
    idx++
  }
  return html
}

function renderParagraph(p, ctx, path) {
  const base = { fontSize: 12, color: '#333', fontFamily: "'Microsoft YaHei','PingFang SC',sans-serif" }
  const m = paraMetrics(p, base)
  const paraTop = ctx.paraTop + m.before
  // 所有形状统一以绝对页坐标提升到 ctx.pageShapes（避免重复渲染）
  const hoistVml = (sh, rcpath) => {
    const box = vmlBox(sh.attrs.style, el(sh, 'w10:wrap'))
    const ox = box.rx === 'page' ? 0 : ctx.marginLeft
    const oy = box.ry === 'page' ? 0 : box.ry === 'margin' ? ctx.marginTop : paraTop
    ctx.pageShapes += sh.tag === 'v:group' ? renderGroup(sh, ctx, ox, oy, rcpath) : renderVShape(sh, ctx, ox, oy, 1, 1, rcpath)
  }
  let ei = 0
  for (const child of els(p)) {
    const cpath = [...path, ei]
    if (child.tag === 'w:r') {
      let rj = 0
      for (const rc of els(child)) {
        const rcpath = [...cpath, rj]
        if (rc.tag === 'w:pict') {
          for (const sh of els(rc)) {
            if (['v:group', 'v:shape', 'v:rect', 'v:oval', 'v:line', 'v:roundrect'].includes(sh.tag)) hoistVml(sh, rcpath)
          }
        } else if (rc.tag === 'mc:AlternateContent') {
          const fallback = el(rc, 'mc:Fallback')
          if (fallback) {
            for (const pict of deepEls(fallback, 'w:pict')) {
              for (const sh of els(pict)) {
                if (['v:group', 'v:shape', 'v:rect', 'v:oval', 'v:line', 'v:roundrect'].includes(sh.tag)) hoistVml(sh, rcpath)
              }
            }
          }
          recordAltPaths(rc, ctx, rcpath)
        } else if (rc.tag === 'w:drawing') {
          ctx.pageShapes += renderDrawing(rc, ctx, rcpath)
        }
        rj++
      }
    }
    ei++
  }
  const text = renderRuns(p, base)
  // 流式槽位仅看段落直接文本（排除文本框/形状内文字），避免把纯形状锚点段误判为 contact/body 而在填充时整段清空
  const plain = els(p, 'w:r').map((r) => els(r, 'w:t').map((t) => textOf(t)).join('')).join('').replace(/\s+/g, ' ').trim()
  let css = `position:relative;margin:${m.before.toFixed(1)}px 0 ${m.after.toFixed(1)}px;min-height:${m.lineH.toFixed(1)}px;line-height:${m.lineH.toFixed(1)}px;text-align:${m.align};`
  if (m.indL) css += `padding-left:${m.indL.toFixed(1)}px;`
  if (m.indR) css += `padding-right:${m.indR.toFixed(1)}px;`
  if (m.firstLine) css += `text-indent:${m.firstLine.toFixed(1)}px;`
  const bullet = m.bullet ? '• ' : ''
  const slot = plain ? detectFlowSlot(p, plain, m, ctx) : null
  const attrs = slotAttrs(slot, null)
  if (slot) ctx.slots.push({ kind: slot.kind, path, text: plain.slice(0, 80), order: ctx.slots.length })
  const inner = (bullet ? `<span>${bullet}</span>` : '') + (text || '&nbsp;')
  ctx.paraTop += m.before + m.lineH + m.after
  return `<div${attrs} style="${css}">${inner}</div>`
}

// ---------- 槽位检测 ----------
const SECTION_HEADS = [
  { key: 'education', re: /^(教育背景|教育经历|教育情况|学历背景)$/ },
  { key: 'work', re: /^(工作经验|工作经历|实习经历|实习经验|职业经历)$/ },
  { key: 'projects', re: /^(项目经历|项目经验|项目介绍|代表项目)$/ },
  { key: 'skills', re: /^(专业技能|职业技能|工作技能|技能特长|技能和证书|技能证书|核心技能|个人技能)$/ },
  { key: 'selfEval', re: /^(自我评价|自我介绍|个人评价|个人总结)$/ },
  { key: 'awards', re: /^(获奖情况|荣誉奖项|所获证书|荣誉证书)$/ },
  { key: 'hobbies', re: /^(兴趣爱好|兴趣特长)$/ },
]
const norm = (s) => String(s || '').replace(/[\s·•\-—:：]/g, '')
function maxFontOf(node) {
  let mx = 0
  for (const sz of deepEls(node, 'w:sz')) mx = Math.max(mx, (num(sz.attrs['w:val']) * 2) / 3)
  return mx
}
function detectContainerSlot(txbx, ctx, box, isCell) {
  if (!txbx) return null
  const plain = textOf(txbx).replace(/\s+/g, ' ').trim()
  if (!plain) return null
  const compact = norm(plain)
  const mx = maxFontOf(txbx)
  // 姓名
  if (/^[一-鿿]{2,4}$/.test(compact) && mx >= 24 && (!box || box.y < ctx.pageH * 0.4)) {
    return { kind: 'name', extra: '' }
  }
  const nameInline = plain.match(/姓\s*名[:：]\s*([一-鿿]{2,4})/)
  if (nameInline) return { kind: 'name-inline', extra: '', match: nameInline[1] }
  // 求职意向
  if (/(求职意向|求职目标|应聘岗位|目标岗位|意向岗位)/.test(plain)) return { kind: 'intent', extra: '' }
  // 联系方式
  if (/(1[3-9]\d[\dXx*]{6,}|1[3-9]\d{9}|\d{3,4}[-\s]?\d{7,8})/.test(plain.replace(/\s/g, '')) || /(电话|手机|Tel|MOBILE|Phone|联系方式)/i.test(plain)) {
    if (/@|邮箱|E-?MAIL|Email/i.test(plain)) return { kind: 'contact', extra: ' data-kind="info"' }
    return { kind: 'contact', extra: ' data-kind="phone"' }
  }
  if (/@|邮箱|E-?MAIL|Email/i.test(plain)) return { kind: 'contact', extra: ' data-kind="email"' }
  // 信息块
  if (/(姓\s*名|性\s*别|民\s*族|出生|生日|身\s*高|政治面貌|学\s*历|籍\s*贯|年\s*龄)/.test(plain) && (plain.match(/[:：]/g) || []).length >= 2) {
    return { kind: 'contact', extra: ' data-kind="info"' }
  }
  // 分区标题
  for (const h of SECTION_HEADS) {
    if (h.re.test(compact) && compact.length <= 8) return { kind: 'head', extra: ` data-section="${h.key}"` }
  }
  return { kind: 'body', extra: '' }
}
function detectFlowSlot(p, plain, m, ctx) {
  if (ctx.inContainer) return null
  const compact = norm(plain)
  if (/^[一-鿿]{2,4}$/.test(compact) && m.maxSz >= 24) return { kind: 'name', extra: '' }
  if (/姓\s*名[:：]\s*[一-鿿]{2,4}/.test(plain)) return { kind: 'name-inline', extra: '' }
  if (/(求职意向|求职目标|应聘岗位|目标岗位)/.test(plain)) return { kind: 'intent', extra: '' }
  for (const h of SECTION_HEADS) {
    if (h.re.test(compact) && compact.length <= 8) return { kind: 'head', extra: ` data-section="${h.key}"` }
  }
  if (/(1[3-9]\d[\dXx*]{6,})/.test(plain.replace(/\s/g, '')) || /@|邮箱|E-?MAIL/i.test(plain)) return { kind: 'contact', extra: ' data-kind="info"' }
  return { kind: 'body', extra: '' }
}
// 槽位标注：仅标 kind（+contact kind / head section / box），分区关联在运行时由 slotAssociate 统一计算
function slotAttrs(slot, box) {
  if (!slot) return ''
  let a = ` data-slot="${slot.kind}"`
  if (slot.kind === 'head') {
    const sec = (slot.extra.match(/data-section="([^"]+)"/) || [])[1]
    if (sec) a += ` data-section="${sec}"`
  } else if (slot.extra) a += slot.extra
  if (box) a += ` data-box="${box.x.toFixed(0)},${box.y.toFixed(0)},${box.w.toFixed(0)},${box.h.toFixed(0)}"`
  return a
}
function isFlowTxbx(txbx, h) {
  return els(txbx, 'w:p').length > 3 || (h || 0) > 320
}
function recordAltPaths(alt, ctx, path) {
  const choice = el(alt, 'mc:Choice')
  const fallback = el(alt, 'mc:Fallback')
  const chT = choice ? deepEls(choice, 'w:txbxContent') : []
  const fbT = fallback ? deepEls(fallback, 'w:txbxContent') : []
  // 一个 AlternateContent 可含多个文本框：按文档顺序逐对记录，path 指向各自 fallback txbx（与槽位 path 一致）
  const n = Math.max(chT.length, fbT.length)
  for (let i = 0; i < n; i++) {
    const fb = fbT[i], ch = chT[i]
    if (!fb && !ch) continue
    ctx.altPaths.push({
      path: fb ? findPath(ctx.body, fb) : findPath(ctx.body, ch),
      choice: ch ? findPath(ctx.root, ch) : null,
      fallback: fb ? findPath(ctx.root, fb) : null,
    })
  }
}
function findPath(root, target) {
  const stack = [[root, []]]
  while (stack.length) {
    const [node, path] = stack.pop()
    if (node === target) return path
    const kids = els(node)
    for (let i = kids.length - 1; i >= 0; i--) stack.push([kids[i], [...path, i]])
  }
  return null
}

// ---------- 占位 PNG（灰底人形，用于 docx 照片替换） ----------
function makePlaceholderPng(w, h) {
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h))
  const raw = Buffer.alloc((W * 3 + 1) * H)
  const cx = W / 2, headR = Math.min(W, H) * 0.16, headCy = H * 0.36
  for (let y = 0; y < H; y++) {
    const row = y * (W * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < W; x++) {
      let r = 232, g = 234, b = 237
      const dx = x - cx, dy = y - headCy
      const inHead = dx * dx + dy * dy <= headR * headR
      const bodyTop = H * 0.62
      const bodyW = W * 0.34
      const inBody = y >= bodyTop && Math.abs(dx) <= bodyW * (1 - (y - bodyTop) / (H - bodyTop) * 0.3)
      if (inHead || inBody) { r = 194; g = 199; b = 207 }
      const o = row + 1 + x * 3
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b
    }
  }
  const idat = deflateSync(raw)
  const chunks = []
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const t = Buffer.from(type)
    const crcBuf = Buffer.concat([t, data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32buf(crcBuf) >>> 0)
    return Buffer.concat([len, t, data, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  chunks.push(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  chunks.push(chunk('IHDR', ihdr))
  chunks.push(chunk('IDAT', idat))
  chunks.push(chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(chunks)
}
function crc32buf(buf) {
  let c, table = []
  for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0 }
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// ---------- 主流程 ----------
const files = readdirSync(SRC).filter((f) => f.endsWith('.docx')).sort()
const index = []
let ok = 0, fail = 0
const placeholderCache = new Map()
for (const f of files) {
  const id = f.replace('.docx', '')
  try {
    const buf = readFileSync(join(SRC, f))
    const zip = await readZip(buf)
    // 同步读取包装（转换器内 media 同步取）
    const mediaCache = new Map()
    for (const name of zip.names()) {
      if (name.startsWith('word/media/') && !name.endsWith('/')) mediaCache.set(name, await zip.get(name))
    }
    zip.getSync = (n) => mediaCache.get(n) || null
    const xml = new TextDecoder().decode(await zip.get('word/document.xml'))
    const root = parseXml(xml)
    const body = deepEl(root, 'w:body')
    const sect = el(body, 'w:sectPr')
    const pgSz = el(sect, 'w:pgSz')
    const pgMar = el(sect, 'w:pgMar')
    const pageW = num(pgSz?.attrs['w:w']) / TWIP || 794
    const pageH = num(pgSz?.attrs['w:h']) / TWIP || 1123
    const marginLeft = num(pgMar?.attrs['w:left']) / TWIP || 0
    const marginTop = num(pgMar?.attrs['w:top']) / TWIP || 0
    const marginRight = num(pgMar?.attrs['w:right']) / TWIP || 0
    const relsXml = new TextDecoder().decode(await zip.get('word/_rels/document.xml.rels'))
    const relsRoot = parseXml(relsXml)
    const rels = {}
    for (const r of els(relsRoot, 'Relationship')) rels[r.attrs.Id] = r.attrs.Target
    const ctx = { zip, rels, cache: new Map(), marginLeft, marginTop, pageW, pageH, slots: [], photos: [], altPaths: [], root, body, paraTop: marginTop, pageShapes: '', currentSection: null, inContainer: false }
    const bodyKids = els(body)
    let flowHtml = ''
    let bi = 0
    for (const node of bodyKids) {
      const path = [bi]
      if (node.tag === 'w:p') flowHtml += renderParagraph(node, ctx, path)
      else if (node.tag === 'w:tbl') flowHtml += renderTable(node, ctx, path)
      bi++
    }
    const contentW = pageW - marginLeft - marginRight
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
*{box-sizing:border-box}body{margin:0;background:#fff}
.page{position:relative;width:${pageW.toFixed(1)}px;height:${pageH.toFixed(1)}px;overflow:hidden;background:#fff;font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#333}
.content{position:absolute;left:${marginLeft.toFixed(1)}px;top:${marginTop.toFixed(1)}px;width:${contentW.toFixed(1)}px}
[data-slot]{outline:none}
</style></head><body><div class="page">${ctx.pageShapes}<div class="content">${flowHtml}</div></div>
<script>
(function(){var bs=document.querySelectorAll('[data-slot="body"],[data-slot-group]');function fit(){document.querySelectorAll('.page *').forEach(function(el){if(el.scrollHeight>el.clientHeight+2&&el.clientHeight>40){var fs=parseFloat(getComputedStyle(el).fontSize)||12;if(fs>9){el.style.fontSize=(fs-0.5)+'px';}}});}
window.addEventListener('load',function(){setTimeout(fit,50)});})();
</script>
</body></html>`
    writeFileSync(join(OUT_HTML, id + '.html'), html, 'utf8')
    copyFileSync(join(SRC, f), join(OUT_DOCX, id + '.docx'))
    // 主色：取出现最多的非黑白填充色
    const color = dominantColor(root)
    index.push({ id, name: id, pageW: Math.round(pageW), pageH: Math.round(pageH), color, slots: ctx.slots, altPaths: ctx.altPaths, photos: ctx.photos.map((p) => p.media).filter(Boolean) })
    ok++
  } catch (e) {
    fail++
    console.error('FAIL', id, e.message)
  }
}

function dominantColor(root) {
  const counts = {}
  for (const fill of deepEls(root, 'v:fill')) {
    const c = fill.attrs.fillcolor
    if (c && /^#?[0-9a-fA-F]{6}$/.test(c)) {
      const hex = c.replace('#', '').toUpperCase()
      if (hex !== 'FFFFFF' && hex !== '000000') counts[hex] = (counts[hex] || 0) + 1
    }
  }
  for (const clr of deepEls(root, 'a:srgbClr')) {
    const hex = (clr.attrs.val || '').toUpperCase()
    if (/^[0-9A-F]{6}$/.test(hex) && hex !== 'FFFFFF' && hex !== '000000') counts[hex] = (counts[hex] || 0) + 1
  }
  let best = '4F81BD', bn = 0
  for (const [c, n] of Object.entries(counts)) if (n > bn) { bn = n; best = c }
  return '#' + best
}

writeFileSync(join(OUT_INDEX, 'index.json'), JSON.stringify(index, null, 1), 'utf8')
// 占位 PNG（统一尺寸，运行时按 media 替换）
const ph = makePlaceholderPng(200, 260)
writeFileSync(join(OUT_DOCX, '_placeholder.png'), ph)
console.log('DONE ok=' + ok + ' fail=' + fail + ' total=' + files.length)
