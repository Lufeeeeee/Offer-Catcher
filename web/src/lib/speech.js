// 浏览器原生语音能力：ASR（SpeechRecognition）与 TTS（speechSynthesis）
const SpeechRecognitionImpl = typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : null

export const asrSupported = !!SpeechRecognitionImpl
export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

// 创建识别器；shouldContinue() 为 true 时浏览器自动停止后会续听
export function createRecognizer({ onResult, onEnd, onError, shouldContinue }) {
  if (!SpeechRecognitionImpl) return null
  const recognition = new SpeechRecognitionImpl()
  recognition.lang = 'zh-CN'
  recognition.continuous = true
  recognition.interimResults = true
  let finalText = ''
  let stopped = false

  recognition.onresult = (event) => {
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i]
      if (result.isFinal) finalText += result[0].transcript
      else interim += result[0].transcript
    }
    onResult?.(finalText, interim)
  }
  recognition.onerror = (event) => {
    if (event.error === 'no-speech') return
    onError?.(event.error)
  }
  recognition.onend = () => {
    if (stopped) {
      onEnd?.(finalText)
      return
    }
    if (shouldContinue?.()) {
      try { recognition.start() } catch { onEnd?.(finalText) }
    } else {
      onEnd?.(finalText)
    }
  }

  return {
    start() {
      finalText = ''
      stopped = false
      recognition.start()
    },
    stop() {
      stopped = true
      recognition.stop()
    },
    abort() {
      stopped = true
      try { recognition.abort() } catch { /* 忽略已停止的识别器 */ }
    },
  }
}

let currentUtterance = null

export function cancelSpeech() {
  if (ttsSupported) window.speechSynthesis.cancel()
  currentUtterance = null
}

// 面试官优先正常男声（Kangkang/Yunxi/Yunyang 等），排除已知女声；回退非女声中文 → 任意中文。教练保持原逻辑。
const MALE_RE = /(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|male|男)/i
const FEMALE_RE = /(huihui|xiaoxiao|yaoyao|xiaoyi|yunxia|female|女)/i
function pickChineseVoice(role = 'interviewer') {
  const voices = window.speechSynthesis.getVoices()
  const zhCN = voices.filter((v) => /zh[-_]CN/i.test(v.lang))
  const pool = zhCN.length ? zhCN : voices.filter((v) => /^zh/i.test(v.lang))
  if (role === 'interviewer') {
    const male = pool.find((v) => MALE_RE.test(v.name) && !FEMALE_RE.test(v.name))
    if (male) return male
    const nonFemale = pool.find((v) => !FEMALE_RE.test(v.name))
    if (nonFemale) return nonFemale
  }
  return pool[0] || null
}

// 供验收读取当前面试官选声
export function getInterviewerVoice() {
  if (!ttsSupported) return null
  return pickChineseVoice('interviewer')
}

// 角色与难度影响语速/音调：面试官随强度加快压低，教练温和
export function speak(text, { role = 'interviewer', tier = 2, enabled = true } = {}) {
  if (!enabled || !ttsSupported || !text) return Promise.resolve()
  window.speechSynthesis.cancel()
  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      currentUtterance = null
      resolve()
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    const voice = pickChineseVoice(role)
    if (voice) utterance.voice = voice
    if (role === 'coach') {
      utterance.rate = 0.96
      utterance.pitch = 1.1
    } else {
      utterance.rate = 0.98 + tier * 0.04
      utterance.pitch = 1.02 - tier * 0.06
    }
    utterance.onend = finish
    utterance.onerror = finish
    currentUtterance = utterance
    // 兜底 1：部分环境（无音频设备/headless）speak 后既不播放也不回调，短暂等待后若未在朗读则直接放行
    setTimeout(() => {
      if (!settled && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
        try { window.speechSynthesis.cancel() } catch { /* 忽略 */ }
        finish()
      }
    }, 1200)
    // 兜底 2：按字数估算最长朗读时间，超时强制结束，避免 onend 丢失导致流程卡死
    setTimeout(() => {
      if (settled) return
      try { window.speechSynthesis.cancel() } catch { /* 忽略 */ }
      finish()
    }, Math.min(40000, text.length * 280 + 2500))
    try {
      window.speechSynthesis.speak(utterance)
    } catch {
      finish()
    }
  })
}

export const isSpeaking = () => ttsSupported && window.speechSynthesis.speaking
