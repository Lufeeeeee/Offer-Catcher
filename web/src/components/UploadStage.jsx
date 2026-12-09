import { useState } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowRight, ClipboardPaste, History, Loader2, Play, Sparkles, UploadCloud, Wand2, Zap } from 'lucide-react'

export default function UploadStage({ parsing, parseInfo, fileName, error, onSample, onLoadSample, onAgent, onFile, onDrop, onPasteResume, onHistory }) {
  const [resumeText, setResumeText] = useState('')
  return (
    <motion.section
      key="upload"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="overflow-hidden rounded-[24px] border border-line bg-white shadow-card"
    >
      <div className="border-b border-line px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-paper px-3 py-1.5 text-[12px] font-medium text-muted">
          <Sparkles size={13} className="text-accent" />
          AI 面试陪练智能体
        </div>
        <h1 className="max-w-[620px] text-[32px] font-bold leading-[1.18] tracking-[-0.045em] text-ink sm:text-[42px]">
          把每一次面试，<br />变成有准备的对话。
        </h1>
        <p className="mt-4 max-w-[540px] text-sm leading-7 text-muted">
          上传 PDF、粘贴文本或使用历史简历，再选择面试语境与难度。从定向追问到证据复盘，练习怎么说清楚自己的经历。
        </p>
        {!parsing && (
          <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onAgent}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(81,87,217,0.22)] transition-all hover:-translate-y-0.5 hover:opacity-90 sm:w-auto"
            >
              <Wand2 size={16} />
              没有简历？让 Agent 帮我做一份
              <ArrowRight size={15} />
            </button>
            <span className="text-[12px] leading-5 text-muted">157 款原版模板 · 润色扩写 · 可下载 Word</span>
          </div>
        )}
      </div>

      <div className="p-6 sm:p-10">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold tracking-[-0.02em]">选择本次练习的简历</h2>
            <p className="mt-1 text-xs text-muted">PDF 与文本都在设备上解析</p>
          </div>
          <span className="font-display text-[12px] font-medium text-[#80848d]">STEP 01</span>
        </div>

        {parsing ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-line bg-[#fafafb] px-6 text-center">
            <div className="relative h-[150px] w-[116px] overflow-hidden rounded-[12px] border border-line bg-white shadow-sm">
              <div className="absolute left-4 right-4 top-5 h-2 rounded-full bg-[#e8e9ed]" />
              <div className="absolute left-4 right-8 top-10 h-1.5 rounded-full bg-[#f0f1f3]" />
              <div className="absolute left-4 right-6 top-[54px] h-1.5 rounded-full bg-[#f0f1f3]" />
              <div className="absolute left-4 right-4 top-[78px] h-10 rounded-md bg-[#f4f4fa]" />
              <div className="scan-line absolute left-0 right-0 top-3 h-px bg-accent shadow-[0_0_12px_rgba(81,87,217,0.4)]" />
            </div>
            <div className="mt-5 flex items-center gap-2 text-sm font-medium">
              <Loader2 size={16} className="animate-spin text-accent" />
              正在解析简历
            </div>
            <p className="mt-2 max-w-full truncate text-xs text-muted">{fileName}</p>
            {parseInfo && <p className="mt-1 text-[12px] text-accent">{parseInfo}</p>}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <label
              htmlFor="resume-upload"
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
              className={onPasteResume
                ? 'group flex min-h-[210px] cursor-pointer flex-col items-center justify-center rounded-[18px] border border-dashed border-[#d5d7de] bg-[#fafafb] px-6 py-5 text-center transition-all hover:border-accent/50 hover:bg-[#f8f8fd] focus-within:border-accent'
                : 'group flex min-h-[210px] cursor-pointer flex-col items-center justify-center rounded-[18px] border border-dashed border-[#d5d7de] bg-[#fafafb] px-6 py-5 text-center transition-all hover:border-accent/50 hover:bg-[#f8f8fd] focus-within:border-accent md:col-span-2'}
            >
              <input
                id="resume-upload"
                type="file"
                accept=".pdf,application/pdf"
                className="sr-only"
                onChange={(event) => {
                  onFile(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-white text-accent shadow-sm">
                <UploadCloud size={22} strokeWidth={1.7} />
              </span>
              <span className="mt-3 text-sm font-semibold">拖入 PDF，或点击选择文件</span>
              <span className="mt-2 text-xs leading-5 text-muted">从文件中提取项目、技能与经历</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
                浏览文件 <ArrowRight size={13} />
              </span>
            </label>
            {onPasteResume && (
              <form onSubmit={(event) => { event.preventDefault(); if (resumeText.trim()) onPasteResume(resumeText) }} className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-white p-4">
                <label htmlFor="resume-paste" className="flex items-center gap-2 text-sm font-semibold"><ClipboardPaste size={17} className="text-accent" /> 粘贴简历文本</label>
                <textarea
                  id="resume-paste"
                  value={resumeText}
                  onChange={(event) => setResumeText(event.target.value)}
                  rows={4}
                  placeholder="粘贴教育、技能、项目和工作经历，尽量保留原有分段。"
                  className="min-h-[108px] w-full flex-1 resize-y rounded-xl border border-line bg-[#fafafb] px-3 py-2 text-sm leading-6 focus:border-accent"
                />
                <button type="submit" disabled={!resumeText.trim()} className="inline-flex min-h-[40px] items-center justify-center gap-1.5 self-end rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40">
                  使用这段文本 <ArrowRight size={13} />
                </button>
              </form>
            )}
          </div>
        )}

        {!parsing && onHistory && (
          <button type="button" onClick={onHistory} className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-line px-3.5 py-2 text-xs font-medium text-ink hover:border-accent/50 hover:text-accent">
            <History size={15} /> 使用历史简历
          </button>
        )}

        {error && (
          <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#b34848]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        {!parsing && (
          <div className="mt-5 flex flex-col items-center justify-between gap-3 rounded-[14px] bg-paper px-4 py-3 sm:flex-row">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Zap size={14} className="text-accent" />
              没有简历文件？用示例体验自动解析、模拟问答与练习复盘
            </div>
            <div className="flex items-center gap-2">
              {onLoadSample && (
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-sm ring-1 ring-line transition-colors hover:text-accent"
                >
                  载入示例简历 <ArrowRight size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={onSample}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-sm ring-1 ring-line transition-colors hover:text-accent"
              >
                播放演示简历 <Play size={13} fill="currentColor" />
              </button>
            </div>
          </div>
        )}

      </div>
    </motion.section>
  )
}
