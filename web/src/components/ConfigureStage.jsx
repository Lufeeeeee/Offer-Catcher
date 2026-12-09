import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import VoiceControls from './VoiceControls'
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
  Plus,
  ShieldCheck,
  Skull,
  Sprout,
  Target,
  Trash2,
  Wand2,
} from 'lucide-react'
import { DIFFICULTIES } from '../lib/engine'
import { extractJdRequirements, isExactResumeExcerpt, MAX_JD_REQUIREMENTS, MAX_RESUME_EXCERPT, suggestResumeExcerpt } from '../lib/jobRequirements'
import { cx } from '../lib/utils'

const DIFF_ICONS = { auto: Wand2, novice: Sprout, medium: Gauge, senior: Flame, hell: Skull }
const JD_FIELD = 'min-h-[68px] w-full resize-y rounded-xl border border-line bg-white px-3 py-2 text-sm leading-6 focus:border-accent'
const EMPTY_REQUIREMENTS = []

function JobDescription({ jdText, setJdText, requirements, setRequirements, resumeText }) {
  const extract = () => {
    const extracted = extractJdRequirements(jdText)
    setRequirements((previous) => {
      const known = new Set(previous.map((row) => row.id))
      const added = extracted.filter((row) => !known.has(row.id)).slice(0, MAX_JD_REQUIREMENTS - previous.length)
      return [...previous, ...added.map((row) => ({ ...row, excerpt: suggestResumeExcerpt(row.text, resumeText) }))]
    })
  }
  const add = () => {
    const id = `manual-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`
    setRequirements((previous) => previous.length < MAX_JD_REQUIREMENTS ? [...previous, { id, source: '', text: '', excerpt: '' }] : previous)
  }
  const update = (id, patch) => setRequirements((previous) => previous.map((row) => row.id === id ? { ...row, ...patch } : row))
  const canAdd = requirements.length < MAX_JD_REQUIREMENTS
  const canExtract = canAdd && extractJdRequirements(jdText).some((row) => !requirements.some((current) => current.id === row.id))

  return (
    <section className="mt-6 space-y-4 border-t border-line pt-5" aria-labelledby="job-description-title">
      <div>
        <h3 id="job-description-title" className="text-sm font-semibold">真实岗位描述 <span className="ml-1 font-normal text-muted">可选</span></h3>
        <p id="job-description-help" className="mt-1 text-xs leading-5 text-muted">粘贴招聘信息后，从原文提取要求与简历片段。你可以修改或删除，面试将围绕保留的要求提问。</p>
      </div>
      <textarea
        value={jdText}
        onChange={(event) => setJdText(event.target.value)}
        aria-labelledby="job-description-title"
        aria-describedby="job-description-help"
        rows={4}
        className={JD_FIELD}
        placeholder="例如：任职要求：熟悉 React，有组件开发经验；能编写单元测试。"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={extract} disabled={!canExtract} className="min-h-[40px] rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
          提取要求原文
        </button>
        <button type="button" onClick={add} disabled={!canAdd} className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs font-medium hover:border-accent/50 disabled:opacity-50">
          <Plus size={13} /> 手动添加
        </button>
        <span className="text-xs text-muted">最多保留 {MAX_JD_REQUIREMENTS} 条 · 现有条目不会被替换</span>
        {canAdd && jdText.trim() && !requirements.length && !canExtract && <p className="w-full text-xs text-muted">未识别到可提取的要求。请手动摘录，或继续使用通用问题。</p>}
      </div>
      {requirements.length > 0 && (
        <ol className="divide-y divide-line rounded-[14px] border border-line bg-[#fafafb]">
          {requirements.map((row, index) => {
            const invalid = !!row.excerpt?.trim() && !isExactResumeExcerpt(row.excerpt, resumeText)
            const suggestion = suggestResumeExcerpt(row.text, resumeText)
            return (
              <li key={row.id} className="p-3 sm:p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">要求 {index + 1}</span>
                  <button type="button" aria-label={`移除要求 ${index + 1}`} onClick={() => setRequirements((previous) => previous.filter(({ id }) => id !== row.id))} className="inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 text-xs text-muted hover:bg-white hover:text-ink">
                    <Trash2 size={13} /> 移除
                  </button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="min-w-0">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-muted">岗位要求 <span className="font-normal">（可编辑）</span></span>
                      <textarea value={row.text} onChange={(event) => update(row.id, { text: event.target.value })} rows={2} className={JD_FIELD} />
                    </label>
                    {row.source && row.text.trim() !== row.source && (
                      <p className="mt-1.5 whitespace-pre-line break-words border-l-2 border-line pl-2 text-xs leading-5 text-muted">招聘原文：{row.source}</p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-muted">对应简历原文 <span className="font-normal">（可留空）</span></span>
                      <textarea
                        value={row.excerpt || ''}
                        onChange={(event) => update(row.id, { excerpt: event.target.value })}
                        rows={2}
                        maxLength={MAX_RESUME_EXCERPT}
                        placeholder="可粘贴简历中的一段连续原文"
                        aria-invalid={invalid || undefined}
                        aria-describedby={`excerpt-help-${row.id}`}
                        className={cx(JD_FIELD, invalid && 'border-[#b34848]')}
                      />
                    </label>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <p id={`excerpt-help-${row.id}`} className={cx('text-xs leading-5', invalid ? 'text-[#b34848]' : 'text-muted')}>
                        {invalid ? '未找到完全一致的简历原文，请更正或清空。' : suggestion ? '按关键词匹配，请核对是否相关。' : '未找到明显匹配，不代表你没有相关经验。'}
                      </p>
                      {suggestion && suggestion !== row.excerpt?.trim() && <button type="button" onClick={() => update(row.id, { excerpt: suggestion })} className="min-h-[28px] text-xs font-medium text-accent hover:underline">使用建议原文</button>}
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

export default function ConfigureStage({
  summary, fileName, mode, setMode, company, setCompany, role, setRole, difficulty, setDifficulty,
  jdText = '', setJdText, jdRequirements = EMPTY_REQUIREMENTS, setJdRequirements,
  onStart, voicePreferences, onVoicePreferencesChange,
}) {
  const [checkingMic, setCheckingMic] = useState(false)
  const resumeText = summary?.rawText || ''
  const valid = (mode === 'general' || (company.trim() && role.trim())) && !jdRequirements.some((row) => row.text?.trim() && row.excerpt?.trim() && !isExactResumeExcerpt(row.excerpt, resumeText))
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

        {setJdText && setJdRequirements && (
          <JobDescription jdText={jdText} setJdText={setJdText} requirements={jdRequirements} setRequirements={setJdRequirements} resumeText={resumeText} />
        )}
      </div>

      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.025em]">选择面试官难度</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">难度影响问题深度与追问强度，不改变复盘评价标准。自动模式会随你的回答质量调整难度。</p>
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

      <VoiceControls preferences={voicePreferences} onChange={onVoicePreferencesChange} microphoneTest onCheckActive={setCheckingMic} />
      <div className="rounded-[24px] border border-line bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <LockKeyhole size={13} />
            {checkingMic ? '结束麦克风测试后即可开始' : '开始后，本次面试语境与难度将锁定'}
          </div>
          <button
            type="button"
            disabled={!valid || checkingMic}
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
