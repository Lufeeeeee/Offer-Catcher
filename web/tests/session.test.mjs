import test from 'node:test'
import assert from 'node:assert/strict'
import { clearSession, loadSession, saveSession } from '../src/lib/session.js'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const valid = {
  v: 1,
  stage: 'interview',
  summary: { name: '候选人', education: '技工学校', skills: [], projects: [], work: [], targetRole: '文员', rawText: '…' },
  rounds: [{ q: '问题1', a: '回答1', tier: 1, quality: { score: 60 } }],
  asked: ['问题1'],
  currentQ: '问题1',
  messages: [],
  tier: 1,
  answerCount: 1,
  satisfaction: 62,
  lockedSettings: { companyMode: 'general', company: '', role: '文员', difficulty: 'auto' },
}

test('会话快照：合法往返恢复，非法/缺字段返回 null', () => {
  clearSession()
  assert.equal(loadSession(), null)
  saveSession(valid)
  const loaded = loadSession()
  assert.equal(loaded.stage, 'interview')
  assert.equal(loaded.rounds.length, 1)
  assert.equal(loaded.currentQ, '问题1')

  saveSession({ ...valid, v: 2 })
  assert.equal(loadSession(), null, '版本不符应拒绝')
  saveSession({ ...valid, stage: 'upload' })
  assert.equal(loadSession(), null, 'upload 不可恢复')
  saveSession({ ...valid, summary: null })
  assert.equal(loadSession(), null, '缺简历应拒绝')
  saveSession({ ...valid, rounds: 'not-array' })
  assert.equal(loadSession(), null, 'rounds 非数组应拒绝')
})

test('clearSession 清除快照', () => {
  saveSession(valid)
  assert.ok(loadSession())
  clearSession()
  assert.equal(loadSession(), null)
})