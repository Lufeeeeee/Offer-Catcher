import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Mic, Volume2 } from 'lucide-react'
import { startMicrophoneCheck } from '../lib/microphoneCheck'
import { asrSupported, speechErrorMessage, ttsSupported } from '../lib/speech'

function MicrophoneCheck({ check, onToggle }) {
  const active = ['requesting', 'running'].includes(check.status)
  const notice = check.status === 'requesting' ? '等待麦克风权限…'
    : check.status === 'running' ? '请正常说几句话，电平会随声音变化。'
      : check.status === 'done' ? (check.heard ? '已检测到麦克风输入。' : '未检测到明显声音，请检查设备或靠近麦克风。')
        : check.status === 'error' ? ({ 'meter-unsupported': '此浏览器不支持电平测试，仍可以使用文字答题。', 'meter-unavailable': '当前无法读取麦克风电平。可以重试，或使用文字答题。' }[check.error] || speechErrorMessage(check.error))
          : '测试约 8 秒。声音只在当前设备测量，不会录制或上传。'
  return (
    <div className="border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-medium text-ink"><Mic size={14} aria-hidden="true" /> 麦克风电平</p>
        <button type="button" onClick={onToggle} className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-line bg-white px-3 text-xs font-medium text-ink hover:border-accent focus-visible:outline-accent">
          {active ? '结束测试' : '测试麦克风'}
        </button>
      </div>
      {check.status === 'running' && <meter min="0" max="100" value={check.level} aria-label="麦克风输入电平" className="mt-2 block h-4 w-full accent-coach" />}
      <p className="mt-1.5 text-xs leading-5 text-muted" role="status">{notice}</p>
      {!asrSupported && <p className="mt-1 text-xs leading-5 text-muted">当前浏览器不支持语音转写，仍可完整进行文字面试。</p>}
    </div>
  )
}

export default function VoiceControls({ preferences, onChange, microphoneTest = false, onCheckActive }) {
  const [check, setCheck] = useState({ status: 'idle' })
  const stopRef = useRef(null)
  useEffect(() => () => stopRef.current?.(), [])

  const stopTest = () => {
    stopRef.current?.()
    stopRef.current = null
    setCheck({ status: 'idle' })
    onCheckActive?.(false)
  }
  const toggleTest = () => {
    if (stopRef.current) { stopTest(); return }
    let active = false
    const stop = startMicrophoneCheck((next) => {
      active = next.status === 'requesting' || next.status === 'running'
      if (!active) stopRef.current = null
      setCheck(next)
      onCheckActive?.(active)
    })
    stopRef.current = active ? stop : null
  }

  return (
    <details className="group w-full rounded-xl border border-line bg-[#fafafb] text-left" onToggle={(event) => { if (!event.currentTarget.open && stopRef.current) stopTest() }}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-xs font-medium text-ink focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2"><Volume2 size={15} aria-hidden="true" /> {microphoneTest ? '朗读与麦克风' : '朗读设置'}</span>
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-line px-3 pb-4 pt-3">
        {ttsSupported ? (
          <>
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-ink">
              自动朗读题目
              <input type="checkbox" checked={preferences.autoRead} onChange={(event) => onChange({ autoRead: event.target.checked })} className="h-4 w-4 accent-accent" />
            </label>
            <div className={microphoneTest ? 'grid gap-3 sm:grid-cols-2 sm:gap-5' : 'grid gap-3'}>
              <label className="grid gap-1.5 text-xs text-ink">
                <span className="flex justify-between">朗读语速 <span className="tabular-nums text-muted">{preferences.rate.toFixed(2)}×</span></span>
                <input type="range" aria-label="朗读语速" min="0.75" max="1.5" step="0.05" value={preferences.rate} onChange={(event) => onChange({ rate: Number(event.target.value) })} className="w-full accent-accent" />
              </label>
              <label className="grid gap-1.5 text-xs text-ink">
                <span className="flex justify-between">朗读音量 <span className="tabular-nums text-muted">{Math.round(preferences.volume * 100)}%</span></span>
                <input type="range" aria-label="朗读音量" min="0" max="1" step="0.05" value={preferences.volume} onChange={(event) => onChange({ volume: Number(event.target.value) })} className="w-full accent-accent" />
              </label>
            </div>
            <p className="text-[11px] leading-5 text-muted">语速和音量在下次播放时生效。关闭自动朗读后，仍可手动播放题目。</p>
          </>
        ) : <p className="text-xs leading-5 text-muted">此浏览器不支持朗读，仍可阅读题目并作答。</p>}
        {microphoneTest && <MicrophoneCheck check={check} onToggle={toggleTest} />}
      </div>
    </details>
  )
}
