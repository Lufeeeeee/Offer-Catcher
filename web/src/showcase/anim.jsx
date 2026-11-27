import { useEffect, useRef, useState } from 'react'
import { motion, useInView, animate, useReducedMotion, AnimatePresence } from 'framer-motion'

const EASE = [0.16, 1, 0.3, 1]

/* Split string into animation segments: each CJK char alone, latin words together. */
function segment(text) {
  return text.match(/[一-鿿]|[^\s一-鿿]+|\s+/g) || []
}

/* Generic scroll reveal wrapper. */
export function Reveal({ children, className = '', delay = 0, y = 26, once = true, ...rest }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: '-60px' }}
      transition={{ duration: 0.7, ease: EASE, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/* SplitText — per-character staggered rise + deblur (reactbits SplitText). */
export function SplitText({ text, className = '', delay = 0, stagger = 0.035, trigger = 'view' }) {
  const reduce = useReducedMotion()
  const chars = segment(text)
  const container = {
    hidden: {},
    visible: { transition: { staggerChildren: stagger, delayChildren: delay } },
  }
  const child = {
    hidden: { opacity: 0, y: '0.55em', filter: 'blur(6px)' },
    visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.55, ease: EASE } },
  }
  if (reduce) return <span className={className}>{text}</span>
  const props = trigger === 'mount'
    ? { initial: 'hidden', animate: 'visible' }
    : { initial: 'hidden', whileInView: 'visible', viewport: { once: true, margin: '-40px' } }
  return (
    <motion.span className={`split-text ${className}`} variants={container} {...props} aria-label={text}>
      {chars.map((c, i) => (
        <motion.span key={i} variants={child} className="split-char" aria-hidden="true">
          {c === ' ' ? ' ' : c}
        </motion.span>
      ))}
    </motion.span>
  )
}

/* BlurText — words/chars come into focus on scroll (reactbits BlurText). */
export function BlurText({ text, className = '', delay = 0, stagger = 0.05 }) {
  const reduce = useReducedMotion()
  const parts = segment(text)
  if (reduce) return <span className={className}>{text}</span>
  return (
    <motion.span
      className={`blur-text ${className}`}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-50px' }}
      variants={{ visible: { transition: { staggerChildren: stagger, delayChildren: delay } } }}
      aria-label={text}
    >
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="blur-part"
          aria-hidden="true"
          variants={{
            hidden: { opacity: 0, filter: 'blur(10px)', y: 8 },
            visible: { opacity: 1, filter: 'blur(0px)', y: 0, transition: { duration: 0.6, ease: EASE } },
          }}
        >
          {p === ' ' ? ' ' : p}
        </motion.span>
      ))}
    </motion.span>
  )
}

/* GradientText — animated flowing gradient clipped to text (reactbits GradientText). */
export function GradientText({ children, className = '' }) {
  return <span className={`gradient-text ${className}`}>{children}</span>
}

/* ShinyText — a light band sweeps across muted text (reactbits ShinyText). */
export function ShinyText({ children, className = '' }) {
  return <span className={`shiny-text ${className}`}>{children}</span>
}

/* CountUp — number rolls up when scrolled into view (reactbits CountUp). */
export function CountUp({ to, from = 0, duration = 1.8, decimals = 0, prefix = '', suffix = '', className = '' }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const reduce = useReducedMotion()
  const [val, setVal] = useState(from)
  useEffect(() => {
    if (!inView) return
    if (reduce) { setVal(to); return }
    const controls = animate(from, to, {
      duration,
      ease: EASE,
      onUpdate: (v) => setVal(v),
    })
    return () => controls.stop()
  }, [inView, to, from, duration, reduce])
  return (
    <span ref={ref} className={`count-up ${className}`}>
      {prefix}{val.toFixed(decimals)}{suffix}
    </span>
  )
}

/* Typewriter — types and optionally loops through phrases (reactbits TextType). */
export function Typewriter({ texts, speed = 48, deleteSpeed = 22, pause = 1800, loop = true, className = '', caret = true }) {
  const reduce = useReducedMotion()
  const list = Array.isArray(texts) ? texts : [texts]
  const [display, setDisplay] = useState('')
  const [idx, setIdx] = useState(0)
  const [phase, setPhase] = useState('typing')

  useEffect(() => {
    if (reduce) { setDisplay(list[0]); return }
    const current = list[idx % list.length]
    let t
    if (phase === 'typing') {
      if (display.length < current.length) {
        t = setTimeout(() => setDisplay(current.slice(0, display.length + 1)), speed)
      } else if (loop && list.length > 1) {
        t = setTimeout(() => setPhase('deleting'), pause)
      }
    } else if (phase === 'deleting') {
      if (display.length > 0) {
        t = setTimeout(() => setDisplay(current.slice(0, display.length - 1)), deleteSpeed)
      } else {
        setIdx((i) => i + 1)
        setPhase('typing')
      }
    }
    return () => clearTimeout(t)
  }, [display, phase, idx, reduce, speed, deleteSpeed, pause, loop, list])

  return (
    <span className={`typewriter ${className}`}>
      {display}
      {caret && <span className="caret" aria-hidden="true" />}
    </span>
  )
}

/* RotatingText — vertical word carousel (reactbits RotatingText). */
export function RotatingText({ words, interval = 2200, className = '' }) {
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)
  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => setI((v) => (v + 1) % words.length), interval)
    return () => clearInterval(t)
  }, [words.length, interval, reduce])
  if (reduce) return <span className={className}>{words[0]}</span>
  return (
    <span className={`rotating-text ${className}`}>
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          className="rotating-word"
          initial={{ y: '110%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-110%', opacity: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          {words[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
