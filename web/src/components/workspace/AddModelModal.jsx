// 添加模型弹窗：录入一个"配置好的模型"——显示名称 + 接口地址 + API Key + 模型标识 + 参考倍率。
// 兼容任意 OpenAI 兼容接口（/v1、裸域名、已带 /chat/completions 均可）。保存后加入模型目录，选中即加载该配置。
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Box, X } from 'lucide-react'
import { addModel } from '../../lib/modelCatalog.js'
import { useDialogFocus } from '../../lib/dialogFocus.js'

const fieldClass = 'min-h-11 w-full rounded-control border border-line bg-white px-3.5 text-xs placeholder:text-text-subtle focus:border-accent'

export default function AddModelModal({ open, onClose, onAdded }) {
  const [form, setForm] = useState({ name: '', baseURL: '', apiKey: '', model: '', rate: '' })
  const [error, setError] = useState('')
  const { panelRef, onKeyDown } = useDialogFocus(open, onClose)

  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    setForm({ name: '', baseURL: '', apiKey: '', model: '', rate: '' })
    setError('')
  }
  const update = (patch) => { setForm((f) => ({ ...f, ...patch })); setError('') }

  const submit = () => {
    const name = form.name.trim()
    const baseURL = form.baseURL.trim()
    const apiKey = form.apiKey.trim()
    const model = form.model.trim()
    if (!name || !baseURL || !apiKey || !model) { setError('请填写名称、接口地址、API Key 与模型标识。'); return }
    const result = addModel({ name, baseURL, apiKey, model, rate: form.rate.trim() })
    if (!result.ok) { setError('保存失败：本机存储不可用或空间不足。'); return }
    onAdded?.(result.models.find((m) => m.name === name) || { id: name, name, baseURL, apiKey, model, rate: form.rate.trim() || '1x' })
    onClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="关闭添加模型" onClick={onClose} className="absolute inset-0 bg-ink/35 backdrop-blur-sm" />
          <motion.div
            ref={panelRef}
            role="dialog" aria-modal="true" aria-labelledby="add-model-title"
            tabIndex={-1}
            onKeyDown={onKeyDown}
            initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 4 }}
            className="oc-dialog max-h-[86vh] max-w-[440px] overflow-y-auto focus:outline-none"
          >
            <button type="button" onClick={onClose} className="absolute right-5 top-5 text-muted hover:text-ink" aria-label="关闭"><X size={18} /></button>
            <h2 id="add-model-title" className="flex items-center gap-2 text-lg font-semibold tracking-[-0.025em]"><Box size={18} className="text-accent" /> 添加模型</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">添加一个配置好的 OpenAI 兼容模型；保存后可在输入框下拉中一键切换。密钥仅保存在本机。</p>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">显示名称</span>
                <input value={form.name} onChange={(e) => update({ name: e.target.value })} placeholder="如 Kimi-K3 / Qwen3-Max" autoComplete="off" className={fieldClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">接口地址（Base URL）</span>
                <input value={form.baseURL} onChange={(e) => update({ baseURL: e.target.value })} placeholder="https://api.example.com/v1" autoComplete="off" className={fieldClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">API Key</span>
                <input value={form.apiKey} type="password" onChange={(e) => update({ apiKey: e.target.value })} autoComplete="off" className={fieldClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">模型标识</span>
                <input value={form.model} onChange={(e) => update({ model: e.target.value })} placeholder="如 kimi-k3 / gpt-5.6-sol" autoComplete="off" className={fieldClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">倍率（可选）</span>
                <input value={form.rate} onChange={(e) => update({ rate: e.target.value })} placeholder="如 0.5x" autoComplete="off" className={fieldClass} />
              </label>
              {error && <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-2xs text-danger">{error}</p>}
            </div>

            <div className="mt-5 flex gap-3">
              <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-control border border-line text-xs font-medium text-muted hover:bg-paper">取消</button>
              <button type="button" onClick={submit} className="min-h-11 flex-1 rounded-control bg-ink text-xs font-medium text-white hover:bg-ink-2 disabled:bg-ink-disabled">添加</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
