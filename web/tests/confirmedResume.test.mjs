import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import templates from '../src/templates/index.json' with { type: 'json' }
import { applyConfirmedResumeSuggestion, confirmedResumeTargets, confirmedSuggestionQuote, interviewResumeOrigin, prefillConfirmedResume } from '../src/lib/confirmedResume.js'
import { fillDocx } from '../src/lib/docxFill.js'
import { buildSections } from '../src/lib/resumeOptimize.js'
import { buildResumeText } from '../src/lib/resumeAgent.js'
import { readZip } from '../src/lib/zip.js'

test('prefills only source-backed fields, without turning a parser guess into a fact', () => {
  const source = '样例人\n求职意向：测试工程师\n专业技能\n熟悉测试设计\n\n项目经历\n表格工具\n验证筛选条件\n\n另一个项目\n写了单元测试\n荣誉奖项\n样例荣誉'
  assert.deepEqual(prefillConfirmedResume({ rawText: source, name: '样例人', education: '未在原文的学校', skills: ['想象的技能'] }), {
    sourceFaithful: true,
    name: '样例人',
    intent: '测试工程师',
    skills: '熟悉测试设计',
    projectsRaw: '表格工具\n验证筛选条件\n\n另一个项目\n写了单元测试',
  })
})

test('rejects rewritten quotes and adds a confirmed excerpt unchanged without totals', () => {
  const original = Object.freeze({ selfEval: '关注代码可读性', projectsRaw: '表格工具', skills: '' })
  const sourceText = '我在  2 个场景写了测试，另外复核了 3 条用例。'
  const quote = '我在  2 个场景写了测试'
  assert.equal(confirmedSuggestionQuote({ quote: '我在 2 个场景写了测试', sourceText }), '')
  assert.equal(applyConfirmedResumeSuggestion(original, { quote: '写了 5 条测试', sourceText }), original)
  const updated = applyConfirmedResumeSuggestion(original, { quote, sourceText })
  assert.equal(updated.selfEval, `关注代码可读性\n${quote}`)
  assert.equal(original.selfEval, '关注代码可读性')
  assert.equal(applyConfirmedResumeSuggestion(updated, { quote, sourceText }), updated)
  const rendered = buildSections(updated)
  assert.deepEqual(rendered.skills, [])
  assert.deepEqual(rendered.projects, [{ title: '表格工具', bullets: [] }])
  assert.deepEqual(rendered.selfEval, ['关注代码可读性', quote])
  assert.ok(buildResumeText(updated).includes(quote))
})

test('confirmation edits only the selected experience while preserving other entries', () => {
  const base = Object.freeze({ projectsRaw: '商品列表\n维护组件\n\n订单表单\n编写测试', selfEval: '关注可读性' })
  const quote = '我核对了 8 种输入边界。'
  const suggestion = { quote, sourceText: quote }
  assert.deepEqual(confirmedResumeTargets(base).map(({ id }) => id), ['projectsRaw:0', 'projectsRaw:1', 'selfEval'])
  const updated = applyConfirmedResumeSuggestion(base, suggestion, 'projectsRaw:1')
  assert.equal(updated.projectsRaw, `${base.projectsRaw}\n${quote}`)
  assert.equal(updated.selfEval, base.selfEval)
  assert.equal(applyConfirmedResumeSuggestion(updated, suggestion, 'projectsRaw:1'), updated)
  assert.equal(applyConfirmedResumeSuggestion(base, suggestion, 'projectsRaw:2'), base)
})

test('Word export retains literal confirmed evidence rather than scrubbing its figures', async () => {
  const quote = '记录保留了  1300000000000 个样本。'
  const info = applyConfirmedResumeSuggestion({ name: '样例人', education: '样例课程' }, { quote, sourceText: quote })
  const template = templates.find(({ id }) => id === '单页44')
  const fetchAsset = async (url) => ({ ok: true, arrayBuffer: () => readFile(new URL(`../public${url}`, import.meta.url)) })
  const zip = await readZip(await fillDocx(template, info, undefined, fetchAsset))
  const documentXml = new TextDecoder().decode(await zip.get('word/document.xml'))
  assert.ok(documentXml.includes(quote))
  assert.ok(!documentXml.includes('具备岗位所需的专业技能'))
  assert.ok(!documentXml.includes('王冰冰'))
})

test('interview origin excludes photos and retains the editable snapshot reference', () => {
  assert.deepEqual(interviewResumeOrigin({ projectsRaw: '表格工具', photoData: 'image', photoMime: 'image/png' }, { resumeId: 'version-one', templateId: 'template-one' }), {
    info: { projectsRaw: '表格工具' }, resumeId: 'version-one', templateId: 'template-one',
  })
})
