export function microphoneLevel(samples) {
  if (!samples.length) return 0
  const power = samples.reduce((sum, value) => sum + value * value, 0) / samples.length
  return Math.round(Math.min(1, Math.sqrt(power) * 5) * 100)
}

const ERROR_CODES = {
  NotAllowedError: 'not-allowed', PermissionDeniedError: 'not-allowed',
  NotFoundError: 'audio-capture', NotReadableError: 'audio-capture', AbortError: 'audio-capture',
}

export function startMicrophoneCheck(onUpdate, {
  mediaDevices = globalThis.navigator?.mediaDevices,
  Context = globalThis.AudioContext || globalThis.webkitAudioContext,
  duration = 8000,
} = {}) {
  let context, stream, tick, deadline
  let ended = false
  let heard = false
  const release = (media) => media?.getTracks().forEach((track) => track.stop())
  const finish = (result) => {
    if (ended) return
    ended = true
    clearInterval(tick)
    clearTimeout(deadline)
    release(stream)
    if (context) void context.close().catch(() => {})
    if (result) onUpdate(result)
  }

  if (!Context || !mediaDevices?.getUserMedia) {
    finish({ status: 'error', error: 'meter-unsupported' })
    return () => {}
  }

  onUpdate({ status: 'requesting' })
  void (async () => {
    try {
      context = new Context()
      const resuming = Promise.resolve(context.resume()).then(() => true, () => false)
      const media = await mediaDevices.getUserMedia({ audio: true, video: false })
      if (ended) { release(media); return }
      stream = media
      deadline = setTimeout(() => finish({ status: 'error', error: 'meter-unavailable' }), 3500)
      if (!await resuming) throw new Error('Audio processing unavailable')
      if (ended) return
      clearTimeout(deadline)
      const input = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      const samples = new Float32Array(analyser.fftSize)
      input.connect(analyser)
      const sample = () => {
        if (ended) return
        analyser.getFloatTimeDomainData(samples)
        const level = microphoneLevel(samples)
        heard ||= level >= 6
        onUpdate({ status: 'running', level, heard })
      }
      sample()
      if (ended) return
      tick = setInterval(sample, 125)
      deadline = setTimeout(() => finish({ status: 'done', heard }), duration)
    } catch (error) {
      finish({ status: 'error', error: ERROR_CODES[error?.name] || 'meter-unavailable' })
    }
  })()
  return () => finish()
}
