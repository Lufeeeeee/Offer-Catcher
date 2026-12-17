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

export const stripTemplateAge = (text) => text.replace(/年\s*龄\s*[:：]\s*\d{1,3}\s*岁?/g, '')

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

// WordArt values are outside the regular paragraph slots in these two templates.
export function fillArtwork(templateId, text, sec) {
  if (templateId === '单页277' && text === '实习医生') return sec.intent || ''
  if (templateId === '单页230') {
    if (text === 'xxxx.126.com') return sec.contact.email || ''
    if (text === '131XXXXXXXX') return sec.contact.phone || ''
    if (text === '上海市浦东新区') return ''
  }
  return scrubText(text, sec)
}

// Allocate each contact value once, including templates with a single combined box.
function placeContacts(assoc, sec, list, hide) {
  const pending = new Map([['phone', sec.contact.phone], ['email', sec.contact.email]].filter(([, value]) => value))
  const contacts = assoc.filter(s => s.kind === 'contact')
  for (const slot of contacts) {
    const text = norm(slot.text)
    if (/^(联系方式|联系信息|联系我们|联系我)[:：]?$/.test(text)) continue
    const values = []
    for (const [key, value] of pending) {
      const phone = key === 'phone'
      const label = phone ? /电话|手机|tel|phone/i : /邮箱|邮件|e-?mail/i
      const sample = phone ? /1[\dXx*][\dXx*.-]{5,14}/ : /@|x{4,}q\.com/i
      if (!label.test(text) && !sample.test(text)) continue
      values.push((label.test(text) ? (phone ? '电话：' : '邮箱：') : '') + value)
      pending.delete(key)
    }
    if (values.length) list.set(slot, values.join(' · '))
    else hide.add(slot)
  }
  const spare = assoc.filter(s => s.kind === 'body' && hide.has(s) && !list.has(s)
    && (SPARE_IDENTITY_LABEL.test(norm(s.text)) || s.section === 'info') && !isTiny(s))
  for (const [key, value] of pending) {
    const slot = spare.find(s => !list.has(s) && (!s.box || s.box.w >= value.length * 8))
    if (!slot) continue
    hide.delete(slot)
    list.set(slot, value)
    pending.delete(key)
  }
  return [...pending.values()].join(' · ')
}

// assoc: associateSlots 输出；sec: buildSections 输出。
export function planFill(assoc, sec, templateId) {
  if (templateId === '单页46' || templateId === '单页277') {
    const fixed = planTableColumns(assoc, sec, templateId)
    if (fixed) return fixed
  }
  if (templateId === '单页21') {
    const slots = assoc.filter(s => s.kind !== 'photo')
    if (slots.length === 48 && slots[4].text.trim() === '基本信息' && slots[30].text.trim() === '个人简介') {
      return planFixedColumns(slots, sec)
    }
  }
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
    if (assoc.some(slot => slot.kind === 'name') && /^(姓名[:：]?)?王冰冰$/.test(nt)) { hide.add(s); continue }
    if (nt.length <= 20 || (/^王冰冰/.test(nt) && nt.length <= 45 && JOB_TITLE.test(nt.slice(0, 30)))) nameKeep.add(s)
  }
  const bySection = {}
  const orphans = []
  for (const s of body) {
    if (nameKeep.has(s) || hide.has(s)) continue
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
    const donorKey = Object.keys(bySection).find((key) => key !== 'info' && key !== target && !hasContent(sec, key) && bySection[key].length)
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
      const long = group.filter(s => !short.includes(s))
      short.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
      short.forEach((slot, i) => {
        if (i >= items.length) hide.add(slot)
        else if (!long.length && i === short.length - 1) list.set(slot, items.slice(i).join('、'))
        else list.set(slot, items[i])
      })
      const remaining = items.slice(short.length)
      if (remaining.length && long.length) inject.set(long.shift(), [{ text: remaining.join('、'), bold: false }])
      long.forEach(s => hide.add(s))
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
    const recipients = [...inject.keys(), ...list.keys()].sort((a, b) => area(b) - area(a))
    const recipient = recipients[0]
    if (!recipient) continue
    const previous = list.get(recipient)
    list.delete(recipient)
    inject.set(recipient, [
      ...(previous ? [{ text: previous, bold: false }] : []),
      ...(inject.get(recipient) || []),
      { text: SECTION_LABELS[target], bold: true },
      ...paras,
    ])
  }

  // head：分区无内容或最终无落位 → 隐藏
  const filled = new Set([...inject.keys(), ...list.keys()].map((s) => s.section))
  for (const s of assoc) {
    if (s.kind === 'head' && (!s.section || !hasContent(sec, s.section) || !filled.has(s.section))) hide.add(s)
  }
  // 兜底：任何未 inject/list/nameKeep 的 body 槽位一律隐藏（样张假经历零残留）
  for (const s of body) if (!inject.has(s) && !list.has(s) && !nameKeep.has(s)) hide.add(s)
  for (const s of list.keys()) hide.delete(s)
  let ageFallback = ''
  if (sec.age) {
    const text = `年龄：${sec.age}岁`
    const ageSlot = body.find((s) => hide.has(s) && /^(?:年龄[:：].*|出生(?:年月|日期)[:：]?.*|生日[:：].*|\d{1,3}岁)$/.test(norm(s.text))
      && (!s.box || (s.box.w >= 68 && s.box.h >= 20)))
    if (ageSlot) {
      list.set(ageSlot, text)
      hide.delete(ageSlot)
    } else ageFallback = text
  }
  // Avoid introducing a new paragraph above the drawing anchors.
  if (ageFallback && (templateId === '单页44' || templateId === '单页02')) {
    const spare = body.find(s => hide.has(s) && !list.has(s) && /^籍贯[:：]/.test(norm(s.text)))
    if (spare) {
      hide.delete(spare)
      list.set(spare, ageFallback)
      ageFallback = ''
    }
  }
  let contactFallback = templateId === '单页230' ? '' : placeContacts(assoc, sec, list, hide)
  if (ageFallback && templateId === '单页02') {
    const phone = assoc.find(s => s.kind === 'contact' && /电话号码/.test(s.text))
    if (phone) {
      hide.delete(phone)
      list.set(phone, [sec.contact.phone, ageFallback].filter(Boolean).join(' · '))
      ageFallback = ''
    }
  }
  // Mixed sample rows can also contain fictional personal details. Rebuild from supplied fields only.
  for (const slot of assoc.filter(s => s.kind === 'name-inline')) {
    const fields = []
    if (!nameKeep.size && !assoc.some(s => s.kind === 'name')) fields.push('姓名：' + sec.name)
    if (ageFallback && /年龄|生日|出生/.test(norm(slot.text))) {
      fields.push(ageFallback)
      ageFallback = ''
    }
    if (contactFallback && /手机|电话|邮箱/.test(norm(slot.text))) {
      fields.push(contactFallback)
      contactFallback = ''
    }
    list.set(slot, fields.join(' · '))
  }
  const intentFallback = templateId === '单页277' ? '' : placeIntent(assoc, sec, { inject, list, hide, nameKeep })
  return { inject, list, hide, nameKeep, relabel, intentFallback, ageFallback, contactFallback }
}
// 单页21 的文本框按 Word 绘图顺序存储。HTML 额外含有照片节点。
// 保留标题及图形的锚点，空字段只清空样例文字，不删除段落。
function planFixedColumns(slots, sec) {
  const list = new Map()
  const keep = new Set([3, 4, 26, 27, 28, 29, 30, 40])
  slots.forEach((slot, i) => { if (!keep.has(i)) list.set(slot, '') })
  function put(i, value) { list.set(slots[i], value) }
  function distribute(indices, values) {
    indices.forEach((index, i) => put(index, i === indices.length - 1 ? values.slice(i).join('；') : values[i] || ''))
  }
  put(0, sec.intent)
  put(1, sec.name)
  put(2, '掌握技能')
  put(41, [sec.contact.phone && '手机：' + sec.contact.phone, sec.contact.email && '邮箱：' + sec.contact.email].filter(Boolean).join('\n'))
  put(42, sec.age ? '年龄：' + sec.age + '岁' : '')
  distribute([22, 23, 24, 25], sec.selfEvalBrief || sec.selfEval)
  distribute([39, 38, 37, 36, 35, 33, 32, 31], sec.skillItems)
  const work = sec.work
  const rows = [[21, 15], [18, 14], [17, 13]]
  rows.forEach(([title, detail], i) => {
    if (!work[i]) return
    put(title, work[i].title)
    const rest = i === 2 ? work.slice(3).flatMap(entry => [entry.title, ...entry.bullets]) : []
    put(detail, [...work[i].bullets, ...rest].join('\n'))
  })
  distribute([10, 8], sec.education)
  if (sec.projects.length) {
    put(27, '项目经历')
    const [first, ...others] = sec.projects
    put(6, first.title)
    put(26, '项目内容')
    put(5, [...first.bullets, ...others.flatMap(entry => [entry.title, ...entry.bullets])].join('\n'))
  } else put(5, sec.awards.join('\n'))
  return { fixed: true, list, inject: new Map(), hide: new Set(), nameKeep: new Set(), relabel: new Map() }
}

// Word includes table wrappers in the slot inventory. HTML only fills leaf cells.
function planTableColumns(assoc, sec, id) {
  const slots = assoc.filter(s => s.kind !== 'photo')
  const list = new Map()
  const result = { fixed: true, list, inject: new Map(), hide: new Set(), nameKeep: new Set(), relabel: new Map() }
  const put = (i, value) => list.set(slots[i], value || '')
  function rows(indices, values) {
    indices.forEach((i, j) => put(i, j === indices.length - 1 ? values.slice(j).join('；') : values[j]))
  }
  const lines = key => sectionParas(sec, key).map(p => p.text.replace(/^• /, ''))
  const age = sec.age && '年龄：' + sec.age + '岁'
  const { phone, email } = sec.contact
  if (id === '单页277' && slots.length === 27) {
    rows([1, 2, 3, 4, 5], sec.education)
    rows([7, 8, 9], sec.skills)
    put(10, [age, phone, email].filter(Boolean).join('  ·  '))
    rows([12, 13], lines('work'))
    put(14, '项目经历')
    rows([15, 16, 17, 18], lines('projects'))
    put(19, '')
    rows([21, 22, 23, 24, 25, 26], sec.selfEvalBrief)
    return result
  }
  if (id !== '单页46') return null
  if (slots.length === 55) for (const index of [0, 4, 9]) slots.splice(index, 0, null)
  if (slots.length !== 58 || slots[28].text.trim() !== '教育经历') return null
  put(1, sec.name)
  put(2, sec.intent && '求职意向：' + sec.intent)
  put(3, '')
  const compact = sec.skillItems.filter(item => item.length <= 5).slice(0, 3)
  const remaining = sec.skillItems.filter(item => !compact.includes(item))
  rows([6, 7, 8], compact)
  put(10, remaining.length ? '其他技能' : '')
  put(11, remaining.join('、'))
  const [school, major, degree, ...time] = (sec.education[0] || '').split('·').map(s => s.trim())
  ;[school, major, degree, sec.age && sec.age + '岁', '', phone, email].forEach((value, j) => {
    const i = 13 + 2 * j
    if (!value) put(i, '')
    put(i + 1, value)
  })
  put(27, 'PERSONAL RESUME')
  put(29, school)
  put(30, major)
  put(31, time.join(' · '))
  put(32, sec.education.slice(1).join('；'))
  put(33, '工作经历')
  for (const i of [35, 36, 41, 42]) put(i, '')
  rows([34, 37, 38, 39, 40, 43, 44, 45], lines('work'))
  put(46, '项目经历')
  rows([47, 48, 49, 50, 51, 52], lines('projects'))
  rows([54, 55, 56, 57], sec.selfEvalBrief)
  return result
}
