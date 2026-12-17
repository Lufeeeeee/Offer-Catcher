import { useEffect, useRef } from 'react'
import { PartyPopper } from 'lucide-react'
import './practiceStages.css'

// One short burst around the badge, rather than a canvas running until the report opens.
const CONFETTI = [
  [-58, -18, '#ffd166'], [-39, -46, '#a9adff'], [-11, -52, '#06d6a0'],
  [24, -49, '#f78c6b'], [49, -32, '#4cc9f0'], [62, -5, '#ffd166'],
  [52, 27, '#a9adff'], [-46, 23, '#4cc9f0'],
]

export default function HireCelebration({ onProceed }) {
  const dialog = useRef(null)
  const proceed = useRef(onProceed)
  proceed.current = onProceed
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    const timer = window.setTimeout(() => proceed.current(), 8000)
    return () => { window.clearTimeout(timer); element.close() }
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="celebration-title" aria-describedby="celebration-note" onCancel={(event) => { event.preventDefault(); onProceed() }}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-panel bg-[#21232d] p-0 text-white shadow-float backdrop:bg-[#14151c]/90">
      <div className="practice-stage-enter px-6 py-8 text-center sm:px-8 sm:py-10">
        <span aria-hidden="true" className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#ffd166]/15 text-[#ffd166]">
          <PartyPopper size={26} />
          {CONFETTI.map(([x, y, color]) => <i key={x} className="practice-celebration-piece" style={{ '--burst-x': `${x}px`, '--burst-y': `${y}px`, backgroundColor: color }} />)}
        </span>
        <h2 id="celebration-title" className="mt-5 text-2xl font-bold tracking-tight">面试演示已完成</h2>
        <p id="celebration-note" className="mt-3 text-sm leading-6 text-white/80">演示的练习反馈已满格，不是录用结果。你可以去复盘看一道示例题，再试着自己作答。</p>
        <button type="button" onClick={onProceed} className="mt-6 min-h-11 rounded-control bg-white px-6 text-sm font-semibold text-ink hover:bg-paper">查看复盘报告</button>
        <p className="mt-3 text-xs text-white/70">8 秒后自动进入复盘</p>
      </div>
    </dialog>
  )
}
