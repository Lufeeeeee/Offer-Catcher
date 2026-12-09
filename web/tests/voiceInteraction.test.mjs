import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { microphoneLevel, startMicrophoneCheck } from '../src/lib/microphoneCheck.js'
import { formatRecordingTime, loadVoicePreferences, normalizeVoicePreferences, saveVoicePreferences } from '../src/lib/voicePreferences.js'

test('voice preferences are bounded and persist separately from session data', () => {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) }
  assert.deepEqual(loadVoicePreferences(storage), { autoRead: true, rate: 1, volume: 1 })
  saveVoicePreferences({ autoRead: false, rate: 1.2, volume: .7 }, storage)
  assert.deepEqual(loadVoicePreferences(storage), { autoRead: false, rate: 1.2, volume: .7 })
  assert.deepEqual(normalizeVoicePreferences({ rate: 99, volume: -3 }), { autoRead: true, rate: 1.5, volume: 0 })
})

test('recording timers display minutes rather than seconds beyond 59', () => {
  assert.equal(formatRecordingTime(9), '00:09')
  assert.equal(formatRecordingTime(60), '01:00')
  assert.equal(formatRecordingTime(125.8), '02:05')
})

function audioFixture(sampleValue) {
  let closed = 0
  let stopped = 0
  class Context {
    resume() { return Promise.resolve() }
    close() { closed++; return Promise.resolve() }
    createMediaStreamSource() { return { connect() {} } }
    createAnalyser() { return { getFloatTimeDomainData: (samples) => samples.fill(sampleValue) } }
  }
  const stream = { getTracks: () => [{ stop: () => stopped++ }] }
  return { Context, stream, getReleased: () => ({ closed, stopped }) }
}

test('mic test measures input, opens no recorder, and releases its stream at completion', async () => {
  assert.equal(microphoneLevel(new Float32Array(1024)), 0)
  assert.equal(microphoneLevel([.5, -.5]), 100)
  const { Context, stream, getReleased } = audioFixture(.05)
  const updates = []
  await new Promise((resolve) => startMicrophoneCheck((state) => {
    updates.push(state)
    if (state.status === 'done') resolve()
  }, { Context, mediaDevices: { async getUserMedia(constraints) { assert.deepEqual(constraints, { audio: true, video: false }); return stream } }, duration: 10 }))
  assert.deepEqual(updates, [{ status: 'requesting' }, { status: 'running', level: 25, heard: true }, { status: 'done', heard: true }])
  assert.deepEqual(getReleased(), { closed: 1, stopped: 1 })
})

test('cancelling a pending permission request releases the eventual track without publishing an old state', async () => {
  const { Context, stream, getReleased } = audioFixture(.2)
  let grant
  const permitted = new Promise((resolve) => { grant = resolve })
  const updates = []
  const stop = startMicrophoneCheck((state) => updates.push(state), { Context, mediaDevices: { getUserMedia: () => permitted } })
  stop()
  grant(stream)
  await setImmediate()
  assert.deepEqual(updates, [{ status: 'requesting' }])
  assert.deepEqual(getReleased(), { closed: 1, stopped: 1 })
})
