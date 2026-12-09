// 浏览器原生语音能力：ASR（SpeechRecognition）与 TTS（speechSynthesis）
const SpeechRecognitionImpl = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null

export const asrSupported = !!SpeechRecognitionImpl
export const ttsSupported = typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function'

const SPEECH_MESSAGES = {
  'not-allowed': '麦克风权限被拒绝。请检查浏览器或系统设置，也可以继续输入文字。',
  'service-not-allowed': '当前设备不允许语音识别。可以继续输入文字。',
  'audio-capture': '找不到可用的麦克风，或设备正在被占用。请检查设备，也可以继续输入文字。',
  'no-speech': '没有听清回答。请再试一次，或继续输入文字。',
  network: '语音识别服务暂时不可用。你可以检查网络，或继续输入文字。',
  unsupported: '此浏览器不支持语音识别，请继续输入文字。',
  timeout: '语音识别未及时完成。你可以重试，或继续输入文字。',
}

export function speechErrorMessage(code) {
  return SPEECH_MESSAGES[code] || '暂时无法完成语音识别。你可以重试，或继续输入文字。'
}

export function mergeSpeechDraft(draft, transcript) {
  const addition = (transcript || '').trim()
  if (!addition) return draft
  return draft.trim() ? `${draft.trimEnd()}\n${addition}` : addition
}

export function createRecognizer({ onResult, onEnd, onError, shouldContinue, onActivity }, Impl = SpeechRecognitionImpl) {
  if (!Impl) return null
  const recognition = new Impl()
  recognition.lang = 'zh-CN'
  recognition.continuous = true
  recognition.interimResults = true
  let finalText = ''
  let stopped = false
  let settled = false
  let stopTimer
  let activity
  const setActivity = (value) => {
    if (settled || activity === value) return
    activity = value
    onActivity?.(value)
  }
  const start = () => {
    setActivity('connecting')
    recognition.start()
  }
  recognition.onaudiostart = () => { if (!stopped) setActivity('listening') }
  recognition.onsoundstart = () => { if (!stopped && activity !== 'speech') setActivity('sound') }
  recognition.onspeechstart = () => { if (!stopped) setActivity('speech') }
  recognition.onspeechend = () => { if (!stopped && activity === 'speech') setActivity('sound') }
  recognition.onsoundend = () => { if (!stopped) setActivity('listening') }
  recognition.onaudioend = () => { if (!stopped) setActivity('connecting') }

  const finish = (error) => {
    if (settled) return
    settled = true
    clearTimeout(stopTimer)
    if (error) onError?.(error, finalText)
    else onEnd?.(finalText)
  }
  recognition.onresult = (event) => {
    if (settled) return
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i]
      if (result.isFinal) finalText += result[0].transcript
      else interim += result[0].transcript
    }
    if (!stopped && (finalText || interim) && activity === 'connecting') setActivity('listening')
    onResult?.(finalText, interim)
  }
  recognition.onerror = (event) => finish(event.error || 'unknown')
  recognition.onend = () => {
    if (settled) return
    if (stopped || !shouldContinue?.()) finish()
    else {
      try { start() } catch { finish('unknown') }
    }
  }

  return {
    start,
    stop() {
      if (stopped || settled) return
      stopped = true
      setActivity('transcribing')
      stopTimer = setTimeout(() => {
        finish('timeout')
        try { recognition.abort() } catch { /* The browser may already have closed it. */ }
      }, 2500)
      try { recognition.stop() } catch { finish() }
    },
    abort() {
      settled = true
      clearTimeout(stopTimer)
      try { recognition.abort() } catch { /* The browser may already have closed it. */ }
    },
  }
}

const MALE_RE = /(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|male|男)/i
const FEMALE_RE = /(huihui|xiaoxiao|yaoyao|xiaoyi|yunxia|female|女)/i
// 优先神经网络自然声（Online/Natural），避免本地合成声的机器感
const NATURAL_RE = /online|natural/i
function pickChineseVoice(synthesis, role, gender) {
  const voices = synthesis.getVoices()
  const zhCN = voices.filter((v) => /zh[-_]CN/i.test(v.lang))
  const pool = zhCN.length ? zhCN : voices.filter((v) => /^zh/i.test(v.lang))
  const wantFemale = role === 'coach' || gender === 'female'
  const match = (v) => wantFemale
    ? (FEMALE_RE.test(v.name) || !MALE_RE.test(v.name))
    : (MALE_RE.test(v.name) && !FEMALE_RE.test(v.name))
  const candidates = pool.filter(match)
  return candidates.find((v) => NATURAL_RE.test(v.name)) || candidates[0]
    || pool.find((v) => NATURAL_RE.test(v.name)) || pool[0] || null
}

export function createSpeechPlayer(synthesis, Utterance, timers = globalThis) {
  let current = null
  const stop = (reason = 'stopped') => {
    if (!current) return
    current.finish(reason)
    try { synthesis.cancel() } catch { /* The page may no longer own an audio output. */ }
  }

  const play = (text, { role = 'interviewer', tier = 2, gender = 'female', enabled = true, rate = 1, volume = 1, onActivity, onBoundary } = {}) => {
    if (!enabled || !text || volume === 0) return Promise.resolve('skipped')
    if (!synthesis || !Utterance) return Promise.resolve('unavailable')
    stop()
    return new Promise((resolve) => {
      let utterance
      try {
        utterance = new Utterance(text)
        const voice = pickChineseVoice(synthesis, role, gender)
        if (voice) utterance.voice = voice
        utterance.lang = 'zh-CN'
        utterance.volume = Math.max(0, Math.min(1, volume))
        utterance.rate = Math.max(.5, Math.min(2, rate * (role === 'coach' ? .98 : 1)))
        utterance.pitch = role === 'coach' ? 1.05 : gender === 'female' ? 1.0 : 0.95
      } catch {
        resolve('unavailable')
        return
      }
      let startTimer, endTimer
      const playback = { finish: (result) => {
        if (current !== playback) return
        current = null
        timers.clearTimeout(startTimer)
        timers.clearTimeout(endTimer)
        utterance.onstart = null
        utterance.onend = null
        utterance.onerror = null
        utterance.onboundary = null
        onActivity?.('idle')
        resolve(result)
      } }
      current = playback
      utterance.onstart = () => {
        if (current !== playback) return
        timers.clearTimeout(startTimer)
        onActivity?.('playing')
      }
      utterance.onboundary = (event) => {
        if (current === playback) onBoundary?.(event.charIndex ?? 0)
      }
      utterance.onend = () => playback.finish('ended')
      utterance.onerror = () => playback.finish('unavailable')
      const timedOut = () => { if (current === playback) stop('unavailable') }
      startTimer = timers.setTimeout(timedOut, 3200)
      endTimer = timers.setTimeout(timedOut, Math.min(45_000, text.length * 350 / utterance.rate + 5000))
      onActivity?.('starting')
      try { synthesis.speak(utterance) } catch { playback.finish('unavailable') }
    })
  }
  return { play, stop }
}

const player = createSpeechPlayer(ttsSupported ? window.speechSynthesis : null, ttsSupported ? window.SpeechSynthesisUtterance : null)
export const cancelSpeech = () => player.stop()
export const speak = (text, options) => player.play(text, options)
export const getInterviewerVoice = () => ttsSupported ? pickChineseVoice(window.speechSynthesis, 'interviewer') : null
export const isSpeaking = () => ttsSupported && window.speechSynthesis.speaking
