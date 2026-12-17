// 浏览器预览填充：fetch 预渲染模板 HTML → DOMParser → 按 data-slot 填充优化后内容 → 返回 HTML 字符串。
// 与 docxFill 共用 slotAssociate 分区关联与 buildSections 内容；预览所见即下载所得。
import { associateSlots } from './slotAssociate.js'
import { buildSections } from './resumeOptimize.js'
import { planFill, fillArtwork, identityText, fillIntentParts } from './fillPlan.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function parseBox(el) {
  const b = el.getAttribute('data-box')
  if (!b) return null
  const [x, y, w, h] = b.split(',').map(Number)
  return { x, y, w, h }
}
function firstSpanStyle(el) {
  const spans = el.querySelectorAll('span')
  for (const sp of spans) {
    if (sp.textContent.trim()) return sp.getAttribute('style') || ''
  }
  const sp = el.querySelector('span')
  return sp ? sp.getAttribute('style') || '' : ''
}
function setText(el, text, style) {
  const st = style ?? firstSpanStyle(el)
  el.innerHTML = `<span style="${st}">${esc(text)}</span>`
}
function injectProse(el, paras, sourceFaithful) {
  const st = firstSpanStyle(el)
  // 保留原盒的行高、缩进、对齐与尺寸，仅限制内容不得撑出框外。
  el.style.overflow = 'hidden'
  el.innerHTML = paras.map((p) => `<div style="margin:0 0 3px;${st};${p.bold ? 'font-weight:bold;' : ''}${sourceFaithful ? 'white-space:pre-wrap;' : ''}">${esc(p.text)}</div>`).join('')
}
export async function fillTemplate(template, info) {
  const sec = buildSections(info)
  const res = await fetch(`/templates/${template.id}.html`)
  if (!res.ok) throw new Error('template fetch failed ' + res.status)
  const html = await res.text()
  const doc = new DOMParser().parseFromString(html, 'text/html')
  // Table wrappers can carry the same annotation as their cells. Replacing a
  // wrapper deletes all child fields, leaving later updates on detached nodes.
  const els = [...doc.querySelectorAll('[data-slot]')].filter(el => !el.querySelector('[data-slot]'))
  const slots = els.map((el, i) => ({
    kind: el.getAttribute('data-slot'),
    text: el.textContent.replace(/\s+/g, ' ').trim(),
    box: parseBox(el),
    order: i,
    section: el.getAttribute('data-section') || undefined,
    dataKind: el.getAttribute('data-kind') || '',
    el,
  }))
  const assoc = associateSlots(slots)

  const { fixed, inject, list, hide, nameKeep, relabel, intentFallback, ageFallback, contactFallback } = planFill(assoc, sec, template.id)
  const identityFallback = [intentFallback, ageFallback, contactFallback].filter(Boolean).join(' · ')
  const sourceTexts = info.sourceFaithful === true ? new Set([...inject.values()].flatMap((paras) => paras.map(({ text }) => text)).concat([...list.values()])) : null

  for (const s of assoc) {
    const el = s.el
    if (fixed) {
      if (list.has(s)) {
        setText(el, list.get(s))
        el.style.whiteSpace = "pre-wrap"
      }
      continue
    }
    if (s.kind === 'name') {
      setText(el, sec.name)
    } else if (s.kind === 'name-inline') {
      setText(el, list.get(s))
    } else if (s.kind === 'title') {
      if (s.fill === 'intent') setText(el, sec.intent || '未提及')
    } else if (s.kind === 'intent') {
      const children = [...el.children]
      const parts = children.length > 1 && children.every(child => child.tagName !== 'SPAN') ? children : [el]
      const current = parts.map((part) => part.textContent.replace(/\s+/g, ' ').trim())
      const next = fillIntentParts(current, sec)
      parts.forEach((part, i) => { if (next[i] !== current[i]) setText(part, next[i]) })
    } else if (s.kind === 'contact') {
      if (list.has(s)) setText(el, list.get(s))
    } else if (s.kind === 'head') {
      if (relabel.has(s)) setText(el, relabel.get(s))
    } else if (s.kind === 'body') {
      if (nameKeep.has(s)) setText(el, identityText(el.textContent, sec))
      else if (inject.has(s)) injectProse(el, inject.get(s), info.sourceFaithful === true)
      else if (list.has(s)) setText(el, list.get(s))
    }
  }
  // 兼容预览也保留原布局占位，避免 display:none 造成整体位置塌陷。
  for (const s of hide) s.el.style.visibility = 'hidden'

  for (const s of assoc) {
    if (s.kind !== 'photo') continue
    if (!info.photoData) {
      s.el.style.visibility = 'hidden'
      continue
    }
    s.el.style.backgroundImage = `url("${info.photoData}")`
    s.el.style.backgroundSize = 'cover'
    s.el.style.backgroundPosition = 'center'
    s.el.style.backgroundRepeat = 'no-repeat'
  }

  // 全局 scrub 残留样张 token（文本节点）
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const n of nodes) {
    if (sourceTexts?.has(n.nodeValue)) continue
    const v = fillArtwork(template.id, n.nodeValue, sec)
    if (v !== n.nodeValue) n.nodeValue = v
  }
  if (identityFallback) {
    const content = doc.querySelector('.content') || doc.body
    const line = doc.createElement('div')
    line.setAttribute('style', 'text-align:center;font-size:11pt;overflow-wrap:anywhere;')
    line.textContent = identityFallback
    content.prepend(line)
  }

  // 姓名兜底：纯图片姓名模板 → 顶部注入姓名（与 docxFill 一致）
  if (sec.name && !doc.body.textContent.includes(sec.name)) {
    const content = doc.querySelector('.content') || doc.body
    const div = doc.createElement('div')
    div.setAttribute('style', 'text-align:center;font-size:22px;font-weight:bold;margin:0 0 6px;')
    div.textContent = sec.name
    content.insertBefore(div, content.firstChild)
  }
  return '<!DOCTYPE html>' + doc.documentElement.outerHTML
}
