import { useEffect, useRef, useState } from 'react'
import { motion, useScroll, useTransform, useSpring, useMotionValue } from 'framer-motion'
import {
  ArrowRight, ArrowUpRight, ArrowDown, Check, Sparkles, Mic, FileText,
  LayoutTemplate, Cpu, PartyPopper, Download,
} from 'lucide-react'
import {
  Reveal, SplitText, BlurText, GradientText, ShinyText, CountUp, Typewriter, RotatingText,
} from './anim'
import {
  SpotlightCard, Waveform, ScoreBars, RadarMini, TemplateStack, DifficultyMock,
  ParseMock, EngineFusion, ConfettiMini, StarRewrite,
} from './cards'
import { isNative } from '../lib/native'

const EASE = [0.16, 1, 0.3, 1]
const PRODUCT_URL = '#/app'
const ICON = '/offer-catcher-icon.svg'
const APK_URL = '/OfferCatcher.apk'

/* ---------------- Navigation ---------------- */
export function Nav() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <header className={`nav ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="nav-inner">
        <a className="brand" href="#top" aria-label="Offer Catcher 首页">
          <img src={ICON} alt="" className="brand-icon" />
          <span className="brand-name">Offer Catcher</span>
        </a>
        <nav className="nav-links" aria-label="页面导航">
          <a href="#features">功能</a>
          <a href="#workflow">流程</a>
          <a href="#proof">评分</a>
        </nav>
        <div className="nav-actions">
          {!isNative() && (
            <a className="btn btn-ghost btn-sm" href={APK_URL} download>
              下载安卓 App <Download size={15} />
            </a>
          )}
          <a className="btn btn-primary btn-sm" href={PRODUCT_URL}>
            打开产品 <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </header>
  )
}

/* ---------------- Hero ---------------- */
function Avatar({ char, tone, speaking }) {
  return (
    <span className={`avatar avatar-${tone} ${speaking ? 'is-speaking' : ''}`}>
      {speaking && <span className="avatar-ring" aria-hidden="true" />}
      {char}
    </span>
  )
}

function HeroVisual() {
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 50, damping: 16 })
  const sy = useSpring(my, { stiffness: 50, damping: 16 })
  const mainX = useTransform(sx, (v) => v * 22)
  const mainY = useTransform(sy, (v) => v * 22)
  const scoreX = useTransform(sx, (v) => v * -34)
  const scoreY = useTransform(sy, (v) => v * -28)
  const coachX = useTransform(sx, (v) => v * 40)
  const coachY = useTransform(sy, (v) => v * 34)

  function onMove(e) {
    const r = e.currentTarget.getBoundingClientRect()
    mx.set((e.clientX - r.left) / r.width - 0.5)
    my.set((e.clientY - r.top) / r.height - 0.5)
  }
  function onLeave() { mx.set(0); my.set(0) }

  return (
    <div className="hero-visual" onMouseMove={onMove} onMouseLeave={onLeave}>
      <motion.div
        className="hv-card hv-main"
        style={{ x: mainX, y: mainY }}
        initial={{ opacity: 0, y: 44, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.85, ease: EASE, delay: 0.3 }}
      >
        <div className="hv-head">
          <Avatar char="面" tone="interviewer" speaking />
          <div className="hv-id">
            <span className="hv-name">面试官agent</span>
            <span className="hv-role">AI 面试官</span>
          </div>
          <span className="hv-chip">高端模式</span>
        </div>
        <div className="hv-question">
          <Typewriter
            texts={[
              '你简历里提到用 Redis 做缓存，讲讲缓存穿透是怎么解决的？',
              '如果热点 key 突然失效，你的方案还撑得住吗？',
            ]}
            speed={42}
            pause={2400}
          />
        </div>
        <div className="hv-foot">
          <Waveform />
          <span>连续追问 · 第 3 轮</span>
        </div>
      </motion.div>

      <motion.div
        className="hv-card hv-score"
        style={{ x: scoreX, y: scoreY }}
        initial={{ opacity: 0, y: 30, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, ease: EASE, delay: 0.55 }}
      >
        <span className="hv-score-title">回答评估 · 实时</span>
        <ScoreBars
          scores={[
            { label: '专业', value: 86, color: 'var(--accent)' },
            { label: '表达', value: 78, color: '#d09b55' },
            { label: '抗压', value: 82, color: 'var(--coach)' },
          ]}
        />
      </motion.div>

      <motion.div
        className="hv-card hv-coach"
        style={{ x: coachX, y: coachY }}
        initial={{ opacity: 0, y: -24, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.8, ease: EASE, delay: 0.72 }}
      >
        <Avatar char="复" tone="coach" />
        <div className="hv-id">
          <span className="hv-name">复盘教练agent</span>
          <span className="hv-coach-note"><Check size={12} /> STAR 重写已生成</span>
        </div>
      </motion.div>
    </div>
  )
}

export function Hero() {
  return (
    <section className="hero">
      <div className="hero-bg" aria-hidden="true" />
      <div className="hero-inner">
        <div className="hero-copy">
          <Reveal delay={0.05} y={14}>
            <span className="hero-eyebrow"><Sparkles size={13} /> <ShinyText>AI 面试陪练 · 本地证据引擎</ShinyText></span>
          </Reveal>
          <h1 className="hero-title">
            <span className="hero-line"><SplitText trigger="mount" text="把每一次面试，" delay={0.12} /></span>
            <span className="hero-line">
              <SplitText trigger="mount" text="练成一次" delay={0.46} />
              <motion.span
                className="hero-offer"
                initial={{ opacity: 0, scale: 0.8, filter: 'blur(8px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                transition={{ duration: 0.7, ease: EASE, delay: 0.72 }}
              >
                <GradientText>Offer</GradientText>
              </motion.span>
              <SplitText trigger="mount" text="。" delay={0.82} />
            </span>
          </h1>
          <Reveal delay={0.55}>
            <p className="hero-sub">上传简历，AI 面试官定向提问；教练用证据复盘，把回答打磨到录取线。</p>
          </Reveal>
          <Reveal delay={0.64}>
            <p className="hero-roles">为 <RotatingText words={['前端', '后端', '产品', '运营', '数据', '测试']} /> 岗位定向出题</p>
          </Reveal>
          <Reveal delay={0.72}>
            <div className="hero-cta">
              <a className="btn btn-primary" href={PRODUCT_URL}>开始练习 <ArrowRight size={16} /></a>
              {!isNative() && (
                <a className="btn btn-ghost" href={APK_URL} download>下载安卓 App <Download size={16} /></a>
              )}
              <a className="btn btn-ghost" href="#features">查看功能 <ArrowDown size={15} /></a>
            </div>
          </Reveal>
          <Reveal delay={0.82}>
            <div className="hero-trust">
              <span><Check size={13} /> 本地解析</span>
              <span><Check size={13} /> 隐私优先</span>
              <span><Check size={13} /> 无需注册</span>
            </div>
          </Reveal>
        </div>
        <HeroVisual />
      </div>
    </section>
  )
}

/* ---------------- Keyword marquee ---------------- */
const KEYWORDS = ['简历定向提问', '157 款 Word 模板', '5 档面试难度', '证据化复盘', 'STAR 重写', '三维能力评分', '录用庆祝彩蛋', '本地隐私优先']
export function Marquee() {
  const row = [...KEYWORDS, ...KEYWORDS]
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee-track">
        {row.map((k, i) => (
          <span className="marquee-item" key={i}>{k}<Sparkles size={12} className="marquee-star" /></span>
        ))}
      </div>
    </div>
  )
}

/* ---------------- Features bento ---------------- */
function FeatureBody({ icon: Icon, index, title, desc, tone, children }) {
  return (
    <>
      <div className="card-head">
        <span className={`card-icon ${tone || ''}`}><Icon size={18} strokeWidth={1.8} /></span>
        <span className="card-index">{index}</span>
      </div>
      <h3 className="card-title">{title}</h3>
      <p className="card-desc">{desc}</p>
      <div className="card-visual">{children}</div>
    </>
  )
}

export function Features() {
  return (
    <section className="section" id="features">
      <div className="section-head">
        <Reveal><span className="eyebrow">01 / FEATURES</span></Reveal>
        <h2 className="section-title"><BlurText text="每个功能，都是一张会呼吸的卡片。" /></h2>
        <Reveal delay={0.1}><p className="section-sub">把鼠标放上去——聚光、倾斜、实时演示，卡片自己会说话。</p></Reveal>
      </div>
      <div className="bento">
        <Reveal className="bento-a" y={30}>
          <SpotlightCard className="fill">
            <FeatureBody icon={Mic} index="F·01" title="分级模拟面试" desc="语音或文字对话，面试官按难度连续追问，从温和引导到极限施压。">
              <DifficultyMock />
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
        <Reveal className="bento-b" delay={0.08} y={30}>
          <SpotlightCard className="fill">
            <FeatureBody icon={LayoutTemplate} index="F·02" title="简历 Agent" desc="润色、扩写、一键下载 Word，模板库随心切换。">
              <div className="template-feature">
                <TemplateStack />
                <div className="template-count">
                  <span className="big-num"><CountUp to={157} /></span>
                  <span className="big-num-label">款 Word 模板</span>
                </div>
              </div>
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
        <Reveal className="bento-c" delay={0.14} y={30}>
          <SpotlightCard className="fill" glow="rgba(40,122,91,0.12)">
            <FeatureBody icon={Sparkles} index="F·03" title="教练复盘" desc="证据化评分，三维能力雷达，STAR 重写让回答更有力量。" tone="coach">
              <RadarMini />
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
        <Reveal className="bento-d" delay={0.06} y={30}>
          <SpotlightCard className="fill">
            <FeatureBody icon={FileText} index="F·04" title="简历本地解析" desc="PDF 本地解析，生成能力摘要与定向题库，隐私不出本机。">
              <ParseMock />
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
        <Reveal className="bento-e" delay={0.12} y={30}>
          <SpotlightCard className="fill">
            <FeatureBody icon={Cpu} index="F·05" title="证据融合引擎" desc="本地证据引擎 + 远程大模型，融合打分更可信。">
              <EngineFusion />
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
        <Reveal className="bento-f" delay={0.18} y={30}>
          <SpotlightCard className="fill" glow="rgba(208,155,85,0.14)">
            <FeatureBody icon={PartyPopper} index="F·06" title="录用庆祝彩蛋" desc="达到录取线，触发专属庆祝——把鼠标放上来试试。" tone="warm">
              <ConfettiMini />
            </FeatureBody>
          </SpotlightCard>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- Workflow stacked cards ---------------- */
function ChatMock() {
  return (
    <div className="chat-mock">
      <div className="chat-bubble chat-q">
        <Avatar char="面" tone="interviewer" />
        <p>讲讲你做过最有挑战的一次性能优化。</p>
      </div>
      <div className="chat-bubble chat-a">
        <p>大促缓存击穿，我用互斥锁 + 逻辑过期把 P99 从 820ms 降到 120ms。</p>
        <Waveform />
      </div>
    </div>
  )
}

function StackCard({ step, index }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.93])
  const opacity = useTransform(scrollYProgress, [0, 0.9], [1, 0.55])
  const Icon = step.icon
  return (
    <div className="stack-item" ref={ref} style={{ top: `calc(96px + ${index * 26}px)`, zIndex: index + 1 }}>
      <motion.div className={`stack-card stack-tone-${index}`} style={{ scale, opacity, transformOrigin: 'center top' }}>
        <div className="stack-copy">
          <span className="stack-num">{step.n}</span>
          <span className={`card-icon ${step.tone || ''}`}><Icon size={18} strokeWidth={1.8} /></span>
          <h3 className="stack-title">{step.title}</h3>
          <p className="stack-desc">{step.desc}</p>
        </div>
        <div className="stack-visual">{step.visual}</div>
      </motion.div>
    </div>
  )
}

export function Workflow() {
  const steps = [
    { n: '01', title: '上传简历', desc: 'PDF 本地解析，生成能力摘要与定向题库，隐私不出本机。', icon: FileText, visual: <ParseMock /> },
    { n: '02', title: '模拟面试', desc: '选择难度，语音或文字作答，面试官agent连续追问、实时评估。', icon: Mic, visual: <ChatMock /> },
    { n: '03', title: '教练复盘', desc: '切换复盘教练agent，证据化评分 + STAR 重写，给出明确录用建议。', icon: Sparkles, tone: 'coach', visual: <div className="report-mock"><RadarMini /><span className="verdict-chip"><Check size={13} /> 建议录用</span></div> },
  ]
  return (
    <section className="section" id="workflow">
      <div className="section-head">
        <Reveal><span className="eyebrow">02 / WORKFLOW</span></Reveal>
        <h2 className="section-title"><BlurText text="三步，从简历到 Offer。" /></h2>
        <Reveal delay={0.1}><p className="section-sub">向下滚动，卡片依次叠起——这就是产品的完整旅程。</p></Reveal>
      </div>
      <div className="stack">
        {steps.map((s, i) => <StackCard key={s.n} step={s} index={i} />)}
      </div>
    </section>
  )
}

/* ---------------- Proof / evidence ---------------- */
export function Proof() {
  const stats = [
    { to: 157, label: '款 Word 模板', desc: '简历 Agent 随心切换' },
    { to: 5, label: '档面试难度', desc: '自动 / 小白 / 中等 / 高端 / 地狱' },
    { to: 3, label: '维能力评分', desc: '专业 · 表达 · 抗压' },
  ]
  return (
    <section className="section" id="proof">
      <div className="section-head">
        <Reveal><span className="eyebrow">03 / EVIDENCE</span></Reveal>
        <h2 className="section-title"><BlurText text="评分有证据，进步看得见。" /></h2>
        <Reveal delay={0.1}><p className="section-sub">不靠感觉打分——每一分都对应回答里的具体证据。</p></Reveal>
      </div>
      <div className="proof-grid">
        <div className="proof-stats">
          {stats.map((s, i) => (
            <Reveal className="stat" key={s.label} delay={i * 0.1}>
              <span className="stat-num"><CountUp to={s.to} /></span>
              <span className="stat-label">{s.label}</span>
              <span className="stat-desc">{s.desc}</span>
            </Reveal>
          ))}
        </div>
        <Reveal className="proof-card-wrap" delay={0.12} y={30}>
          <SpotlightCard className="proof-card" tilt={false}>
            <div className="proof-card-head">
              <span className="card-icon coach"><Sparkles size={18} strokeWidth={1.8} /></span>
              <div>
                <h3 className="card-title">STAR 重写</h3>
                <p className="card-desc">教练把模糊的回答，重写成有背景、有行动、有结果的故事。</p>
              </div>
            </div>
            <StarRewrite />
          </SpotlightCard>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- Final CTA ---------------- */
export function CTA() {
  return (
    <section className="cta-section" id="start">
      <Reveal y={34}>
        <div className="cta-panel">
          <div className="cta-glow" aria-hidden="true" />
          <span className="cta-eyebrow"><ShinyText>READY WHEN YOU ARE</ShinyText></span>
          <h2 className="cta-title"><GradientText>准备好拿下下一个 Offer 了吗？</GradientText></h2>
          <p className="cta-sub">打开 Offer Catcher，上传简历，开始第一场练习。</p>
          <div className="cta-actions">
            <a className="btn btn-light" href={PRODUCT_URL}>打开 Offer Catcher <ArrowUpRight size={16} /></a>
            {!isNative() && (
              <a className="btn btn-outline-light" href={APK_URL} download>下载安卓 App <Download size={16} /></a>
            )}
            <a className="btn btn-outline-light" href="#features">再看看功能</a>
          </div>
          <p className="cta-note">本地运行 · 无需注册 · 隐私优先</p>
        </div>
      </Reveal>
    </section>
  )
}

/* ---------------- Footer ---------------- */
export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <a className="brand" href="#top">
          <img src={ICON} alt="" className="brand-icon" />
          <span className="brand-name">Offer Catcher</span>
        </a>
        <p className="footer-tag">AI 面试陪练 · 本地证据引擎</p>
        <div className="footer-links">
          <a href="#features">功能</a>
          <a href="#workflow">流程</a>
          <a href="#proof">评分</a>
          <a href={PRODUCT_URL}>打开产品</a>
        </div>
      </div>
      <div className="footer-base">© 2026 Offer Catcher · 把每一次面试，练成一次 Offer。</div>
    </footer>
  )
}
