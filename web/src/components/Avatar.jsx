import { motion, useReducedMotion } from 'framer-motion'

// 原创自绘 SVG 角色：面试官agent 与复盘教练agent
// state: idle | speaking | listening | thinking | recording | reviewing
// tier: 1-4，影响面试官眉形、嘴型与背景气压

const SKIN = '#f6d3ae'
const SKIN_SHADOW = '#e8b98d'
const INK = '#191b20'

const TIER_BG = { 1: '#edf3fb', 2: '#f0f1f6', 3: '#f1eef9', 4: '#f9eded' }

function Eyes({ cx1, cx2, cy, thinking, reviewing, reduce }) {
  return (
    <g className="avatar-eyes" style={{ transform: `translateY(${reviewing ? 3 : thinking ? -3.5 : 0}px)` }}>
      {[cx1, cx2].map((cx) => (
        <motion.ellipse
          key={cx}
          cx={cx}
          cy={cy}
          rx="3.2"
          ry="4.2"
          fill={INK}
          initial={{ ry: 4.2 }}
          animate={reduce ? { ry: 4.2 } : { ry: [4.2, 4.2, 0.4, 4.2] }}
          transition={reduce ? undefined : { duration: 4.4, repeat: Infinity, times: [0, 0.9, 0.94, 1], ease: 'easeInOut' }}
        />
      ))}
    </g>
  )
}

function Mouth({ state, tier, role, reduce }) {
  if (state === 'speaking') {
    return (
      <motion.ellipse
        cx="110"
        cy="119"
        rx="6"
        ry="1.5"
        fill="#8a4f3d"
        initial={{ ry: 1.5 }}
        animate={reduce ? { ry: 3 } : { ry: [1.5, 5, 2.5, 6, 1.5] }}
        transition={reduce ? undefined : { duration: 0.55, repeat: Infinity, ease: 'easeInOut' }}
      />
    )
  }
  if (state === 'thinking') {
    return <circle cx="112" cy="119" r="2.6" fill="#b3705a" />
  }
  if (state === 'reviewing') {
    return <path d="M 104 118 Q 110 120 116 118" stroke="#b3705a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  }
  if (role === 'coach' || state === 'listening' || state === 'recording' || tier === 1) {
    return <path d="M 102 116 Q 110 124 118 116" stroke="#b3705a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
  }
  if (tier >= 4) {
    return <path d="M 102 119 L 118 119" stroke="#a05a48" strokeWidth="2.6" strokeLinecap="round" />
  }
  return <path d="M 103 118 Q 110 121 117 118" stroke="#b3705a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
}

function ThoughtBubble({ reduce }) {
  return (
    <g>
      <circle cx="164" cy="56" r="4" fill="white" stroke="#d9dbe2" strokeWidth="1.5" />
      <circle cx="174" cy="42" r="6" fill="white" stroke="#d9dbe2" strokeWidth="1.5" />
      <g className="avatar-thought-float">
        <circle cx="190" cy="24" r="12" fill="white" stroke="#d9dbe2" strokeWidth="1.5" />
        {[184, 190, 196].map((cx, index) => (
          <motion.circle
            key={cx}
            cx={cx}
            cy="24"
            r="1.8"
            fill="#8d9099"
            animate={reduce ? { opacity: 0.8 } : { opacity: [0.2, 1, 0.2] }}
            transition={reduce ? undefined : { duration: 1.1, repeat: Infinity, delay: index * 0.18 }}
          />
        ))}
      </g>
    </g>
  )
}

function SoundArcs({ reduce, color = '#5157d9' }) {
  return (
    <g>
      {[0, 1, 2].map((index) => (
        <motion.path
          key={index}
          d={`M ${158 + index * 7} ${86 - index * 3} Q ${168 + index * 7} ${98} ${158 + index * 7} ${110 + index * 3}`}
          stroke={color}
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
          animate={reduce ? { opacity: 0.6 } : { opacity: [0.1, 0.85, 0.1] }}
          transition={reduce ? undefined : { duration: 1.3, repeat: Infinity, delay: index * 0.22 }}
        />
      ))}
    </g>
  )
}

function ActionHands({ state }) {
  if (state === 'thinking') {
    return (
      <g
        className="avatar-thinking-hand"
        style={{ transformBox: 'view-box', transformOrigin: '148px 202px' }}
      >
        <path d="M 151 204 C 158 184 150 163 135 148" stroke="#282c34" strokeWidth="18" fill="none" strokeLinecap="round" />
        <path d="M 136 149 L 131 141" stroke="#fbfbf8" strokeWidth="11" strokeLinecap="round" />
        <path d="M 132 143 C 128 137 125 133 122 129" stroke={SKIN} strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M 119 136 C 115 132 116 125 120 122 C 124 119 129 122 130 127 C 132 132 128 138 124 140 Z" fill={SKIN} />
        <path d="M 120 126 L 117 121 M 124 125 L 122 119 M 121 133 Q 125 135 128 132" stroke={SKIN_SHADOW} strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </g>
    )
  }
  if (state === 'speaking') {
    return (
      <g
        className="avatar-speaking-hand"
        style={{ transformBox: 'view-box', transformOrigin: '151px 203px' }}
      >
        <path d="M 151 203 C 165 191 176 178 181 164" stroke="#282c34" strokeWidth="18" fill="none" strokeLinecap="round" />
        <path d="M 181 165 L 184 159" stroke="#fbfbf8" strokeWidth="11" strokeLinecap="round" />
        <path d="M 184 156 C 181 153 181 149 183 146 L 183 141 C 183 138 186 138 187 141 L 188 145 L 190 137 C 191 134 194 135 194 138 L 193 145 L 197 141 C 199 139 201 142 199 144 L 194 152 C 192 156 188 159 184 156 Z" fill={SKIN} />
        <path d="M 184 148 Q 188 146 191 151 M 188 145 L 190 147 M 193 145 L 194 147" stroke={SKIN_SHADOW} strokeWidth="1.3" fill="none" strokeLinecap="round" />
      </g>
    )
  }
  return null
}

function DocumentPose() {
  return (
    <g
      className="avatar-document"
      style={{ transformBox: 'view-box', transformOrigin: '110px 184px' }}
    >
      <path d="M 58 204 C 63 184 74 177 86 178 M 162 204 C 157 184 146 177 134 178" stroke="#282c34" strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d="M 77 180 L 84 178 M 136 178 L 143 180" stroke="#fbfbf8" strokeWidth="10" strokeLinecap="round" />
      <rect x="78" y="157" width="66" height="51" rx="5" fill="white" stroke="#cfd3dc" strokeWidth="2" />
      <path d="M 87 169 H 127 M 87 178 H 132 M 87 187 H 119" stroke="#a4aab5" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M 75 199 C 76 194 82 193 86 196 L 89 202 L 77 206 Z M 145 199 C 144 194 138 193 134 196 L 131 202 L 143 206 Z" fill={SKIN} />
      <path d="M 79 198 L 84 201 M 141 198 L 136 201" stroke={SKIN_SHADOW} strokeWidth="1.4" strokeLinecap="round" />
      <path
        className="avatar-pen"
        d="M 135 157 L 148 181"
        stroke="#5157d9" strokeWidth="3" strokeLinecap="round"
      />
    </g>
  )
}

function Interviewer({ state, tier, reduce }) {
  const listening = state === 'listening' || state === 'recording'
  const browRotate = { 1: -5, 2: 0, 3: 6, 4: 13 }[tier] || 0
  const headPose = state === 'thinking'
    ? 'translateY(-2px) rotate(3deg)'
    : listening
      ? 'translateX(2px) rotate(-4deg)'
      : state === 'reviewing'
        ? 'translateY(2px) rotate(4deg)'
        : 'translateY(0px) rotate(0deg)'

  return (
    <>
      <motion.circle
        cx="110" cy="118" r="96"
        animate={{ fill: TIER_BG[tier] || TIER_BG[2] }}
        transition={{ duration: 0.5 }}
      />
      {state === 'recording' && (
        <circle
          className="avatar-record-ring"
          cx="110" cy="118" r="96" fill="none" stroke="#c25b5b" strokeWidth="2"
          style={{ transformBox: 'view-box', transformOrigin: '110px 118px' }}
        />
      )}

      {/* 身体：呼吸起伏，倾听时轻微前倾；平色驳领与领片增强职业感 */}
      <g className={listening ? 'avatar-body-listening' : 'avatar-body-breathing'}>
        <path d="M 98 122 H 122 L 124 151 C 120 158 100 158 96 151 Z" fill={SKIN} />
        <path d="M 98 124 C 103 135 117 135 122 124 L 123 137 C 116 144 104 144 97 137 Z" fill={SKIN_SHADOW} opacity="0.42" />
        <path d="M 34 230 C 37 196 52 175 79 163 L 98 156 H 122 L 141 163 C 168 175 183 196 186 230 Z" fill="#282c34" />
        <path d="M 141 163 C 168 175 183 196 186 230 H 151 C 153 201 149 179 141 163 Z" fill="#20242b" />
        <path d="M 96 156 L 110 184 L 124 156 L 121 204 H 99 Z" fill="#fbfbf8" />
        <path d="M 96 156 L 110 184 L 96 179 L 87 163 Z M 124 156 L 110 184 L 124 179 L 133 163 Z" fill="white" />
        <path d="M 87 162 L 110 190 L 91 183 L 82 169 Z M 133 162 L 110 190 L 129 183 L 138 169 Z" fill="#1b1f26" />
        <path d="M 105 163 L 110 159 L 115 163 L 113 170 H 107 Z" fill="#4147c4" />
        <path d="M 107 170 H 113 L 117 199 L 110 205 L 103 199 Z" fill="#5157d9" />
        <path d="M 110 170 H 113 L 117 199 L 110 205 Z" fill="#454bc0" opacity="0.7" />
        <path d="M 72 187 L 78 184 L 86 186 L 85 192 L 73 194 Z" fill="white" opacity="0.92" />
        <path d="M 75 187 L 79 189 L 83 186" stroke="#d9dbe2" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <path d="M 48 213 Q 54 188 72 176 M 172 213 Q 166 188 148 176" stroke="#383d47" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.65" />
        {tier >= 4 && <circle cx="132" cy="180" r="3.4" fill="#c25b5b" />}
      </g>

      <ActionHands state={state} />
      {state === 'reviewing' && <DocumentPose />}

      {/* 头部：提问点头 / 倾听侧倾 / 思考微抬 / 整理低头 */}
      <g
        className={`avatar-head ${state === 'speaking' && !reduce ? 'avatar-head-speaking' : ''}`}
        style={{ transformBox: 'view-box', transformOrigin: '110px 132px', transform: headPose }}
      >
        {/* 耳形与柔和下颌：保留原头部包络，避免动作时颈部露缝 */}
        <path d="M 77 93 C 70 88 66 92 67 101 C 68 109 72 114 78 111 L 80 103 Z" fill={SKIN} />
        <path d="M 143 93 C 150 88 154 92 153 101 C 152 109 148 114 142 111 L 140 103 Z" fill={SKIN} />
        <path d="M 72 98 Q 75 95 77 101 M 148 98 Q 145 95 143 101" stroke={SKIN_SHADOW} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <path d="M 110 54 C 89 54 76 66 75 86 L 77 105 C 79 125 91 139 110 141 C 129 139 141 125 143 105 L 145 86 C 144 66 131 54 110 54 Z" fill={SKIN} />
        <path d="M 136 69 C 143 82 142 105 135 119 C 130 130 121 137 110 141 C 126 139 139 126 143 105 L 145 86 C 144 79 141 73 136 69 Z" fill={SKIN_SHADOW} opacity="0.24" />
        <ellipse cx="86" cy="111" rx="5" ry="2.6" fill="#efad96" opacity="0.2" />
        <ellipse cx="134" cy="111" rx="5" ry="2.6" fill="#efad96" opacity="0.2" />

        {/* 侧分短发：后发轮廓、刘海与短鬓角 */}
        <path d="M 74 93 C 70 72 77 53 96 44 C 115 35 137 44 145 61 C 149 69 149 82 146 95 L 140 82 C 137 72 132 65 125 62 C 114 69 99 71 87 64 C 80 70 77 80 74 93 Z" fill="#292e36" />
        <path d="M 87 64 C 94 52 106 46 121 47 C 109 49 98 56 92 66 Z" fill="#454b56" opacity="0.72" />
        <path d="M 87 64 C 99 70 114 68 125 62 C 119 71 103 76 89 70 Z" fill="#292e36" />
        <path d="M 75 80 L 74 99 L 79 104 L 81 82 Z M 145 80 L 146 99 L 141 104 L 139 82 Z" fill="#292e36" />
        <path d="M 91 55 C 99 48 109 45 118 46" stroke="#58606b" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.5" />

        {/* 眉毛：难度越高越凌厉 */}
        <g className="avatar-brow" style={{ transformBox: 'view-box', transformOrigin: '94px 78px', transform: `rotate(${browRotate}deg)` }}>
          <path d="M 85 79 Q 94 75 103 78" stroke="#30343b" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
        <g className="avatar-brow" style={{ transformBox: 'view-box', transformOrigin: '126px 78px', transform: `rotate(${-browRotate}deg)` }}>
          <path d="M 117 78 Q 126 75 135 79" stroke="#30343b" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>

        {/* 轻盈方框眼镜：独立鼻梁、镜腿与短反光 */}
        <rect x="82" y="86" width="27" height="22" rx="6" fill="white" fillOpacity="0.16" stroke={INK} strokeWidth="2.2" />
        <rect x="111" y="86" width="27" height="22" rx="6" fill="white" fillOpacity="0.16" stroke={INK} strokeWidth="2.2" />
        <path d="M 109 93 Q 110 91 111 93 M 82 91 L 75 89 M 138 91 L 145 89" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M 87 91 L 91 88 M 116 91 L 120 88" stroke="white" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        <path d="M 90 92 Q 96 89 102 92 M 118 92 Q 124 89 130 92" stroke="#7b5b47" strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.35" />

        <Eyes cx1={96} cx2={124} cy={97} thinking={state === 'thinking'} reviewing={state === 'reviewing'} reduce={reduce} />
        <path d="M 110 100 C 108 105 108 109 112 110" stroke={SKIN_SHADOW} strokeWidth="2" fill="none" strokeLinecap="round" />
        <Mouth state={state} tier={tier} role="interviewer" reduce={reduce} />
      </g>

      {listening && <SoundArcs reduce={reduce} color={state === 'recording' ? '#c25b5b' : '#5157d9'} />}
      {state === 'thinking' && <ThoughtBubble reduce={reduce} />}
    </>
  )
}

function Coach({ state, reduce }) {
  const listening = state === 'listening' || state === 'recording'
  return (
    <>
      <circle cx="110" cy="118" r="96" fill="#eef7f2" />
      <motion.g
        animate={reduce ? {} : { y: [0, 1.6, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <rect x="99" y="124" width="22" height="34" rx="9" fill={SKIN_SHADOW} />
        <path d="M 36 230 C 38 186 66 158 110 156 C 154 158 182 186 184 230 Z" fill="#287a5b" />
        <path d="M 96 156 L 110 192 L 124 156 Z" fill="white" />
        <path d="M 96 156 L 110 192 L 100 158 Z" fill="#21684d" opacity="0.5" />
        <circle cx="110" cy="176" r="2.6" fill="#d9a441" />
      </motion.g>

      <motion.g
        animate={{ rotate: listening ? -3 : state === 'thinking' ? 2 : 0 }}
        transition={{ duration: 0.4 }}
        style={{ transformBox: 'view-box', transformOrigin: '110px 132px' }}
      >
        <circle cx="72" cy="100" r="6.5" fill={SKIN} />
        <circle cx="148" cy="100" r="6.5" fill={SKIN} />
        <ellipse cx="110" cy="98" rx="38" ry="42" fill={SKIN} />
        {/* 丸子头 */}
        <circle cx="110" cy="40" r="13" fill="#4a3f35" />
        <path d="M 72 94 C 68 54 92 42 110 42 C 128 42 152 54 148 94 C 144 72 136 62 126 60 C 112 68 100 68 92 60 C 82 64 76 76 72 94 Z" fill="#4a3f35" />
        <path d="M 72 94 C 74 104 76 110 80 116" stroke="#4a3f35" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M 148 94 C 146 104 144 110 140 116" stroke="#4a3f35" strokeWidth="5" fill="none" strokeLinecap="round" />

        <path d="M 84 79 Q 94 75 104 78" stroke="#4a3f35" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M 116 78 Q 126 75 136 79" stroke="#4a3f35" strokeWidth="3" fill="none" strokeLinecap="round" />

        {/* 圆框眼镜 */}
        <circle cx="96" cy="97" r="12" fill="white" fillOpacity="0.25" stroke="#6b5d4f" strokeWidth="2" />
        <circle cx="124" cy="97" r="12" fill="white" fillOpacity="0.25" stroke="#6b5d4f" strokeWidth="2" />
        <path d="M 108 96 L 112 96 M 84 94 L 74 91 M 136 94 L 146 91" stroke="#6b5d4f" strokeWidth="2" strokeLinecap="round" />

        <Eyes cx1={96} cx2={124} cy={97} thinking={state === 'thinking'} reduce={reduce} />
        <ellipse cx="85" cy="110" rx="5" ry="3" fill="#f0b39a" opacity="0.55" />
        <ellipse cx="135" cy="110" rx="5" ry="3" fill="#f0b39a" opacity="0.55" />
        <path d="M 110 100 C 108 106 108 108 111 110" stroke={SKIN_SHADOW} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <Mouth state={state} tier={1} role="coach" reduce={reduce} />
      </motion.g>

      {listening && <SoundArcs reduce={reduce} color="#287a5b" />}
      {state === 'thinking' && <ThoughtBubble reduce={reduce} />}
    </>
  )
}

const ACTION_LABELS = {
  idle: '等待中', speaking: '正在提问', listening: '正在倾听', thinking: '正在思考', recording: '正在聆听录音', reviewing: '正在整理回答',
}

export default function Avatar({ role = 'interviewer', state = 'idle', tier = 2, className = '' }) {
  const reduce = useReducedMotion()
  const name = role === 'coach' ? '复盘教练agent' : '面试官agent'
  return (
    <svg viewBox="0 0 220 232" className={className} role="img" aria-label={`${name}${ACTION_LABELS[state] || ACTION_LABELS.idle}`}>
      {role === 'coach' ? <Coach state={state} reduce={reduce} /> : <Interviewer state={state} tier={tier} reduce={reduce} />}
    </svg>
  )
}
