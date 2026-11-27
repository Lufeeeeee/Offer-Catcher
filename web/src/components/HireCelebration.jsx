// 满意度满 100 的入职庆祝：全屏深色 overlay + canvas 烟花（火箭升空爆炸、粒子重力淡出），
// 居中显示「恭喜你被入职了」，点击按钮或 8 秒后自动进入复盘报告。卸载时清理 RAF 与定时器。
import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { PartyPopper } from 'lucide-react'

const COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#a9adff', '#f78c6b']

export default function HireCelebration({ onProceed }) {
  const canvasRef = useRef(null)
  const proceedRef = useRef(onProceed)
  proceedRef.current = onProceed

  useEffect(() => {
    const timer = window.setTimeout(() => proceedRef.current(), 8000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    const ctx = canvas.getContext('2d')
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let raf = 0
    let rockets = []
    let particles = []
    let lastLaunch = 0

    const resize = () => {
      canvas.width = canvas.clientWidth * dpr
      canvas.height = canvas.clientHeight * dpr
    }
    resize()
    window.addEventListener('resize', resize)

    const launch = () => {
      const w = canvas.width
      const h = canvas.height
      rockets.push({
        x: w * (0.12 + Math.random() * 0.76),
        y: h,
        vy: -(h * 0.012 + Math.random() * h * 0.004),
        targetY: h * (0.16 + Math.random() * 0.3),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      })
    }

    const explode = (rocket) => {
      const count = 46 + Math.floor(Math.random() * 26)
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.2
        const speed = (1.4 + Math.random() * 3.2) * dpr
        particles.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: 0.008 + Math.random() * 0.012,
          color: rocket.color,
          size: (1.2 + Math.random() * 1.8) * dpr,
        })
      }
    }

    const tick = (time) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      if (time - lastLaunch > 420 && rockets.length < 4) {
        launch()
        lastLaunch = time
      }
      rockets = rockets.filter((r) => {
        r.y += r.vy
        r.vy *= 0.985
        ctx.globalAlpha = 0.9
        ctx.fillStyle = r.color
        ctx.beginPath()
        ctx.arc(r.x, r.y, 2 * dpr, 0, Math.PI * 2)
        ctx.fill()
        if (r.y <= r.targetY || r.vy > -0.5) {
          explode(r)
          return false
        }
        return true
      })
      particles = particles.filter((p) => {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.045 * dpr
        p.vx *= 0.985
        p.vy *= 0.985
        p.life -= p.decay
        if (p.life <= 0) return false
        ctx.globalAlpha = Math.max(0, p.life)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, Math.max(0.4, p.size * p.life), 0, Math.PI * 2)
        ctx.fill()
        return true
      })
      ctx.globalAlpha = 1
      raf = window.requestAnimationFrame(tick)
    }
    raf = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#14151c]/95"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <motion.div
        initial={{ opacity: 0, scale: 0.86, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 160, damping: 18, delay: 0.15 }}
        className="relative z-10 mx-5 w-full max-w-md rounded-[24px] border border-white/10 bg-white/[0.06] px-8 py-10 text-center backdrop-blur-md"
      >
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#ffd166]/15 text-[#ffd166]">
          <PartyPopper size={26} />
        </span>
        <h2 className="mt-5 text-2xl font-bold tracking-[-0.02em] text-white">恭喜你被入职了</h2>
        <p className="mt-3 text-[13px] leading-6 text-white/60">
          满意度达到 100，面试官对你的表现非常满意，当场决定录用你。
        </p>
        <button
          type="button"
          onClick={onProceed}
          className="mt-7 rounded-xl bg-white px-6 py-3 text-[13px] font-semibold text-ink transition-transform hover:scale-[1.03]"
        >
          查看复盘报告
        </button>
        <p className="mt-3 text-[11px] text-white/35">8 秒后自动进入复盘</p>
      </motion.div>
    </motion.div>
  )
}
