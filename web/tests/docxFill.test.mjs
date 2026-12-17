import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import templates from '../src/templates/index.json' with { type: 'json' }
import { fillDocx } from '../src/lib/docxFill.js'
import { crc32, readZip, writeZip } from '../src/lib/zip.js'
import { parseXml, serializeXml, deepEls, els, textOf } from '../scripts/xmlmini.mjs'

// Node 环境 stub fetch：从 public/ 读原始 docx 与占位图
const pub = (p) => fileURLToPath(new URL('../public/' + String(p).replace(/^\/+/, ''), import.meta.url))
global.fetch = async (url) => {
  const buf = await readFile(pub(url))
  return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
}

test('property: XML round-trips mixed content, embedded entities and non-ASCII text', () => {
  const entities = [['&amp;', '&'], ['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&apos;', "'"], ['&#20013;', '中'], ['&#x1F642;', '🙂']]
  for (const space of [' ', '\t', '\n', '\r\n']) {
    for (const [entity, decoded] of entities) {
      for (const quote of ['"', "'"]) {
        const xml = `<?xml version="1.0"?><!--before--><w:p${space}xml:space${space}=${space}${quote}中${entity}${quote}>` +
          `以前${entity}<w:r${space}/><!--middle--><![CDATA[<&]]>以后</w:p>`
        const root = parseXml(xml)
        assert.equal(root.attrs['xml:space'], `中${decoded}`)
        assert.equal(textOf(root), `以前${decoded}<&以后`)
        assert.deepEqual(parseXml(serializeXml(root)), { ...root, children: [...root.children.slice(0, 2), { type: 'text', value: '<&以后' }] })
      }
    }
  }
})

test('property: repacking stored and compressed ZIP entries preserves names, payloads and metadata', async () => {
  for (const size of [0, 1, 7, 255, 256, 65535]) {
    const data = Uint8Array.from({ length: size }, (_, i) => (i * 167 + size) & 255)
    const compressed = deflateRawSync(data)
    const stored = { name: `word/中文-${size}.xml`, data }
    const deflated = { name: `word/另一个-${size}.xml`, method: 8, data: compressed, crc32: crc32(data), uncompressedSize: size }
    const zip = await readZip(writeZip([deflated, stored]))
    assert.deepEqual(zip.names(), [deflated.name, stored.name])
    for (const entry of [deflated, stored]) {
      assert.deepEqual(await zip.get(entry.name), data)
      const raw = zip.getRaw(entry.name)
      assert.equal(raw.crc32, crc32(data))
      assert.equal(raw.method, entry.method ?? 0)
      assert.equal(raw.compressedSize, entry.data.length)
      assert.equal(raw.uncompressedSize, size)
      assert.deepEqual(raw.data, Uint8Array.from(entry.data))
      raw.data.fill(0)
      assert.deepEqual(await zip.get(entry.name), data)
    }
  }
})

const INFO = {
  name: '林然',
  intent: '软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}

test('属性：157 款 Word 模板在不同用户意向下不保留样张岗位', async () => {
  const roles = ['后端开发工程师', '产品运营专员', '会计助理', 'QA & Test Engineer']
  let i = 0
  assert.equal(templates.length, 157)
  const oldRoles = new Map([
    ['单页172', '市场推广专员相关实习岗位'], ['单页190', '产品经理、运营专员岗位'], ['单页70', 'UI设计师'],
  ])
  for (const template of templates) {
    const info = { ...INFO, intent: roles[i++ % roles.length], sourceFaithful: true }
    const zip = await readZip(await fillDocx(template, info))
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    const text = deepEls(root, 'w:t').map(textOf).join('') + deepEls(root, 'v:textpath').map(n => n.attrs.string).join('')
    if (template.id === '单页277') assert.ok(!text.includes('实习医生'))
    assert.ok(text.includes(info.intent), `${template.id} 未保留求职意向`)
    const oldRole = oldRoles.get(template.id)
    if (oldRole) assert.ok(!text.includes(oldRole), `${template.id} 仍保留样张岗位`)
    if (template.id === '单页44') {
      assert.ok(text.includes(`求职意向：${info.intent}`))
      assert.ok(text.includes(info.education.split(' · ')[0]))
    }
  }
})

test('可选年龄在有无原版位置的 Word 模板上都保留；留空不会生成用户年龄', async () => {
  for (const id of ['单页02', '单页44', '单页126', '单页139', '单页144', '单页251']) {
    const template = templates.find((item) => item.id === id)
    const included = await readZip(await fillDocx(template, { ...INFO, age: '29', sourceFaithful: true }))
    const omitted = await readZip(await fillDocx(template, { ...INFO, sourceFaithful: true }))
    const asText = async (zip) => deepEls(parseXml(new TextDecoder().decode(await zip.get('word/document.xml'))), 'w:t').map(textOf).join('')
    const includedText = await asText(included)
    assert.match(includedText, /年龄：29岁/)
    assert.doesNotMatch(includedText, /年龄[:：]\s*24岁/)
    assert.doesNotMatch(await asText(omitted), /年龄\s*[:：]\s*\d{1,3}岁?/)
  }
})

// 代表性版式：VML 组文本框 / 表格单元格 / SNOOPY 提升 / 艺术字姓名 / 纯图片姓名兜底
const IDS = ['单页44', '单页174', '单页228', '单页277', '单页197']

test('单页44：无实习经历时借用空槽，教育、技能与两个项目仍全部落位', async () => {
  const t = templates.find((x) => x.id === '单页44')
  const { workRaw, ...info } = INFO
  const out = await fillDocx(t, info)
  const zip = await readZip(out)
  const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
  const text = deepEls(root, 'w:t').map((n) => textOf(n)).join('')
  assert.ok(text.includes('福州软件职业技术学院'), '教育落位')
  assert.ok(text.includes('React'), '技能落位')
  assert.ok(text.includes('高并发订单系统'), '第一项目落位')
  assert.ok(text.includes('活动报名平台'), '第二项目落位')
  assert.ok(!/王冰冰|四川成都温江区/.test(text), '样张零残留')
})

test('属性：无头像时清除样张人像，不改图片关系或装饰', async () => {
  const portrait = 'word/media/image1.png'
  const relationships = 'word/_rels/document.xml.rels'
  for (const [id, decoration] of [['单页02', 'word/media/image2.jpeg'], ['单页44', null], ['单页228', 'word/media/image2.png']]) {
    const template = templates.find((x) => x.id === id)
    const original = await readZip(new Uint8Array(await readFile(pub(`templates/docx/${id}.docx`))))
    const rendered = await readZip(await fillDocx(template, INFO))
    const image = await rendered.get(portrait)
    const size = new DataView(image.buffer, image.byteOffset, image.byteLength)
    assert.equal(size.getUint32(16), 1, id)
    assert.equal(size.getUint32(20), 1, id)
    assert.deepEqual(await rendered.get(relationships), await original.get(relationships))
    if (decoration) assert.deepEqual(rendered.getRaw(decoration), original.getRaw(decoration))
  }
})

test('单页02：识别真实头像而非麦田背景，PNG 写入 image1 并保留背景', async () => {
  const t = templates.find((x) => x.id === '单页02')
  const photo = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
  const original = await readZip(new Uint8Array(await readFile(pub('templates/docx/单页02.docx'))))
  const out = await fillDocx(t, INFO, photo)
  const zip = await readZip(out)
  assert.deepEqual(new Uint8Array(await zip.get('word/media/image1.png')), photo)
  const originalBackground = original.entries.find((entry) => entry.name === 'word/media/image2.jpeg')
  const outputBackground = zip.entries.find((entry) => entry.name === 'word/media/image2.jpeg')
  assert.equal(outputBackground.crc32, originalBackground.crc32, '麦田背景未被误替换')
  const contentTypes = new TextDecoder().decode(await zip.get('[Content_Types].xml'))
  const override = '<Override PartName="/word/media/image1.png" ContentType="image/png"/>'
  assert.equal(contentTypes.split(override).length - 1, 1)
})

test('单页44：未登记头像时识别 image1，不替换栏目图标', async () => {
  const t = templates.find((x) => x.id === '单页44')
  const photo = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
  const out = await fillDocx(t, INFO, photo)
  const zip = await readZip(out)
  assert.deepEqual(new Uint8Array(await zip.get('word/media/image1.png')), photo)
  const contentTypes = new TextDecoder().decode(await zip.get('[Content_Types].xml'))
  assert.match(contentTypes, /<Override PartName="\/word\/media\/image1\.png" ContentType="image\/png"\/>/)
})

test('单页228：头像与爪印装饰同时存在时仅替换真实头像', async () => {
  const t = templates.find((x) => x.id === '单页228')
  const photo = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
  const original = await readZip(new Uint8Array(await readFile(pub('templates/docx/单页228.docx'))))
  const out = await fillDocx(t, INFO, photo)
  const zip = await readZip(out)
  assert.deepEqual(new Uint8Array(await zip.get('word/media/image1.png')), photo)
  const originalIcon = original.entries.find((entry) => entry.name === 'word/media/image2.png')
  const outputIcon = zip.entries.find((entry) => entry.name === 'word/media/image2.png')
  assert.equal(outputIcon.crc32, originalIcon.crc32, '爪印装饰未被误替换')
})

for (const id of IDS) {
  test(`${id}：用户内容落位、样张零残留、未改条目 crc 保留`, async () => {
    const t = templates.find((x) => x.id === id)
    assert.ok(t, `模板 ${id} 存在`)
    const origBuf = new Uint8Array(await readFile(pub(`templates/docx/${id}.docx`)))
    const out = await fillDocx(t, INFO)
    const zip = await readZip(out)
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    const text = deepEls(root, 'w:t').map((n) => textOf(n)).join('')
      + deepEls(root, 'v:textpath').map((n) => n.attrs.string || '').join('')
    assert.ok(text.includes('林然'), '姓名落位')
    assert.ok(!/王冰冰/.test(text), '样张姓名残留')
    assert.ok(!/1[3-9]\d{9}/.test(text), '样张电话残留')
    assert.ok(text.includes('福州软件职业技术学院'), '教育落位')
    assert.ok(text.includes('高并发订单系统'), '项目落位')
    assert.ok(text.includes('某互联网公司'), '实习落位')
    // Word 合法性：w:tc/w:txbxContent 不得为空容器（至少一个 w:p）
    for (const tag of ['w:tc', 'w:txbxContent']) {
      const empty = deepEls(root, tag).filter((n) => !els(n, 'w:p').length)
      assert.equal(empty.length, 0, `${tag} 空容器`)
    }
    // 未改动条目（除 document.xml / Content_Types / 照片）crc 与压缩方式原样保留
    const orig = await readZip(origBuf)
    const changed = new Set(['word/document.xml', '[Content_Types].xml', ...(t.photos || []), ...(['单页44', '单页174', '单页228', '单页197'].includes(id) ? ['word/media/image1.png'] : [])])
    for (const e of orig.entries) {
      if (changed.has(e.name)) continue
      const f = zip.entries.find((x) => x.name === e.name)
      assert.ok(f, `条目保留 ${e.name}`)
      assert.equal(f.crc32, e.crc32, `${e.name} crc`)
      assert.equal(f.method, e.method, `${e.name} method`)
    }
  })
}

test('单页21：保留浮动图形锚点，将年龄、经历和教育放回各自文本框', async () => {
  const t = templates.find(t => t.id === '单页21')
  const source = new Uint8Array(await readFile(pub('templates/docx/单页21.docx')))
  const output = await fillDocx(t, { ...INFO, age: '26', sourceFaithful: true })
  async function document(bytes) {
    const zip = await readZip(bytes)
    return parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
  }
  const before = await document(source)
  const after = await document(output)
  const body = deepEls(after, 'w:body')[0]
  assert.equal(els(body, 'w:p').length, 1)
  assert.equal(deepEls(after, 'wp:anchor').length, deepEls(before, 'wp:anchor').length)
  const slot = i => textOf(t.slots[i].path.reduce((n, index) => els(n)[index], body))
  assert.equal(slot(0), INFO.intent)
  assert.equal(slot(4), '基本信息')
  assert.equal(slot(42), '年龄：26岁')
  assert.equal(slot(21), INFO.workRaw.split('\n')[0])
  assert.equal(slot(10), INFO.education)
  assert.equal(slot(22), INFO.selfEval)
  assert.equal(slot(3), '联系方式')
  assert.equal(slot(28), '教育/培训经历')
})

test('157 款模板：导出的主显示分支保留用户资料，联系方式和技能只填一次', async () => {
  const info = {
    name: '林小青', age: '26', intent: '后勤管理员', education: '青山学院', skills: '清扫技能',
    workRaw: '明月企业', projectsRaw: '星光项目', selfEval: '踏实细致',
    phone: '13812345678', email: 'test@example.com', sourceFaithful: true,
  }
  for (const template of templates) {
    const zip = await readZip(await fillDocx(template, info))
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    // Word displays Choice or Fallback, never both.
    for (const node of deepEls(root, 'mc:Fallback')) node.children = []
    const text = deepEls(root, 'w:t').map(textOf).join('') + deepEls(root, 'v:textpath').map(n => n.attrs.string).join('')
    for (const [key, value] of Object.entries(info)) {
      if (key === 'sourceFaithful') continue
      const field = key === 'age' ? '年龄：26岁' : value
      assert.ok(text.includes(field), template.id + ' 缺失 ' + key)
      if (['skills', 'phone', 'email', 'workRaw', 'projectsRaw', 'selfEval'].includes(key)) {
        assert.equal(text.split(field).length, 2, template.id + ' 重复填入 ' + key)
      }
    }
    assert.doesNotMatch(text, /王冰冰|籍贯：上海|中共党员|实习医生|性别：女|上海市浦东新区/, template.id)
  }
})

test('单页46、277：头像已清除，保留背景和模板所需的空段间距', async () => {
  for (const [id, photo, background] of [['单页46', 'image1.png', 'image2.jpeg'], ['单页277', 'image2.jpeg', 'image1.jpeg']]) {
    const t = templates.find(t => t.id === id)
    const orig = await readZip(new Uint8Array(await readFile(pub('templates/docx/' + id + '.docx'))))
    const zip = await readZip(await fillDocx(t, { ...INFO, sourceFaithful: true }))
    assert.deepEqual(await zip.get('word/media/' + background), await orig.get('word/media/' + background))
    assert.ok((await zip.get('word/media/' + photo)).length < 100)
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    const body = deepEls(root, 'w:body')[0]
    if (id === '单页277') assert.equal(els(body, 'w:p').length, 46)
    if (id === '单页46') assert.ok(textOf(body).includes('工作经历'))
  }
})
