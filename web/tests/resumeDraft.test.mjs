import test from 'node:test'
import assert from 'node:assert/strict'
import { clearResumeDraft, hasResumeDraft, readResumeDraft, RESUME_DRAFT_KEY, saveResumeDraft } from '../src/lib/resumeDraft.js'
import { RESUME_INTAKE_TEMPLATE } from '../src/lib/resumeAgent.js'

const now = 1_800_000_000_000
const photoData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/atMfrcAAAAASUVORK5CYII='
const base = {
  info: { name: '本机测试', intent: '软件工程师', phone: '13800000000', photoData, photoMime: 'image/png' },
  step: 5,
  input: '未提交的项目职责\n保留换行',
  editInput: '没有发送的修改要求',
  phase: 'edit',
  templateId: '单页44',
  groundedDraft: true,
}

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('本机草稿恢复原文、未提交输入、步骤、模板及复盘来源模式，不包含会话或导出产物', () => {
  const storage = memoryStorage()
  const snapshot = { ...base, info: { ...base.info, apiKey: 'not-a-real-key', sourceFaithful: true }, layout: { pdf: 'do not store' }, editMessages: ['do not store'] }
  assert.deepEqual(saveResumeDraft(snapshot, storage, now), { status: 'saved', savedAt: now })
  assert.deepEqual(readResumeDraft(storage), { draft: { ...base, savedAt: now } })
  const raw = storage.getItem(RESUME_DRAFT_KEY)
  assert.doesNotMatch(raw, /apiKey|sourceFaithful|layout|editMessages|do not store/)
})

test('只输入尚未确认的内容也算草稿，空白表单不会自动创建草稿', () => {
  const storage = memoryStorage()
  const blank = { info: {}, phase: 'chat', step: 0, input: '  ' }
  assert.equal(hasResumeDraft(blank), false)
  assert.equal(saveResumeDraft(blank, storage, now).status, 'unavailable')
  assert.deepEqual(readResumeDraft(storage), { draft: null })
  saveResumeDraft({ ...blank, input: ' 尚未点击继续 ' }, storage, now)
  assert.equal(readResumeDraft(storage).draft.input, ' 尚未点击继续 ')
})

test('一次填写流程可恢复照片选择与整理阶段，空白模板不覆盖草稿', () => {
  const storage = memoryStorage()
  assert.equal(hasResumeDraft({ input: RESUME_INTAKE_TEMPLATE }), false)
  for (const phase of ['photo-choice', 'photo-file', 'polish']) {
    const info = { name: '示例稿', age: '23', intent: '测试岗位', photoData, photoMime: 'image/png' }
    const snapshot = { info, phase, input: '', templateId: null, groundedDraft: false }
    assert.equal(saveResumeDraft(snapshot, storage, now).status, 'saved')
    const { draft } = readResumeDraft(storage)
    assert.equal(draft.phase, phase)
    assert.deepEqual(draft.info, info)
    assert.equal(draft.templateId, null)
  }
})

test('无效版本、损坏草稿和不可用存储都不会被当成恢复成功', () => {
  const storage = memoryStorage()
  for (const raw of ['{', JSON.stringify({ ...base, version: 2, savedAt: now }), JSON.stringify({ ...base, phase: 'history', version: 1, savedAt: now })]) {
    storage.setItem(RESUME_DRAFT_KEY, raw)
    assert.deepEqual(readResumeDraft(storage), { draft: null, status: 'invalid' })
    assert.equal(storage.getItem(RESUME_DRAFT_KEY), raw)
  }
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  assert.deepEqual(readResumeDraft(blocked), { draft: null, status: 'unavailable' })
  assert.equal(saveResumeDraft(base, blocked, now).status, 'unavailable')
  assert.equal(clearResumeDraft(blocked), false)
})

test('头像触发配额时仅保存文字；直接清除草稿不动历史简历与模板偏好', () => {
  const storage = memoryStorage()
  const historical = 'offer-catcher-resumes-local'
  storage.setItem(historical, '["原历史"]')
  const write = storage.setItem
  storage.setItem = (key, value) => {
    if (value.includes(photoData)) throw new Error('quota')
    write(key, value)
  }
  assert.deepEqual(saveResumeDraft(base, storage, now), { status: 'text-only', savedAt: now })
  const { draft } = readResumeDraft(storage)
  assert.equal(draft.photoOmitted, true)
  assert.equal(draft.info.photoData, undefined)
  assert.equal(draft.info.name, base.info.name)
  assert.equal(draft.input, base.input)
  assert.equal(clearResumeDraft(storage), true)
  assert.deepEqual(readResumeDraft(storage), { draft: null })
  assert.equal(storage.getItem(historical), '["原历史"]')
})

test('草稿字段超限不覆盖上一个有效记录，失效模板回到挑选阶段', () => {
  const storage = memoryStorage()
  saveResumeDraft({ ...base, templateId: 'removed-template' }, storage, now)
  const { draft } = readResumeDraft(storage)
  assert.equal(draft.phase, 'template')
  assert.equal(draft.templateId, null)
  assert.equal(saveResumeDraft({ ...base, input: 'x'.repeat(128_001) }, storage, now + 1).status, 'unavailable')
  assert.deepEqual(readResumeDraft(storage), { draft })
})
