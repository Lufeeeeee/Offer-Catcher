import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Cpu, Globe, KeyRound, Loader2, ShieldCheck, X, XCircle } from 'lucide-react'
import { DEFAULT_AI_SETTINGS, isRemoteReady, testConnection } from '../lib/ai'

const cx = (...classes) => classes.filter(Boolean).join(' ')

export default function SettingsModal({ open, settings, onSave, onClose }) {
  const [draft, setDraft] = useState(settings)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)

  // 打开时同步外部设置
  const [lastOpen, setLastOpen] = useState(false)
  if (open && !lastOpen) {
    setLastOpen(true)
    setDraft(settings)
    setTestResult(null)
  } else if (!open && lastOpen) {
    setLastOpen(false)
  }

  const update = (patch) => {
    setDraft((current) => ({ ...current, ...patch }))
    setTestResult(null)
  }

  const runTest = async () => {
    setTesting(true)
    setTestResult(null)
    const result = await testConnection(draft)
    setTestResult(result)
    setTesting(false)
  }

  const remote = draft.provider === 'remote'

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="关闭设置" onClick={onClose} className="absolute inset-0 bg-[#111319]/35 backdrop-blur-sm" />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            className="relative max-h-[86vh] w-full max-w-[480px] overflow-y-auto rounded-[22px] bg-white p-6 shadow-float sm:p-7"
          >
            <button type="button" onClick={onClose} className="absolute right-5 top-5 text-muted hover:text-ink" aria-label="关闭">
              <X size={18} />
            </button>
            <h2 id="settings-title" className="text-lg font-semibold tracking-[-0.025em]">AI 引擎设置</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">默认使用本地规则引擎，离线即可完成完整面试与复盘。也可接入任意 OpenAI 兼容接口，获得更自然的提问与复盘。</p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => update({ provider: 'local' })}
                aria-pressed={!remote}
                className={cx('rounded-[14px] border p-3.5 text-left transition-all', !remote ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]')}
              >
                <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', !remote ? 'bg-accent text-white' : 'bg-paper text-muted')}><Cpu size={15} /></span>
                <span className="mt-2.5 block text-xs font-semibold">本地规则引擎</span>
                <span className="mt-1 block text-[11px] leading-4 text-muted">离线可用 · 出题/追问/评分全本地</span>
              </button>
              <button
                type="button"
                onClick={() => update({ provider: 'remote' })}
                aria-pressed={remote}
                className={cx('rounded-[14px] border p-3.5 text-left transition-all', remote ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]')}
              >
                <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', remote ? 'bg-accent text-white' : 'bg-paper text-muted')}><Globe size={15} /></span>
                <span className="mt-2.5 block text-xs font-semibold">远程大模型</span>
                <span className="mt-1 block text-[11px] leading-4 text-muted">OpenAI 兼容接口 · 失败自动回退本地</span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {remote && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="space-y-3 pt-4">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">接口地址（Base URL）</span>
                      <input
                        value={draft.baseURL}
                        onChange={(event) => update({ baseURL: event.target.value })}
                        placeholder={DEFAULT_AI_SETTINGS.baseURL}
                        className="h-10 w-full rounded-xl border border-line bg-white px-3.5 text-xs placeholder:text-[#b1b3ba] focus:border-accent"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">API Key</span>
                      <input
                        type="password"
                        value={draft.apiKey}
                        onChange={(event) => update({ apiKey: event.target.value })}
                        placeholder="sk-..."
                        autoComplete="off"
                        className="h-10 w-full rounded-xl border border-line bg-white px-3.5 text-xs placeholder:text-[#b1b3ba] focus:border-accent"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-muted">模型名称</span>
                      <input
                        value={draft.model}
                        onChange={(event) => update({ model: event.target.value })}
                        placeholder="gpt-4o-mini"
                        className="h-10 w-full rounded-xl border border-line bg-white px-3.5 text-xs placeholder:text-[#b1b3ba] focus:border-accent"
                      />
                    </label>
                    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-line px-3.5 py-3">
                      <span>
                        <span className="block text-xs font-medium">联网检索岗位职责</span>
                        <span className="mt-1 block text-[11px] leading-4 text-muted">出题前先联网搜索该岗位的真实职责再提问（支持通义/DashScope 等带联网能力的接口）；接口不支持或离线时自动使用本地岗位知识库。</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={draft.enableSearch !== false}
                        onChange={(event) => update({ enableSearch: event.target.checked })}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                      />
                    </label>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={runTest}
                        disabled={testing || !draft.baseURL.trim() || !draft.apiKey.trim() || !draft.model.trim()}
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {testing ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
                        {testing ? '测试中…' : '测试连接'}
                      </button>
                      {testResult && (
                        <span className={cx('flex items-center gap-1.5 text-[12px]', testResult.ok ? 'text-coach' : 'text-[#b34848]')}>
                          {testResult.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                          <span className="max-w-[220px] truncate">{testResult.message}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-start gap-2 rounded-xl bg-paper px-3.5 py-3 text-[11px] leading-4 text-muted">
                      <ShieldCheck size={13} className="mt-0.5 shrink-0" />
                      密钥仅保存在本机浏览器 localStorage，不会上传到任何第三方服务器；请求直接发往你填写的接口地址。
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-6 flex gap-3">
              <button type="button" onClick={onClose} className="h-10 flex-1 rounded-xl border border-line text-xs font-medium text-muted hover:bg-paper">取消</button>
              <button
                type="button"
                onClick={() => onSave(draft)}
                disabled={remote && !isRemoteReady(draft)}
                className="h-10 flex-1 rounded-xl bg-ink text-xs font-medium text-white hover:bg-[#303239] disabled:cursor-not-allowed disabled:bg-[#d9dbe0]"
              >
                保存设置
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
