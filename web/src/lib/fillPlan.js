// 共享填充计划：预览 templateFill 与下载 docxFill 共用，保证「所见即下载所得」。
// 目标：① 用户内容尽量落位（缺失分区从孤儿槽位/超充分组救援）；② 样张假经历零残留（未分配 body 一律隐藏）。
import { INTENT_LABEL } from './slotAssociate.js'

const norm = (s) => String(s || '').replace(/\s+/g, '').trim()

// 分区内容 → 段落数组 [{text,bold}]
export function sectionParas(sec, key) {
  const out = []
  if (key === 'education') for (const l of sec.education) out.push({ text: l, bold: false })
  else if (key === 'skills') for (const l of sec.skills) out.push({ text: l, bold: false })
  else if (key === 'selfEval') for (const l of sec.selfEval) out.push({ text: l, bold: false })
  else if (key === 'projects' || key === 'work') {
    for (const e of sec[key]) {
      out.push({ text: e.title, bold: true })
      for (const b of e.bullets) out.push({ text: '• ' + b, bold: false })
    }
  } else if (key === 'awards') for (const l of sec.awards) out.push({ text: l, bold: false })
  else if (key === 'hobbies') for (const l of sec.hobbies) out.push({ text: l, bold: false })
  return out
}
export const hasContent = (sec, key) => {
  if (key === 'education') return sec.education.length > 0
  if (key === 'skills') return sec.skillItems.length > 0 || sec.skills.length > 0
  if (key === 'selfEval') return sec.selfEval.length > 0
  if (key === 'projects' || key === 'work') return sec[key].length > 0
  if (key === 'awards') return sec.awards.length > 0
  if (key === 'hobbies') return sec.hobbies.length > 0
  if (key === 'info') return sec.education.length > 0
  return false
}

// 样张残留 token 清洗（姓名/电话/邮箱/公司/20xx 日期）
export function scrubText(t, sec) {
  let s = t
  s = s.replace(/王冰冰/g, sec.name)
  s = s.replace(/1[3-9]\d[\dXx*]{6,}\d*/g, sec.contact.phone || '')
  s = s.replace(/1[3-9]\d{9}/g, sec.contact.phone || '')
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, sec.contact.email || '')
  s = s.replace(/XXXX商务有限公司|素颜堂高新技术有限公司|XXXX贸易有限公司/g, '')
  s = s.replace(/20xx[.\-年/]?\d{0,2}[.\-月/]?\d{0,2}/g, '')
  return s
}

// 估算 prose 所需高度（px）：与 docxFill fitSz 同一模型，供计划层做盒内容匹配
export function needPx(paras, widthPx, fontPx) {
  let need = 0
  for (const pa of paras) {
    let width = 0
    for (const ch of String(pa.text)) width += /[一-鿿]/.test(ch) ? fontPx : fontPx * 0.55
    const lines = Math.max(1, Math.ceil(width / Math.max(20, widthPx - 12)))
    need += lines * fontPx * 1.3 + 3
  }
  return need
}
const area = (s) => (s.box ? s.box.w * s.box.h : 0)
// 装饰性竖排标签小盒（宽<40 或高<12）：注入长文会竖排/溢出 → 一律隐藏，分区走救援
const isTiny = (s) => !!s.box && (s.box.w < 40 || s.box.h < 12)

const INFO_LABEL = /^(姓名|年龄|籍贯|民族|学历|专业|政治面貌|健康状况|生日|身高|体重|婚姻|电话|手机|邮箱|地址|性别)[:：]/
const SPARE_IDENTITY_LABEL = /^(籍贯|地址|所在地|性别|生日|年龄|民族|婚姻(?:状况)?|身高|体重|政治面貌|健康状况)[:：]/
export function fillIntentParts(parts, sec) {
  const index = parts.findIndex((part) => INTENT_LABEL.test(part))
  if (index < 0) return parts
  const part = parts[index]
  const label = part.match(INTENT_LABEL)[0]
  const value = sec.intent || '未提及'
  const result = parts.map((text, i) => i < index && /^[一-鿿]{2,4}$/.test(norm(text)) ? sec.name : text)
  if (norm(part).replace(/[:：]$/, '') === label && index + 1 < parts.length) result[index + 1] = value
  else result[index] = `${part.slice(0, part.indexOf(label))}${label}：${value}`
  return result
}
const RESCUE_ORDER = ['education', 'skills', 'work', 'projects', 'selfEval']
const SECTION_LABELS = {
  education: '教育背景', skills: '专业技能', work: '工作经历', projects: '项目经历', selfEval: '自我评价',
  awards: '荣誉奖项', hobbies: '兴趣爱好', info: '基本信息',
}
const JOB_TITLE = /(经理|主管|总监|工程师|设计师|教师|医生|护士|专员|助理|会计|出纳|运营|销售|客服|文员|行政|人事|财务|市场|主编|编辑|插画师|美术|平面|策划|顾问|律师|药师|技师)/

// 身份槽（纯姓名 / 姓名+拼音 / 姓名+职位）清洗：样张姓名→用户姓名，去拼音，职位→意向。
export function identityText(raw, sec) {
  let t = String(raw || '').replace(/王冰冰/g, sec.name)
  t = t.replace(/[A-Za-z]{3,}/g, '')
  t = t.replace(/\s+/g, ' ').trim()
  const rest = t.startsWith(sec.name) ? t.slice(sec.name.length).replace(/^[\s·•|/\-—:：]+/, '') : ''
  if (rest && JOB_TITLE.test(rest)) return sec.intent ? sec.name + ' · ' + sec.intent : sec.name
  return t || sec.name
}

function placeIntent(assoc, sec, { inject, list, hide, nameKeep }) {
  if (!sec.intent || assoc.some((slot) => (
    (slot.kind === 'intent' && INTENT_LABEL.test(slot.text)) || slot.fill === 'intent'
    || (nameKeep.has(slot) && identityText(slot.text, sec) === `${sec.name} · ${sec.intent}`)
  ))) return ''
  if ([...inject.values()].some((paras) => paras.some(({ text }) => INTENT_LABEL.test(text) && text.includes(sec.intent)))) return ''

  const text = `求职意向：${sec.intent}`
  const rank = (slot) => SPARE_IDENTITY_LABEL.test(norm(slot.text)) ? 0 : slot.section === 'info' ? 1 : !slot.section ? 2 : 3
  const spare = assoc.filter((slot) => slot.kind === 'body' && hide.has(slot) && !list.has(slot)
    && !inject.has(slot) && (!slot.box || (slot.box.w >= 100 && needPx([{ text }], slot.box.w, 16) <= slot.box.h - 4)))
    .sort((a, b) => rank(a) - rank(b) || (rank(a) <= 1 ? (b.box?.w ?? 0) - (a.box?.w ?? 0) : 0)
      || (a.box && b.box ? a.box.y - b.box.y : a.order - b.order))[0]
  if (!spare) return text
  hide.delete(spare)
  list.set(spare, text)
  return ''
}

// assoc: associateSlots 输出；sec: buildSections 输出。
export function planFill(assoc, sec) {
  const inject = new Map()
  const list = new Map()
  const hide = new Set()
  const nameKeep = new Set()
  const relabel = new Map()
  const body = assoc.filter((s) => s.kind === 'body')
  // 含样张姓名的身份槽（姓名/姓名+拼音/姓名+职位 header）→ 保留并清洗，确保姓名落位（不隐藏）
  for (const s of body) {
    const nt = norm(s.text)
    if (!/王冰冰/.test(nt)) continue
    if (nt.length <= 20 || (/^王冰冰/.test(nt) && nt.length <= 45 && JOB_TITLE.test(nt.slice(0, 30)))) nameKeep.add(s)
  }
  const bySection = {}
  const orphans = []
  for (const s of body) {
    if (nameKeep.has(s)) continue
    if (isTiny(s)) { hide.add(s); continue }
    if (s.section) (bySection[s.section] ||= []).push(s)
    else orphans.push(s)
  }

  // 空内容的 hobbies/awards 组若实为技能短词框（如单页08 Excel/Word/AI/PS）→ 改归 skills
  for (const key of ['hobbies', 'awards']) {
    const group = bySection[key]
    if (!group || hasContent(sec, key)) continue
    const technicalShort = group.filter((s) => /^(excel|word|ai|ps|ppt|python|java|javascript|react|vue|node\.?js|typescript|html|css|sql|linux)$/i.test(norm(s.text)))
    if (technicalShort.length >= 2 && technicalShort.length === group.length && hasContent(sec, 'skills')) {
      for (const s of group) s.section = 'skills'
      ;(bySection.skills ||= []).push(...group)
      delete bySection[key]
    }
  }

  // 孤儿槽位（无 head 归属）：基本信息标签→隐藏；短词→skills 列表候选；长文→救援候选
  const longOrphans = []
  const shortOrphans = []
  for (const s of orphans) {
    if (INFO_LABEL.test(norm(s.text))) { hide.add(s); continue }
    if (norm(s.text).length <= 16) shortOrphans.push(s)
    else longOrphans.push(s)
  }
  if (shortOrphans.length >= 3 && hasContent(sec, 'skills')) {
    for (const s of shortOrphans) s.section = 'skills'
    ;(bySection.skills ||= []).push(...shortOrphans)
  } else shortOrphans.forEach((s) => hide.add(s))

  // 基本信息保留学校、专业、学历标签，不再把教育字段当作无内容整组隐藏。
  const educationParts = String(sec.education[0] || '').split('·').map((part) => part.trim())
  for (const s of bySection.info || []) {
    const raw = norm(s.text)
    const match = raw.match(/^(毕业院校|院校|学校|学历|专业)[:：]/)
    if (!match) continue
    const label = match[1]
    const value = ['毕业院校', '院校', '学校'].includes(label) ? educationParts[0] : label === '专业' ? educationParts[1] : educationParts[2]
    if (!value) continue
    const time = label === '学历' && educationParts[3] ? ` · ${educationParts[3]}` : ''
    list.set(s, `${match[0]}${value}${time}`)
  }
  const infoText = [...list.values()].join('\n')
  const infoEducationCovered = educationParts.filter(Boolean).every((part) => infoText.includes(part))

  // 缺失分区救援：优先使用孤儿槽或用户没有内容的完整空分区，并同步改写分区标题。
  const missing = RESCUE_ORDER.filter((k) => hasContent(sec, k) && !(bySection[k] && bySection[k].length) && !(k === 'education' && infoEducationCovered))
  const deferred = []
  for (const target of missing) {
    const orphan = longOrphans.shift()
    if (orphan) {
      orphan.section = target
      bySection[target] = [orphan]
      continue
    }
    const donorKey = Object.keys(bySection).find((key) => key !== target && !hasContent(sec, key) && bySection[key].length)
    if (!donorKey) { deferred.push(target); continue }
    const group = bySection[donorKey]
    delete bySection[donorKey]
    for (const slot of group) slot.section = target
    bySection[target] = group
    for (const head of assoc) {
      if (head.kind !== 'head' || head.section !== donorKey) continue
      head.section = target
      relabel.set(head, SECTION_LABELS[target])
    }
  }
  longOrphans.forEach((s) => hide.add(s))

  // 分区填充：≥3 短词小框→列表填短词；其余→首槽注入 prose、其余隐藏；无内容→整组隐藏
  for (const [key, group] of Object.entries(bySection)) {
    if (!hasContent(sec, key)) { group.forEach((s) => hide.add(s)); continue }
    const short = group.filter((s) => norm(s.text).length <= 16 && s.box && s.box.h <= 60 && s.box.w <= 220)
    if (short.length >= 3 && (key === 'skills' || key === 'hobbies' || key === 'awards')) {
      const items = key === 'skills' ? sec.skillItems : key === 'hobbies' ? sec.hobbies : sec.awards
      short.forEach((s, i) => { if (i < items.length) list.set(s, items[i]); else hide.add(s) })
      const long = group.filter((s) => !short.includes(s))
      const paras = sectionParas(sec, key)
      if (long.length && paras.length) { inject.set(long[0], paras); long.slice(1).forEach((s) => hide.add(s)) }
      else long.forEach((s) => hide.add(s))
    } else {
      const paras = sectionParas(sec, key)
      if (paras.length) {
        // 最大盒注入 prose（小盒装长文会截断/超页）
        const target = [...group].sort((a, b) => area(b) - area(a))[0]
        inject.set(target, paras)
        group.filter((s) => s !== target).forEach((s) => hide.add(s))
      } else group.forEach((s) => hide.add(s))
    }
  }

  // 仍有内容无处落位时，以明确小标题追加到最大正文槽；不得互换不同栏目的内容。
  const spare = body.filter((s) => hide.has(s) && !list.has(s) && !isTiny(s)).sort((a, b) => area(b) - area(a))
  for (const target of deferred) {
    const paras = target === 'selfEval' && sec.selfEvalBrief?.length
      ? sec.selfEvalBrief.map((text) => ({ text, bold: false }))
      : sectionParas(sec, target)
    if (!paras.length) continue
    const unused = spare.shift()
    if (unused) {
      hide.delete(unused)
      unused.section = target
      inject.set(unused, [{ text: SECTION_LABELS[target], bold: true }, ...paras])
      continue
    }
    const recipients = [...new Set([...inject.keys(), ...list.keys()])].sort((a, b) => area(b) - area(a))
    const recipient = recipients[0]
    if (!recipient) continue
    inject.set(recipient, [
      ...(inject.get(recipient) || []),
      { text: SECTION_LABELS[target], bold: true },
      ...paras,
    ])
  }

  // head：分区无内容或最终无落位 → 隐藏
  const filled = new Set([...inject.keys(), ...list.keys()].map((s) => s.section))
  for (const s of assoc) {
    if (s.kind === 'head' && (!s.section || !hasContent(sec, s.section) || !filled.has(s.section))) hide.add(s)
    // 误检的整列 garbage contact 容器（超长文本）→ 隐藏，避免残留样张拼接文本
    if (s.kind === 'contact' && norm(s.text).length > 30) hide.add(s)
  }
  // 兜底：任何未 inject/list/nameKeep 的 body 槽位一律隐藏（样张假经历零残留）
  for (const s of body) if (!inject.has(s) && !list.has(s) && !nameKeep.has(s)) hide.add(s)
  for (const s of list.keys()) hide.delete(s)
  const intentFallback = placeIntent(assoc, sec, { inject, list, hide, nameKeep })
  return { inject, list, hide, nameKeep, relabel, intentFallback }
}