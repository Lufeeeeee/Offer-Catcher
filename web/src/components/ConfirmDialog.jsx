import { AnimatePresence, motion } from 'framer-motion'
import { Sparkles, X } from 'lucide-react'
import { useDialogFocus } from '../lib/dialogFocus'

export default function ConfirmDialog({ open, onCancel, onConfirm, settings }) {
  const { panelRef, onKeyDown } = useDialogFocus(open, onCancel)
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="取消结束面试" onClick={onCancel} className="absolute inset-0 bg-ink/35 backdrop-blur-sm" />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="end-title"
            tabIndex={-1}
            onKeyDown={onKeyDown}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            className="oc-dialog max-w-[420px] focus:outline-none"
          >
            <button type="button" onClick={onCancel} className="absolute right-5 top-5 text-muted hover:text-ink" aria-label="关闭">
              <X size={18} />
            </button>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-coach-soft text-coach"><Sparkles size={19} /></span>
            <h2 id="end-title" className="mt-5 text-lg font-semibold tracking-[-0.025em]">结束面试，进入教练复盘？</h2>
            <p className="mt-2 text-xs leading-6 text-muted">
              结束后将停止本轮作答，并根据{settings?.companyMode === 'company' ? ` ${settings.company} 模拟面试` : '本次通用面试'}的对话记录生成报告。
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={onCancel} className="min-h-11 flex-1 rounded-control border border-line text-xs font-medium text-muted hover:bg-paper">继续面试</button>
              <button type="button" onClick={onConfirm} className="min-h-11 flex-1 rounded-control bg-ink text-xs font-medium text-white hover:bg-ink-2">结束并复盘</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
