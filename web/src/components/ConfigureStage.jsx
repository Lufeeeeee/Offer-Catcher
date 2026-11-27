import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Code2,
  FileCheck2,
  Flame,
  Gauge,
  GraduationCap,
  LockKeyhole,
  ShieldCheck,
  Skull,
  Sprout,
  Target,
  Wand2,
} from 'lucide-react'
import { DIFFICULTIES } from '../lib/engine'
import { cx } from '../lib/utils'

const DIFF_ICONS = { auto: Wand2, novice: Sprout, medium: Gauge, senior: Flame, hell: Skull }

export default function ConfigureStage({ summary, fileName, mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty, onStart }) {
  const valid = mode === 'general' || (company.trim() && role.trim())
  const project = summary?.projects?.[0]

  return (
    <motion.section
      key="configure"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="space-y-5"
    >
      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eef8f2] text-coach">
              <FileCheck2 size={21} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold">简历解析完成</h1>
                <span className="rounded-full bg-[#eef8f2] px-2 py-0.5 text-[11px] font-medium text-coach">已读取 {summary?.charCount || 0} 字</span>
              </div>
              <p className="mt-1 max-w-[360px] truncate text-xs text-muted">{fileName} · {summary?.name || '候选人'}</p>
            </div>
          </div>
          <span className="font-display text-[12px] font-medium text-[#80848d]">RESUME SUMMARY</span>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-[14px] border border-line bg-[#fafafb] p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <GraduationCap size={15} /> 教育背景
            </div>
            <p className="mt-2 text-sm font-medium leading-6">{summary?.education || '未提及'}</p>
          </div>
          <div className="rounded-[14px] border border-line bg-[#fafafb] p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-muted">
              <Code2 size={15} /> 核心技能
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {summary?.skills?.length
                ? summary.skills.map((skill) => (
                  <span key={skill} className="rounded-md bg-white px-2 py-1 text-[12px] font-medium ring-1 ring-line">{skill}</span>
                ))
                : <span className="text-xs text-muted">未提及</span>}
            </div>
          </div>
        </div>

        <div className="mt-3 rounded-[14px] border border-[#e5e6f5] bg-[#f8f8fd] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-accent">
            <Briefcase size={15} /> 识别到代表性项目
          </div>
          {project ? (
            <>
              <p className="mt-2 text-sm font-semibold">{project.name}</p>
              <p className="mt-1.5 text-xs leading-6 text-muted">{project.detail || '未提供细节'}</p>
            </>
          ) : (
            <p className="mt-2 text-xs text-muted">未提及 · 面试将从通用项目问题开始</p>
          )}
        </div>
      </div>

      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.025em]">选择面试语境</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">公司将作为模拟背景，不会调用或虚构其真实题库。</p>
          </div>
          <span className="font-display text-[12px] font-medium text-[#80848d]">STEP 02</span>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('general')}
            aria-pressed={mode === 'general'}
            className={cx(
              'relative rounded-[16px] border p-4 text-left transition-all',
              mode === 'general' ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]',
            )}
          >
            <div className="flex items-center justify-between">
              <span className={cx('flex h-9 w-9 items-center justify-center rounded-xl', mode === 'general' ? 'bg-accent text-white' : 'bg-paper text-muted')}>
                <Target size={17} />
              </span>
              {mode === 'general' && <CheckCircle2 size={17} className="text-accent" />}
            </div>
            <span className="mt-4 block text-sm font-semibold">不指定公司</span>
            <span className="mt-1 block text-xs leading-5 text-muted">通用面试 · 依据简历深入追问</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('company')}
            aria-pressed={mode === 'company'}
            className={cx(
              'relative rounded-[16px] border p-4 text-left transition-all',
              mode === 'company' ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]',
            )}
          >
            <div className="flex items-center justify-between">
              <span className={cx('flex h-9 w-9 items-center justify-center rounded-xl', mode === 'company' ? 'bg-accent text-white' : 'bg-paper text-muted')}>
                <Building2 size={17} />
              </span>
              {mode === 'company' && <CheckCircle2 size={17} className="text-accent" />}
            </div>
            <span className="mt-4 block text-sm font-semibold">指定公司</span>
            <span className="mt-1 block text-xs leading-5 text-muted">结合公司与目标岗位进行模拟</span>
          </button>
        </div>

        <AnimatePresence initial={false}>
          {mode === 'company' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="grid gap-3 pt-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-2 block text-xs font-medium text-muted">公司名称 <span className="text-accent">*</span></span>
                  <input
                    value={company}
                    onChange={(event) => setCompany(event.target.value)}
                    placeholder="例如：字节跳动"
                    className="h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm placeholder:text-[#b1b3ba] focus:border-accent"
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-xs font-medium text-muted">目标岗位 <span className="text-accent">*</span></span>
                  <input
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                    placeholder="例如：前端开发工程师"
                    className="h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm placeholder:text-[#b1b3ba] focus:border-accent"
                  />
                </label>
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-paper px-3.5 py-3 text-[12px] leading-5 text-muted">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                本面试为 AI 模拟练习，非该公司官方招聘流程。
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {mode === 'general' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <label className="block pt-4">
                <span className="mb-2 block text-xs font-medium text-muted">目标岗位（可选）</span>
                <input
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  placeholder="例如：供应链算法工程师 · 留空则按简历求职意向"
                  className="h-11 w-full rounded-xl border border-line bg-white px-3.5 text-sm placeholder:text-[#b1b3ba] focus:border-accent"
                />
              </label>
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-paper px-3.5 py-3 text-[12px] leading-5 text-muted">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                岗位决定提问主题库与「专业能力」维度；技术词优先判定，芯片设计/供应链算法/产品研发等工程师均按技术岗提问。
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.025em]">选择面试官难度</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">难度影响提问深度与追问强度，并作为最终评分的加成与上限：高档位答好加分、低档位设分数上限。自动模式会随你的回答质量动态升降。</p>
          </div>
          <span className="font-display text-[12px] font-medium text-[#80848d]">STEP 03</span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {DIFFICULTIES.map((item) => {
            const Icon = DIFF_ICONS[item.id]
            const selected = difficulty === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDifficulty(item.id)}
                aria-pressed={selected}
                className={cx(
                  'relative rounded-[16px] border p-3.5 text-left transition-all',
                  selected ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', selected ? 'bg-accent text-white' : 'bg-paper text-muted')}>
                    <Icon size={15} />
                  </span>
                  {selected && <CheckCircle2 size={15} className="text-accent" />}
                </div>
                <span className="mt-3 block text-xs font-semibold">{item.label}</span>
                <span className="mt-1 block text-[11px] leading-4 text-muted">{item.desc}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <LockKeyhole size={13} />
            开始后，本次面试语境与难度将锁定
          </div>
          <button
            type="button"
            disabled={!valid}
            onClick={onStart}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink px-6 text-sm font-medium text-white transition-all hover:bg-[#303239] disabled:cursor-not-allowed disabled:bg-[#d9dbe0] sm:w-auto"
          >
            开始模拟面试 <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </motion.section>
  )
}
