import { useState } from 'react'
import { AlertTriangle, ArrowRight, ClipboardPaste, FileText, History, Play, UploadCloud, Wand2 } from 'lucide-react'
import { RESUME_ACCEPT } from '../lib/readResumeFile'
import './practiceStages.css'

export default function UploadStage({ parsing, parseInfo, fileName, error, onSample, onLoadSample, onAgent, onFile, onDrop, onPasteResume, onHistory }) {
  const [resumeText, setResumeText] = useState('')
  return (
    <section className="practice-stage-enter oc-panel mx-auto max-w-[960px] p-5 sm:p-8">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl">选择本次练习的简历</h1>
          <p className="mt-2 text-sm leading-6 text-muted">PDF、Word 与文本都在设备上解析。下一步选择面试语境和难度。</p>
        </div>
        <span className="oc-chip shrink-0">步骤 1 / 2</span>
      </header>

      {parsing ? (
        <div role="status" className="oc-inset flex min-w-0 items-center gap-4 px-4 py-8 sm:px-6">
          <FileText aria-hidden="true" size={28} className="shrink-0 text-accent" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{parseInfo || '正在解析简历…'}</p>
            {fileName && <p className="mt-1 text-xs leading-5 text-muted [overflow-wrap:anywhere]">{fileName}</p>}
          </div>
        </div>
      ) : (
        <>
          <div className={onPasteResume ? 'grid gap-3 md:grid-cols-2' : ''}>
            <label
              htmlFor="resume-upload"
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
              className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-inset border border-dashed border-accent/50 bg-accent-soft px-5 py-5 text-center transition-colors hover:border-accent focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent sm:min-h-48"
            >
              <input
                id="resume-upload"
                type="file"
                accept={RESUME_ACCEPT}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onFile(file)
                  event.target.value = ''
                }}
              />
              <UploadCloud aria-hidden="true" size={25} strokeWidth={1.7} className="text-accent" />
              <span className="mt-3 text-base font-semibold">拖入 PDF / Word / TXT，或点击选择文件</span>
              <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent">浏览文件 <ArrowRight size={13} /></span>
            </label>
            {onPasteResume && (
              <form onSubmit={(event) => { event.preventDefault(); if (resumeText.trim()) onPasteResume(resumeText) }} className="flex min-w-0 flex-col gap-2 rounded-inset border border-line bg-white p-4">
                <label htmlFor="resume-paste" className="flex items-center gap-2 text-sm font-semibold"><ClipboardPaste size={17} className="text-accent" /> 粘贴简历文本</label>
                <textarea
                  id="resume-paste"
                  value={resumeText}
                  onChange={(event) => setResumeText(event.target.value)}
                  rows={3}
                  placeholder="粘贴教育、技能、项目和工作经历，尽量保留原有分段。"
                  className="min-h-20 w-full flex-1 resize-y rounded-control border border-line bg-surface-2 px-3 py-2 text-sm leading-6 placeholder:text-text-subtle focus:border-accent"
                />
                <button type="submit" disabled={!resumeText.trim()} className="oc-btn oc-btn-primary self-end disabled:opacity-50">
                  使用这段文本 <ArrowRight size={13} />
                </button>
              </form>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-xs leading-5 text-danger">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {onHistory && <button type="button" onClick={onHistory} className="oc-btn oc-btn-ghost"><History size={15} /> 使用历史简历</button>}
            {onLoadSample && <button type="button" onClick={onLoadSample} className="oc-btn oc-btn-ghost"><FileText size={15} /> 载入示例简历</button>}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line pt-3">
            {onAgent && <button type="button" onClick={onAgent} className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-medium text-accent hover:underline"><Wand2 size={16} /> 没有简历？让 Agent 帮我做一份</button>}
            {onSample && <button type="button" onClick={onSample} className="inline-flex min-h-11 items-center gap-1.5 rounded text-xs font-medium text-muted hover:text-ink"><Play size={13} /> 播放演示简历</button>}
          </div>
        </>
      )}
    </section>
  )
}
