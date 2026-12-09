import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import templates from '../src/templates/index.json' with { type: 'json' }
import { fillDocx } from '../src/lib/docxFill.js'
import { readZip } from '../src/lib/zip.js'
import { parseXml, deepEls, els, textOf } from '../scripts/xmlmini.mjs'

// Node 环境 stub fetch：从 public/ 读原始 docx 与占位图
const pub = (p) => fileURLToPath(new URL('../public/' + String(p).replace(/^\/+/, ''), import.meta.url))
global.fetch = async (url) => {
  const buf = await readFile(pub(url))
  return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
}

const INFO = {
  name: '林然',
  intent: '软件开发',
  education: '福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026',
  skills: 'React、TypeScript、Node.js',
  projectsRaw: '高并发订单系统 · 核心开发\n负责订单接口稳定性设计，通过 Redis 实现分布式限流。\n\n活动报名平台 · 前端负责人\n使用 React 重构报名页面，首屏加载从 3.2s 优化到 1.1s。',
  workRaw: '某互联网公司 · 软件开发实习生\n负责表格与表单组件的性能优化与单元测试。',
  selfEval: '关注工程效率与用户体验。',
}

test('157 款 Word 模板均保留用户填写的求职意向', async () => {
  const info = { ...INFO, intent: '后端开发工程师', sourceFaithful: true }
  assert.equal(templates.length, 157)
  const oldRoles = new Map([
    ['单页172', '市场推广专员相关实习岗位'], ['单页190', '产品经理、运营专员岗位'], ['单页70', 'UI设计师'],
  ])
  for (const template of templates) {
    const zip = await readZip(await fillDocx(template, info))
    const root = parseXml(new TextDecoder().decode(await zip.get('word/document.xml')))
    const text = deepEls(root, 'w:t').map(textOf).join('')
    assert.ok(text.includes(info.intent), `${template.id} 未保留求职意向`)
    const oldRole = oldRoles.get(template.id)
    if (oldRole) assert.ok(!text.includes(oldRole), `${template.id} 仍保留样张岗位`)
    if (template.id === '单页44') {
      assert.ok(text.includes(`求职意向：${info.intent}`))
      assert.ok(text.includes(info.education.split(' · ')[0]))
    }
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

test('不上传头像时，Word 清空样张头像且保留其定位', async () => {
  const t = templates.find(({ id }) => id === '单页44')
  const rendered = await readZip(await fillDocx(t, INFO))
  const image = await rendered.get('word/media/image1.png')
  assert.equal(new DataView(image.buffer, image.byteOffset).getUint32(16), 1)
  assert.equal(new DataView(image.buffer, image.byteOffset).getUint32(20), 1)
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
