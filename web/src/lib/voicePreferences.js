const KEY = 'offer-catcher-voice-preferences-v1'

const bounded = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

export function normalizeVoicePreferences(value) {
  return {
    autoRead: value?.autoRead !== false,
    rate: bounded(value?.rate, 0.75, 1.5, 1),
    volume: bounded(value?.volume, 0, 1, 1),
  }
}

export function loadVoicePreferences(storage) {
  try {
    return normalizeVoicePreferences(JSON.parse((storage ?? globalThis.localStorage).getItem(KEY)))
  } catch {
    return normalizeVoicePreferences()
  }
}

export function saveVoicePreferences(value, storage) {
  try { (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify(normalizeVoicePreferences(value))) }
  catch { /* A browser can disable storage while still allowing playback. */ }
}

export function formatRecordingTime(seconds) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
