// 语音能力：浏览器原生 ASR/TTS；安卓 App 通过 Capacitor Speech 插件使用系统语音识别与朗读。
const nativeSpeech = () => {
  if (typeof window === 'undefined') return null
  const capacitor = window.Capacitor
  if (!capacitor?.isNativePlatform?.()) return null
  const plugin = capacitor.Plugins?.Speech
  return plugin && typeof plugin.speak === 'function' && typeof plugin.startListening === 'function' ? plugin : null
}

const SpeechRecognitionImpl = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null

export const asrSupported = !!SpeechRecognitionImpl || !!nativeSpeech()
export const ttsSupported = (typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') || !!nativeSpeech()

const SPEECH_MESSAGES = {
  'not-allowed': '麦克风权限被拒绝。请检查浏览器或系统设置，也可以继续输入文字。',
  'service-not-allowed': '当前设备不允许语音识别。可以继续输入文字。',
  'audio-capture': '找不到可用的麦克风，或设备正在被占用。请检查设备，也可以继续输入文字。',
  'no-speech': '没有听清回答。请再试一次，或继续输入文字。',
  network: '语音识别服务暂时不可用。你可以检查网络，或继续输入文字。',
  unsupported: '此设备不支持语音识别，请继续输入文字。',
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

function nativeRecognizer(plugin, callbacks) {
  const { onResult, onEnd, onError, shouldContinue, onActivity } = callbacks
  const handles = []
  let finalText = ''
  let partialText = ''
  let stopped = false
  let settled = false
  let stopTimer
  let activity
  const setActivity = (value) => {
    if (settled || activity === value) return
    activity = value
    onActivity?.(value)
  }
  const removeHandles = () => {
    for (const handle of handles.splice(0)) {
      try { handle?.remove?.() } catch { /* ignore */ }
    }
  }
  const finish = (error) => {
    if (settled) return
    settled = true
    clearTimeout(stopTimer)
    removeHandles()
    try { plugin.cancelListening?.() } catch { /* ignore */ }
    if (error) onError?.(error, finalText)
    else onEnd?.(finalText)
  }
  const listen = (event, callback) => {
    try {
      Promise.resolve(plugin.addListener?.(event, callback)).then((handle) => {
        if (settled) { try { handle?.remove?.() } catch { /* ignore */ } }
        else handles.push(handle)
      }).catch(() => {})
    } catch { /* ignore */ }
  }
  listen('listening', () => { if (!stopped) setActivity('listening') })
  listen('speech', () => { if (!stopped) setActivity('speech') })
  listen('partialResult', (data) => {
    if (settled) return
    partialText = String(data?.text || '')
    if (!stopped && partialText && activity === 'connecting') setActivity('listening')
    onResult?.(finalText, partialText)
  })
  listen('finalResult', (data) => {
    if (settled) return
    const text = String(data?.text || '')
    if (text) finalText += text
    partialText = ''
    onResult?.(finalText, '')
  })
  listen('error', (data) => finish(String(data?.code || 'unknown')))
  listen('end', () => {
    if (settled) return
    if (stopped || !shouldContinue?.()) finish()
    else {
      // 系统识别在静音后会自动结束，继续收音。
      try { plugin.startListening() } catch { finish('unknown') }
    }
  })
  const start = () => {
    setActivity('connecting')
    Promise.resolve(plugin.startListening()).catch((error) => {
      const code = error?.code || error?.message || 'unknown'
      finish(['not-allowed', 'unsupported', 'audio-capture', 'network', 'no-speech'].includes(code) ? code : 'audio-capture')
    })
  }
  return {
    start,
    stop() {
      if (stopped || settled) return
      stopped = true
      setActivity('transcribing')
      stopTimer = setTimeout(() => finish('timeout'), 2500)
      try { plugin.stopListening?.() } catch { finish() }
    },
    abort() {
      settled = true
      clearTimeout(stopTimer)
      removeHandles()
      try { plugin.cancelListening?.() } catch { /* ignore */ }
    },
  }
}

export function createRecognizer(callbacks, Impl = SpeechRecognitionImpl, plugin = nativeSpeech()) {
  if (!Impl && plugin) return nativeRecognizer(plugin, callbacks)
  if (!Impl) return null
  const { onResult, onEnd, onError, shouldContinue, onActivity } = callbacks || {}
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

// 中文音色识别：不同平台（Windows Edge/Chrome、Android、iOS、macOS）命名不同，按名字/voiceURI 归类男女声。
const MALE_RE = /(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|yunhao|yunze|yunhao|yunjie|male|男|xiaoyu|云希|云扬|云健|云枫|云野|云泽|云皓|康康|晓宇)/i
const FEMALE_RE = /(huihui|xiaoxiao|xiaoyi|yaoyao|yunxia|xiaohan|xiaomeng|xiaomo|xiaoqiu|xiaorui|xiaoshuang|xiaoxuan|xiaoyan|xiaoyou|xiaozhen|tingting|ting-ting|meijia|sinji|lili|female|女|晓晓|晓伊|晓涵|晓梦|晓墨|晓秋|晓睿|晓双|晓萱|晓颜|晓悠|晓臻|慧慧|瑶瑶|云夏|婷婷|美佳|中文女声)/i
// 优先神经网络/自然声（Online/Natural/Neural/Premium/Enhanced），避开本地机械合成声
const NATURAL_RE = /online|natural|neural|premium|enhanced|siri/i
const ROBOTIC_RE = /espeak|compact|eSpeak|festival|pico/i
const isZhVoice = (v) => /^zh([-_](CN|Hans|SG))?/i.test(String(v.lang || '')) || /chinese|mandarin|中文|普通话/i.test(String(v.name || ''))
function pickChineseVoice(synthesis, role = 'interviewer', gender = 'female') {
  const voices = synthesis.getVoices() || []
  const zhCN = voices.filter((v) => /zh[-_](CN|Hans)/i.test(v.lang))
  const pool = zhCN.length ? zhCN : voices.filter(isZhVoice)
  if (!pool.length) return null
  const wantFemale = role === 'coach' || gender !== 'male'
  // 男声/女声各自评分：名字明确匹配 > 未被识别为异性 > 自然声加分 > 机械声减分
  const score = (v) => {
    const name = `${v.name || ''} ${v.voiceURI || ''}`
    const female = FEMALE_RE.test(name)
    const male = MALE_RE.test(name)
    let value = 0
    if (wantFemale) {
      if (female && !male) value += 10
      else if (male && !female) value -= 10
    } else {
      if (male && !female) value += 10
      else if (female && !male) value -= 10
    }
    if (NATURAL_RE.test(name)) value += 6
    if (ROBOTIC_RE.test(name)) value -= 8
    if (/zh[-_]CN/i.test(v.lang || '')) value += 2
    if (v.default) value += 1
    return value
  }
  return [...pool].sort((a, b) => score(b) - score(a))[0] || null
}

// 面试官语气参数：女声清亮自然、男声沉稳；教练更柔和；不同难度有轻微语气差异，避免机械平调。
export function voiceProsody(role = 'interviewer', gender = 'female', tier = 2, rate = 1) {
  const base = Math.max(.5, Math.min(2, rate))
  if (role === 'coach') return { rate: Math.max(.5, Math.min(2, base * 0.96)), pitch: 1.06, volume: 1 }
  const male = gender === 'male'
  const pitch = male ? 0.88 : 1.08
  const pace = male ? 0.94 : 1.0
  const tierFactor = tier >= 4 ? 0.95 : tier === 3 ? 0.97 : tier === 1 ? 1.03 : 1
  return { rate: Math.max(.5, Math.min(2, base * pace * tierFactor)), pitch, volume: 1 }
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
        if (voice) { utterance.voice = voice; utterance.voiceURI = voice.voiceURI; utterance.name = voice.name }
        const prosody = voiceProsody(role, gender, tier, rate)
        utterance.lang = 'zh-CN'
        utterance.volume = Math.max(0, Math.min(1, volume))
        utterance.rate = prosody.rate
        utterance.pitch = prosody.pitch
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

// 安卓原生 TTS：通过 Speech 插件朗读，事件回调驱动播放状态。
export function createNativeSpeechPlayer(plugin, timers = globalThis) {
  let current = null
  let counter = 0
  let handles = []
  const removeHandles = () => {
    for (const handle of handles.splice(0)) {
      try { handle?.remove?.() } catch { /* ignore */ }
    }
  }
  const stop = (reason = 'stopped') => {
    if (!current) return
    current.finish(reason)
    try { plugin.stopSpeaking?.() } catch { /* ignore */ }
  }
  const listen = (event, callback) => {
    try {
      Promise.resolve(plugin.addListener?.(event, callback)).then((handle) => {
        if (!current) { try { handle?.remove?.() } catch { /* ignore */ } }
        else handles.push(handle)
      }).catch(() => {})
    } catch { /* ignore */ }
  }
  const play = (text, { role = 'interviewer', tier = 2, gender = 'female', enabled = true, rate = 1, volume = 1, onActivity } = {}) => {
    if (!enabled || !text || volume === 0) return Promise.resolve('skipped')
    if (!plugin) return Promise.resolve('unavailable')
    const prosody = voiceProsody(role, gender, tier, rate)
    stop()
    removeHandles()
    return new Promise((resolve) => {
      const utteranceId = `oc-${Date.now()}-${++counter}`
      let startTimer, endTimer
      const timedOut = () => { if (current === playback) stop('unavailable') }
      const playback = { finish: (result) => {
        if (current !== playback) return
        current = null
        timers.clearTimeout(startTimer)
        timers.clearTimeout(endTimer)
        removeHandles()
        onActivity?.('idle')
        resolve(result)
      } }
      current = playback
      listen('speakStart', (data) => {
        if (current !== playback || data?.utteranceId !== utteranceId) return
        timers.clearTimeout(startTimer)
        // 真正开始朗读后再启动看门狗：长文本按字数估算最长时间，防止系统漏发 speakDone 时状态卡住。
        const spokenRate = Math.max(.5, prosody.rate)
        endTimer = timers.setTimeout(timedOut, Math.min(90_000, text.length * 420 / spokenRate + 12_000))
        onActivity?.('playing')
      })
      listen('speakDone', (data) => { if (current === playback && data?.utteranceId === utteranceId) playback.finish('ended') })
      listen('speakError', (data) => { if (current === playback && data?.utteranceId === utteranceId) playback.finish('unavailable') })
      // 首次朗读时安卓系统 TTS 引擎冷启动可能要几秒，等待开始的时间留足，避免第一题被误判为不可用而取消。
      startTimer = timers.setTimeout(timedOut, 15000)
      endTimer = null
      onActivity?.('starting')
      try {
        Promise.resolve(plugin.speak({
          text,
          utteranceId,
          rate: prosody.rate,
          pitch: prosody.pitch,
          volume: Math.max(0, Math.min(1, volume)),
          gender: gender === 'male' ? 'male' : 'female',
        })).catch(() => playback.finish('unavailable'))
      } catch { playback.finish('unavailable') }
    })
  }
  return { play, stop }
}

const nativePlugin = nativeSpeech()
const player = nativePlugin
  ? createNativeSpeechPlayer(nativePlugin)
  : createSpeechPlayer(ttsSupported ? window.speechSynthesis : null, ttsSupported ? window.SpeechSynthesisUtterance : null)
export const cancelSpeech = () => player.stop()
export const speak = (text, options) => player.play(text, options)
export const getInterviewerVoice = (gender = 'female') => (nativePlugin ? { name: 'native' } : ttsSupported ? pickChineseVoice(window.speechSynthesis, 'interviewer', gender) : null)
export { pickChineseVoice }
export const isSpeaking = () => (nativePlugin ? false : ttsSupported && window.speechSynthesis.speaking)
