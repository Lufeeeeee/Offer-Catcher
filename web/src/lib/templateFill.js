// 浏览器预览填充：fetch 预渲染模板 HTML → DOMParser → 按 data-slot 填充优化后内容 → 返回 HTML 字符串。
// 与 docxFill 共用 slotAssociate 分区关联与 buildSections 内容；预览所见即下载所得。
import { associateSlots } from './slotAssociate.js'
import { buildSections } from './resumeOptimize.js'
import { planFill, scrubText, identityText } from './fillPlan.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const norm = (s) => String(s || '').replace(/\s+/g, '').trim()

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
function injectProse(el, paras) {
  const st = firstSpanStyle(el)
  // 保留原盒的行高、缩进、对齐与尺寸，仅限制内容不得撑出框外。
  el.style.overflow = 'hidden'
  el.innerHTML = paras.map((p) => `<div style="margin:0 0 3px;${st}${p.bold ? 'font-weight:bold;' : ''}">${esc(p.text)}</div>`).join('')
}
export async function fillTemplate(template, info) {
  const sec = buildSections(info)
  const res = await fetch(`/templates/${template.id}.html`)
  if (!res.ok) throw new Error('template fetch failed ' + res.status)
  const html = await res.text()
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const els = [...doc.querySelectorAll('[data-slot]')]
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

  const { inject, list, hide, nameKeep } = planFill(assoc, sec)

  const intentVal = sec.intent || '未提及'
  for (const s of assoc) {
    const el = s.el
    if (s.kind === 'name') {
      setText(el, sec.name)
    } else if (s.kind === 'name-inline') {
      el.innerHTML = el.innerHTML.replace(/(姓\s*名[:：]\s*)([一-鿿]{2,4}?)(?=[\s·•▶|：:，,。;；]|$|籍|贯|年|龄|身|高|政|治|民|族|学|历|专|业|生|日|性|别|出|毕|求|健|婚|爱|好|电|手|邮|地)/g, '$1' + esc(sec.name))
    } else if (s.kind === 'title') {
      if (s.fill === 'intent') setText(el, sec.intent || '未提及')
    } else if (s.kind === 'intent') {
      const kids = [...el.children]
      if (kids.length > 1) {
        for (const k of kids) {
          const t = k.textContent.replace(/\s+/g, ' ').trim()
          if (/^[一-鿿]{2,4}$/.test(norm(t))) setText(k, sec.name)
          else if (/(求职意向|求职目标|应聘岗位|目标岗位|意向岗位)/.test(t)) setText(k, t.replace(/(求职意向|求职目标|应聘岗位|目标岗位|意向岗位)[:：]?\s*.*$/, '$1：' + intentVal))
        }
      } else {
        const t = el.textContent.replace(/\s+/g, ' ').trim()
        setText(el, t.replace(/(求职意向|求职目标|应聘岗位|目标岗位|意向岗位)[:：]?\s*.*$/, '$1：' + intentVal))
      }
    } else if (s.kind === 'contact') {
      const t = el.textContent
      let val = null
      if (/phone|info/.test(s.dataKind) || /(电话|手机|Tel|Phone)/i.test(t)) val = sec.contact.phone ? t.replace(/1[3-9]\d[\dXx*]{6,}\d*|1[3-9]\d{9}/g, sec.contact.phone) : ''
      else if (/email/.test(s.dataKind) || /@|邮箱|Email/i.test(t)) val = sec.contact.email ? t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, sec.contact.email) : ''
      if (val !== null) setText(el, val)
    } else if (s.kind === 'head') {
      if (plan.relabel.has(s)) setText(el, plan.relabel.get(s))
    } else if (s.kind === 'body') {
      if (nameKeep.has(s)) setText(el, identityText(el.textContent, sec))
      else if (inject.has(s)) injectProse(el, inject.get(s))
      else if (list.has(s)) setText(el, list.get(s))
    }
  }
  // 兼容预览也保留原布局占位，避免 display:none 造成整体位置塌陷。
  for (const s of hide) s.el.style.visibility = 'hidden'

  if (info.photoData) {
    for (const s of assoc) {
      if (s.kind !== 'photo') continue
      s.el.style.backgroundImage = `url("${info.photoData}")`
      s.el.style.backgroundSize = 'cover'
      s.el.style.backgroundPosition = 'center'
      s.el.style.backgroundRepeat = 'no-repeat'
    }
  }

  // 全局 scrub 残留样张 token（文本节点）
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const n of nodes) {
    const v = scrubText(n.nodeValue, sec)
    if (v !== n.nodeValue) n.nodeValue = v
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
