import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRecognizer, createSpeechPlayer, mergeSpeechDraft, speechErrorMessage } from '../src/lib/speech.js'

function fakeRecognizer(callbacks) {
  let recognizer
  class Recognition {
    constructor() { recognizer = this }
    start() { this.starts = (this.starts || 0) + 1 }
    stop() { this.onend() }
    abort() { this.onend() }
  }
  const controls = createRecognizer(callbacks, Recognition)
  const result = (transcript, isFinal = true) => recognizer.onresult({
    resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })],
  })
  return { controls, recognizer, result }
}

test('stopping speech moves final text into an existing editable draft only once', () => {
  let draft = '我负责首屏加载。'
  const { controls, recognizer, result } = fakeRecognizer({ onEnd: (text) => { draft = mergeSpeechDraft(draft, text) } })
  controls.start()
  result('使用按需加载。')
  controls.stop()
  recognizer.onend()
  assert.equal(draft, '我负责首屏加载。\n使用按需加载。')
})

test('permission, silence and device errors have different recovery text and do not fire onEnd', () => {
  const results = []
  const { controls, recognizer, result } = fakeRecognizer({
    onError: (code, final) => results.push({ code, final }), onEnd: () => results.push('unexpected end'),
    shouldContinue: () => true,
  })
  controls.start()
  result('已有草稿。')
  recognizer.onerror({ error: 'not-allowed' })
  recognizer.onend()
  assert.deepEqual(results, [{ code: 'not-allowed', final: '已有草稿。' }])
  assert.match(speechErrorMessage('not-allowed'), /权限/)
  assert.match(speechErrorMessage('no-speech'), /没.*听清/)
  assert.match(speechErrorMessage('audio-capture'), /麦克风/)
  assert.match(speechErrorMessage('network'), /联网|网络/)
})

test('property: no sequence of late recognition events can settle an aborted attempt', () => {
  const events = ['result', 'error', 'audio', 'speech', 'end']
  const call = () => assert.fail('callback after abort')
  for (const first of events) for (const second of events) for (const third of events) {
    const { controls, recognizer, result } = fakeRecognizer({ onResult: call, onError: call, onEnd: call })
    const late = {
      result: () => result('过期语音'), error: () => recognizer.onerror({ error: 'aborted' }),
      audio: recognizer.onaudiostart, speech: recognizer.onspeechstart, end: recognizer.onend,
    }
    controls.start()
    controls.abort()
    for (const event of [first, second, third]) late[event]()
  }
})

test('microphone activity follows audio events and does not revert once transcribing', () => {
  const states = []
  const { controls, recognizer } = fakeRecognizer({ onActivity: (state) => states.push(state) })
  recognizer.stop = () => {}
  controls.start()
  recognizer.onaudiostart()
  recognizer.onsoundstart()
  recognizer.onspeechstart()
  controls.stop()
  recognizer.onsoundend()
  recognizer.onend()
  assert.deepEqual(states, ['connecting', 'listening', 'sound', 'speech', 'transcribing'])
})

function fakeSpeechPlayer() {
  const utterances = []
  let cancels = 0
  const synthesis = { speak: (value) => utterances.push(value), cancel: () => cancels++, getVoices: () => [] }
  const pending = new Map()
  let nextId = 0
  const timers = { setTimeout: (fn) => { pending.set(++nextId, fn); return nextId }, clearTimeout: (id) => pending.delete(id) }
  const player = createSpeechPlayer(synthesis, class { constructor(text) { this.text = text } }, timers)
  return { player, utterances, pending, getCancels: () => cancels }
}

test('stopping an utterance settles immediately; late native callbacks and timers never stop a newer utterance', async () => {
  const { player, utterances, pending, getCancels } = fakeSpeechPlayer()
  const states = []
  const first = player.play('第一题', { onActivity: (state) => states.push(state) })
  const stale = [...pending.values()]
  const lateEnd = utterances[0].onend
  player.stop()
  assert.equal(await first, 'stopped')
  assert.equal(pending.size, 0)
  const second = player.play('下一题', { rate: 1.25, volume: .35, onActivity: (state) => states.push(state) })
  lateEnd()
  stale.forEach((run) => run())
  assert.equal(getCancels(), 1)
  assert.equal(utterances[1].volume, .35)
  assert.ok(Math.abs(utterances[1].rate - 1.25) < 1e-6)
  utterances[1].onstart()
  utterances[1].onend()
  assert.equal(await second, 'ended')
  assert.deepEqual(states, ['starting', 'idle', 'starting', 'playing', 'idle'])
  assert.equal(pending.size, 0)
})

test('property: event sequences from a superseded utterance cannot change the active one', async () => {
  const events = ['onstart', 'onend', 'onerror', 'onboundary', 'timeout']
  for (const first of events) for (const second of events) {
    const { player, utterances, pending, getCancels } = fakeSpeechPlayer()
    const old = player.play('旧题')
    const timers = [...pending.values()]
    const callbacks = Object.fromEntries(events.slice(0, -1).map((name) => [name, utterances[0][name]]))
    const boundaries = []
    const current = player.play('新题', { onBoundary: (index) => boundaries.push(index) })
    assert.equal(await old, 'stopped')
    for (const name of [first, second]) {
      if (name === 'timeout') timers.forEach((callback) => callback())
      else callbacks[name]({ charIndex: 99 })
    }
    assert.equal(getCancels(), 1)
    utterances[1].onstart()
    utterances[1].onboundary({ charIndex: 1 })
    utterances[1].onend()
    assert.equal(await current, 'ended')
    assert.deepEqual(boundaries, [1])
    assert.equal(pending.size, 0)
  }
})

test('missing browser speech or a failure to start allows immediate text fallback', async () => {
  assert.equal(await createSpeechPlayer(null, null).play('一题'), 'unavailable')
  const { player, utterances, pending } = fakeSpeechPlayer()
  assert.equal(await player.play('一题', { enabled: false }), 'skipped')
  assert.equal(await player.play('一题', { volume: 0 }), 'skipped')
  assert.equal(utterances.length, 0)
  const next = player.play('一题')
  pending.values().next().value()
  assert.equal(await next, 'unavailable')
  assert.equal(pending.size, 0)
})
