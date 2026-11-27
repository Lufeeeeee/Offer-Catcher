import { useEffect, useRef, useState } from 'react'
import { motion, useMotionValue, useSpring, AnimatePresence } from 'framer-motion'
import { FileText, Sparkles, ArrowRight, Check } from 'lucide-react'
import { CountUp } from './anim'

const EASE = [0.16, 1, 0.3, 1]

/* SpotlightCard — mouse-tracking radial spotlight + gentle 3D tilt. */
export function SpotlightCard({ children, className = '', tilt = true, glow = 'rgba(81,87,217,0.13)', style }) {
  const ref = useRef(null)
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const srx = useSpring(rx, { stiffness: 140, damping: 18 })
  const sry = useSpring(ry, { stiffness: 140, damping: 18 })
  const [pos, setPos] = useState({ x: 50, y: 50, on: false })

  function onMove(e) {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    setPos({ x: px * 100, y: py * 100, on: true })
    if (tilt) { ry.set((px - 0.5) * 9); rx.set(-(py - 0.5) * 9) }
  }
  function onLeave() {
    setPos((p) => ({ ...p, on: false }))
    rx.set(0); ry.set(0)
  }

  return (
    <motion.div
      ref={ref}
      className={`spotlight-card ${className}`}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 1000, ...style }}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
    >
      <div
        className="spotlight-glow"
        style={{
          background: `radial-gradient(440px circle at ${pos.x}% ${pos.y}%, ${glow}, transparent 62%)`,
          opacity: pos.on ? 1 : 0,
        }}
      />
      <div className="spotlight-content">{children}</div>
    </motion.div>
  )
}

/* Animated voice waveform. */
export function Waveform({ className = '' }) {
  return (
    <span className={`waveform ${className}`} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <span key={i} className="sc-wave-bar" />)}
    </span>
  )
}

/* Three capability bars that fill on scroll. */
export function ScoreBars({ scores, className = '' }) {
  return (
    <div className={`score-bars ${className}`}>
      {scores.map((s, i) => (
        <div key={s.label} className="score-row">
          <span className="score-label">{s.label}</span>
          <span className="score-track">
            <motion.span
              className="score-fill"
              style={{ background: s.color }}
              initial={{ width: 0 }}
              whileInView={{ width: `${s.value}%` }}
              viewport={{ once: true }}
              transition={{ duration: 1.1, ease: EASE, delay: 0.15 + i * 0.12 }}
            />
          </span>
          <span className="score-num"><CountUp to={s.value} duration={1.4} /></span>
        </div>
      ))}
    </div>
  )
}

/* Three-axis capability radar. */
export function RadarMini({ className = '' }) {
  const c = { x: 100, y: 92 }
  const r = 70
  const verts = [
    { x: 100, y: 22 },
    { x: 160.6, y: 127 },
    { x: 39.4, y: 127 },
  ]
  const ring = (f) => verts.map((v) => `${c.x + (v.x - c.x) * f},${c.y + (v.y - c.y) * f}`).join(' ')
  const vals = [0.86, 0.78, 0.82]
  const valuePts = verts.map((v, i) => `${c.x + (v.x - c.x) * vals[i]},${c.y + (v.y - c.y) * vals[i]}`).join(' ')
  return (
    <svg className={`radar-mini ${className}`} viewBox="0 0 200 168" role="img" aria-label="三维能力雷达图">
      {[1, 0.66, 0.33].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="#e7e8eb" strokeWidth="1" />
      ))}
      {verts.map((v, i) => <line key={i} x1={c.x} y1={c.y} x2={v.x} y2={v.y} stroke="#e7e8eb" strokeWidth="1" />)}
      <motion.polygon
        points={valuePts}
        fill="rgba(81,87,217,0.16)"
        stroke="#5157d9"
        strokeWidth="2"
        strokeLinejoin="round"
        initial={{ opacity: 0, scale: 0.5 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, ease: EASE }}
        style={{ transformOrigin: '100px 92px' }}
      />
      {verts.map((v, i) => {
        const px = c.x + (v.x - c.x) * vals[i]
        const py = c.y + (v.y - c.y) * vals[i]
        return <circle key={i} cx={px} cy={py} r="3" fill="#5157d9" />
      })}
      <text x="100" y="14" textAnchor="middle" className="radar-label">专业能力</text>
      <text x="176" y="142" textAnchor="middle" className="radar-label">表达能力</text>
      <text x="24" y="142" textAnchor="middle" className="radar-label">抗压能力</text>
    </svg>
  )
}

/* Fanned stack of mini resume templates. */
export function TemplateStack({ className = '' }) {
  return (
    <div className={`template-stack ${className}`} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.div
          key={i}
          className={`mini-resume mini-resume-${i}`}
          initial={{ opacity: 0, y: 16, rotate: 0 }}
          whileInView={{ opacity: 1, y: 0, rotate: [-7, 0, 7][i] }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, ease: EASE, delay: i * 0.12 }}
        >
          <span className="mini-avatar" />
          <span className="mini-line w70" />
          <span className="mini-line w50" />
          <span className="mini-line w90" />
          <span className="mini-line w60" />
        </motion.div>
      ))}
    </div>
  )
}

/* Difficulty modes that cycle automatically. */
const MODES = [
  { name: '自动', quote: '根据回答质量，动态升降强度。' },
  { name: '小白', quote: '没关系，慢慢来，我们一步一步说。' },
  { name: '中等', quote: '大方向对，再往下挖一层。' },
  { name: '高端', quote: '就这？我要听原理和取舍。' },
  { name: '地狱', quote: '对不起，下一位。' },
]
export function DifficultyMock({ className = '' }) {
  const [active, setActive] = useState(3)
  useInterval(() => setActive((a) => (a + 1) % MODES.length), 2600)
  return (
    <div className={`difficulty-mock ${className}`}>
      <div className="mode-chips">
        {MODES.map((m, i) => (
          <button
            key={m.name}
            type="button"
            className={`mode-chip ${i === active ? 'is-active' : ''}`}
            onClick={() => setActive(i)}
          >
            {m.name}
          </button>
        ))}
      </div>
      <div className="mode-quote">
        <AnimatePresence mode="wait">
          <motion.p
            key={active}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            「{MODES[active].quote}」
          </motion.p>
        </AnimatePresence>
        <Waveform />
      </div>
    </div>
  )
}

function useInterval(fn, ms) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const t = setInterval(() => ref.current(), ms)
    return () => clearInterval(t)
  }, [ms])
}

/* Resume parse: scan line + extracted skill tags. */
export function ParseMock({ className = '' }) {
  const tags = ['Redis 缓存', 'React 性能', '高并发', 'MySQL 索引']
  return (
    <div className={`parse-mock ${className}`}>
      <div className="parse-file">
        <FileText size={26} strokeWidth={1.6} />
        <span className="sc-scan-line" />
        <span className="parse-name">resume.pdf</span>
      </div>
      <ArrowRight size={16} className="parse-arrow" />
      <div className="parse-tags">
        {tags.map((t, i) => (
          <motion.span
            key={t}
            className="parse-tag"
            initial={{ opacity: 0, scale: 0.8 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, ease: EASE, delay: 0.2 + i * 0.12 }}
          >
            {t}
          </motion.span>
        ))}
      </div>
    </div>
  )
}

/* Local evidence + remote model fusion. */
export function EngineFusion({ className = '' }) {
  return (
    <div className={`engine-fusion ${className}`}>
      <div className="engine-inputs">
        <span className="engine-node">本地证据引擎</span>
        <span className="engine-node">远程大模型</span>
      </div>
      <div className="engine-merge">
        <span className="engine-pulse" />
        <Sparkles size={16} />
      </div>
      <div className="engine-output">
        <span className="engine-node engine-node-out"><Check size={12} /> 融合评分</span>
      </div>
    </div>
  )
}

/* Offer celebration confetti on hover. */
const CONFETTI = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 6.3 + 4) % 96,
  delay: (i % 8) * 0.08,
  color: ['#5157d9', '#287a5b', '#d09b55', '#6d73ec', '#e0a93e'][i % 5],
  rot: (i * 47) % 360,
  dur: 1.1 + (i % 5) * 0.18,
}))
export function ConfettiMini({ className = '' }) {
  const [burst, setBurst] = useState(0)
  return (
    <div
      className={`confetti-mini ${className}`}
      onMouseEnter={() => setBurst((b) => b + 1)}
      role="img"
      aria-label="录用庆祝彩蛋"
    >
      <div className="offer-stamp">
        <span className="offer-stamp-top">CONGRATS</span>
        <span className="offer-stamp-main">Offer</span>
      </div>
      {burst > 0 && (
        <div className="confetti-field" key={burst}>
          {CONFETTI.map((p, i) => (
            <span
              key={i}
              className="confetti-piece"
              style={{
                left: `${p.left}%`,
                background: p.color,
                animationDelay: `${p.delay}s`,
                animationDuration: `${p.dur}s`,
                transform: `rotate(${p.rot}deg)`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/* STAR rewrite before / after. */
export function StarRewrite({ className = '' }) {
  const steps = [
    { k: 'S', t: '大促期间缓存击穿，数据库压力骤增' },
    { k: 'T', t: '我负责保障接口稳定与响应时间' },
    { k: 'A', t: '引入互斥锁 + 逻辑过期，热点 key 预热' },
    { k: 'R', t: 'P99 从 820ms 降到 120ms，零故障' },
  ]
  return (
    <div className={`star-rewrite ${className}`}>
      <div className="star-before">
        <span className="star-tag star-tag-muted">原回答</span>
        <p>「我用 Redis 做了缓存，加了锁，性能好了很多。」</p>
      </div>
      <div className="star-arrow"><ArrowRight size={18} /></div>
      <div className="star-after">
        <span className="star-tag">STAR 重写</span>
        <div className="star-steps">
          {steps.map((s, i) => (
            <motion.div
              key={s.k}
              className="star-step"
              initial={{ opacity: 0, x: 12 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.15 + i * 0.12 }}
            >
              <span className="star-key">{s.k}</span>
              <span className="star-text">{s.t}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  )
}
