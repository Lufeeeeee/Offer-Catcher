// 槽位分区关联（预览 templateFill 与下载 docxFill 共用）。
// body 槽位归属：有 bbox 时按空间（上方最近、水平重叠的 head）；无 bbox（流式段落）按文档顺序就近 head。
// v2：扩展分区同义词；把被转换器误标为 body 的「分区标题」（掌握技能/自我总结/获奖经历…）提升为 head。
export const SECTIONS = [
  { key: 'education', re: /^(教育背景|教育经历|教育情况|教育[/]?培训经历|学历背景|学习经历|教育)$/ },
  { key: 'work', re: /^(工作经验|工作经历|实习经历|实习经验|职业经历|实践活动|校园经历|社会实践|实践经历|实践|实习)$/ },
  { key: 'projects', re: /^(项目经历|项目经验|项目介绍|代表项目|项目)$/ },
  { key: 'skills', re: /^(专业技能|职业技能|工作技能|技能特长|技能和证书|技能证书|核心技能|个人技能|掌握技能|掌柜技能|软件技能|技能水平|我的技能|个人能力|能力特长|技能)$/ },
  { key: 'selfEval', re: /^(自我评价|自我介绍|个人评价|个人总结|自我总结|个人简介|关于我|简介)$/ },
  { key: 'awards', re: /^(获奖情况|荣誉奖项|所获证书|荣誉证书|获奖经历|奖项荣誉|获得荣誉|获得证书|我的荣誉|荣誉|证书|获奖)$/ },
  { key: 'hobbies', re: /^(兴趣爱好|兴趣特长|个人爱好|爱好)$/ },
  { key: 'info', re: /^(基本信息|个人信息|基本资料)$/ },
]
const norm = (s) => String(s || '').replace(/[\s·•\-—:：]/g, '')
export function sectionOfHead(text) {
  const c = norm(text)
  for (const s of SECTIONS) if (s.re.test(c) && c.length <= 8) return s.key
  return null
}

// 转换器把部分大字号标题误标为 name：分区标题→head；文档标题→title（原样保留）；职位标题→title（填意向）
const DOC_TITLE = /^(个人简历|求职简历|简历|报考信息|个人介绍)$/
const JOB_TITLE = /(经理|主管|总监|工程师|设计师|教师|医生|护士|专员|助理|会计|出纳|运营|销售|客服|文员|行政|人事|财务|市场)$/
export const INTENT_LABEL = /求职意向|求职目标|应聘岗位|目标岗位|意向岗位/

function associateIntentValue(slots) {
  for (const [i, slot] of slots.entries()) {
    if (slot.kind !== 'intent') continue
    if (slots[i + 1]?.fill === 'intent' && /^\[?(求职意向|应聘岗位)\]?$/.test(norm(slot.text))) {
      slots[i] = { ...slot, kind: 'title' }
      continue
    }
    if (!slot.box) continue
    const label = norm(slot.text)
    if (label.match(INTENT_LABEL)?.[0] !== label) continue
    const { x, y, w, h } = slot.box
    const j = slots.findIndex((candidate) => {
      const b = candidate.box
      if (candidate.kind !== 'body' || !b || b.w < 120 || /[:：@]/.test(candidate.text)) return false
      const distance = b.y - y
      const overlap = Math.min(b.x + b.w, x + w) - Math.max(b.x, x)
      return distance >= h / 3 && distance <= Math.max(50, h + 12) && overlap >= w / 2
        && norm(candidate.text).length <= 24 && JOB_TITLE.test(norm(candidate.text))
    })
    if (j < 0) continue
    slots[i] = { ...slot, kind: 'title' }
    slots[j] = { ...slots[j], kind: 'title', fill: 'intent' }
  }
}

// slots: [{kind, text, box?:{x,y,w,h}, order, section?}] → 同构数组，body/head 补 section
export function associateSlots(slots) {
  const fixed = slots.map((s) => {
    // Some converters leave masked phone numbers and mail addresses as plain text.
    if (s.kind === 'body' && /^(?:(?:手机|电话|联系电话|联系方式|邮箱|邮件|tel|email)[:：]?)?(?:1[\dXx*][\dXx*.-]{5,14}|[\w.*+-]+@[\w.-]+\.\w+|x{4,}q\.com)$/i.test(String(s.text).replace(/\s/g, ''))) {
      return { ...s, kind: 'contact' }
    }
    if (s.kind !== 'name') return s
    if (sectionOfHead(s.text)) return { ...s, kind: 'head' }
    const c = norm(s.text)
    if (DOC_TITLE.test(c)) return { ...s, kind: 'title' }
    if (JOB_TITLE.test(c) && c.length <= 8) return { ...s, kind: 'title', fill: 'intent' }
    return s
  })
  // 提升伪 head：body 槽位文本恰为分区标题（短词）→ 视为 head
  const promoted = fixed.map((s) => (s.kind === 'body' && sectionOfHead(s.text) ? { ...s, kind: 'head' } : s))
  // 简历标题（个人简历）后紧邻的短独立词视为姓名（样张拉丁名如 SNOOPY 未被转换器识别为 name）
  if (!promoted.some((s) => s.kind === 'name' || s.kind === 'name-inline')) {
    for (let i = 0; i < promoted.length - 1; i++) {
      if (promoted[i].kind === 'title' && DOC_TITLE.test(norm(promoted[i].text))) {
        const nxt = promoted[i + 1]
        const c = norm(nxt.text)
        if (nxt.kind === 'body' && c.length >= 2 && c.length <= 12 && !sectionOfHead(nxt.text) && !/[:：@]/.test(nxt.text)) {
          promoted[i + 1] = { ...nxt, kind: 'name' }
          break
        }
      }
    }
  }
  associateIntentValue(promoted)
  const heads = promoted
    .map((s, i) => ({ ...s, order: s.order ?? i, section: s.kind === 'head' ? s.section || sectionOfHead(s.text) : null }))
    .filter((s) => s.kind === 'head' && s.section)
  const headsByOrder = [...heads].sort((a, b) => a.order - b.order)
  const associated = promoted.map((s, i) => {
    const order = s.order ?? i
    if (s.kind === 'head') return { ...s, order, section: s.section || sectionOfHead(s.text) }
    if (s.kind !== 'body') return { ...s, order }
    let sec = null
    if (s.box) {
      let best = null, bestD = Infinity
      let nearest = null, nearestD = Infinity
      for (const h of heads) {
        if (!h.box) continue
        const dy = s.box.y - h.box.y
        if (dy < -12) continue
        const d = Math.abs(dy)
        if (d < nearestD) { nearestD = d; nearest = h }
        const overlapX = Math.min(s.box.x + s.box.w, h.box.x + h.box.w) - Math.max(s.box.x, h.box.x)
        if (overlapX < Math.min(s.box.w, h.box.w) * 0.2) continue
        if (d < bestD) { bestD = d; best = h }
      }
      // 左右分栏的标题与正文常无水平重叠，此时使用垂直距离最近的标题。
      const matched = best || nearest
      if (matched) sec = matched.section
    }
    if (!sec) {
      let prev = null
      for (const h of headsByOrder) { if (h.order < order) prev = h; else break }
      if (prev) sec = prev.section
    }
    return { ...s, order, section: sec }
  })
  // 浮动标题的提取顺序不等于视觉顺序：无框经历段优先按明确的公司/日期信号归档，
  // 其后续职责段继承上一段，避免工作明细被随后的技能标题截走。
  let previous = null
  return associated.map((s) => {
    let result = s
    if (s.kind === 'body' && !s.box) {
      const text = norm(s.text)
      if (/20xx.*(公司|单位)/.test(text)) result = { ...s, section: 'work' }
      else if (previous?.kind === 'body' && ['work', 'projects'].includes(previous.section) && /负责|支持|协助|组织|管理|职责|工作内容/.test(text)) {
        result = { ...s, section: previous.section }
      }
    }
    previous = result
    return result
  })
}