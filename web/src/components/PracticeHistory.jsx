import { useEffect, useId, useRef, useState } from 'react'
import { History, Trash2, X } from 'lucide-react'

const control = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line px-3 py-2 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const quiet = `${control} bg-white text-ink hover:bg-paper`
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

function entryDate(entry) {
  const date = new Date(entry.completedAt ?? entry.createdAt ?? NaN)
  return Number.isFinite(date.valueOf()) ? { iso: date.toISOString(), label: dateFormatter.format(date) } : null
}

export default function PracticeHistory({ entries = [], onOpen, onDelete, onClose, storageError, open = true }) {
  const dialog = useRef(null)
  const headingId = useId()
  const descriptionId = useId()
  const [pending, setPending] = useState(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
    return () => { if (element.open) element.close() }
  }, [open])

  const close = () => {
    setPending(null)
    onClose?.()
  }
  const rows = Array.isArray(entries) ? entries : []

  return (
    <dialog
      ref={dialog} aria-labelledby={headingId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); close() }}
      onClick={(event) => { if (event.target === event.currentTarget) close() }}
      className="m-auto max-h-[90vh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-[22px] bg-white p-0 text-ink shadow-float backdrop:bg-ink/40"
    >
      <div className="px-5 py-6 sm:px-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={headingId} className="flex items-center gap-2 text-xl font-semibold tracking-tight"><History aria-hidden="true" size={20} className="text-coach" /> 练习历史</h2>
            <p id={descriptionId} className="mt-1.5 text-sm leading-6 text-muted">只在当前浏览器保留近期面试复盘。回看不影响正在进行的练习。</p>
          </div>
          <button type="button" onClick={close} className={`${quiet} shrink-0`} aria-label="关闭练习历史"><X aria-hidden="true" size={16} /></button>
        </div>

        {storageError && (
          <p role="status" className="mt-4 rounded-lg border border-[#e5d8c5] bg-[#fbf6ee] p-3 text-xs leading-5 text-[#6f5127]">
            浏览器未能更新练习历史。现有记录不受影响；请检查存储权限或空间后再试。
          </p>
        )}
        {rows.length === 0 ? (
          <p className="mt-5 border-t border-line py-4 text-sm leading-6 text-muted">还没有保存的复盘。完成一场非演示面试练习后，就可以在这里回看。</p>
        ) : (
          <ol className="mt-5 divide-y divide-line border-y border-line">
            {rows.map((entry) => {
              const date = entryDate(entry)
              const role = entry.settings?.role
              const company = entry.settings?.companyMode === 'company' ? entry.settings?.company : null
              const title = [company, role].filter(Boolean).join(' / ') || '通用面试'
              const rounds = Array.isArray(entry.rounds) ? entry.rounds.filter((round) => typeof round?.a === 'string' && round.a.trim()).length : 0
              return (
                <li key={entry.id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-52">
                      <h3 className="break-words text-sm font-semibold text-ink">{title}</h3>
                      <p className="mt-1 text-xs text-muted">
                        {date && <><time dateTime={date.iso}>{date.label}</time><span aria-hidden="true">　/　</span></>}{rounds} 轮回答
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {onOpen && <button type="button" onClick={() => { setPending(null); onOpen(entry) }} className={`${control} border-transparent bg-ink text-white hover:bg-[#303239]`}>回看复盘</button>}
                      {onDelete && <button type="button" className={quiet} onClick={() => setPending(entry.id)} aria-label={`删除 ${title} 的练习记录`} aria-expanded={pending === entry.id}><Trash2 aria-hidden="true" size={14} /> 删除</button>}
                    </div>
                  </div>
                  {pending === entry.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-paper p-2.5">
                      <p className="mr-auto text-xs leading-5 text-muted">删除这次复盘及其重练记录？</p>
                      <button type="button" onClick={() => setPending(null)} className={quiet}>保留</button>
                      <button type="button" onClick={() => { setPending(null); onDelete(entry.id) }} className={`${control} border-[#a3504c] bg-white text-[#842f2b] hover:bg-[#fbf0ee]`}>确认删除</button>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </dialog>
  )
}
