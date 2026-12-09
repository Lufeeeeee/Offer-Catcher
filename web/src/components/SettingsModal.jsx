import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, ChevronDown, Cpu, Globe, KeyRound, Loader2, ShieldCheck, X, XCircle } from 'lucide-react'
import { isRemoteReady, normalizeAISettings, testConnection } from '../lib/ai'
import { fetchCloudConfig, postAdminConfig, sharedApiAvailable } from '../lib/cloudConfig'
import { isNative } from '../lib/native'

const cx = (...classes) => classes.filter(Boolean).join(' ')
const adminDefaults = { password: '', baseURL: '', apiKey: '', model: '' }
const fields = [
  { key: 'baseURL', label: '接口地址（Base URL）', placeholder: 'https://api.openai.com/v1' },
  { key: 'apiKey', label: 'API Key', type: 'password' },
  { key: 'model', label: '模型名称', placeholder: 'gpt-4o-mini' },
]
const modes = [
  { id: 'local', title: '本地规则引擎', detail: '默认 · 不向远程模型发送内容', Icon: Cpu },
  { id: 'shared', title: '共享远程模型', detail: '由应用服务器转发', Icon: Globe },
  { id: 'custom', title: '自定义远程模型', detail: '直接请求自定义接口', Icon: KeyRound },
]
const fieldClass = 'h-10 w-full rounded-xl border border-line bg-white px-3.5 text-xs placeholder:text-[#b1b3ba] focus:border-accent'

function ConfigFields({ value, onChange }) {
  return fields.map(({ key, label, type, placeholder }) => (
    <label key={key} className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      <input value={value[key]} type={type} placeholder={placeholder} autoComplete="off" className={fieldClass} onChange={(e) => onChange({ [key]: e.target.value })} />
    </label>
  ))
}

function Result({ value }) {
  if (!value) return null
  return <span role="status" className={cx('flex items-center gap-1.5 text-[12px]', value.ok ? 'text-coach' : 'text-[#b34848]')}>
    {value.ok ? <CheckCircle2 size={13} className="shrink-0" /> : <XCircle size={13} className="shrink-0" />}
    {value.message}
  </span>
}

export default function SettingsModal({ open, settings, cloudActive, onSave, onClose }) {
  const [draft, setDraft] = useState(settings)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [adminOpen, setAdminOpen] = useState(false)
  const [adminDraft, setAdminDraft] = useState(adminDefaults)
  const [adminSaving, setAdminSaving] = useState(false)
  const [adminResult, setAdminResult] = useState(null)

  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    setDraft(settings)
    setTestResult(null)
    setAdminOpen(false)
    setAdminDraft(adminDefaults)
    setAdminResult(null)
  }

  const update = (patch) => {
    setDraft((current) => ({ ...current, ...patch }))
    setTestResult(null)
  }

  const runTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      setTestResult(await testConnection(draft))
    } finally {
      setTesting(false)
    }
  }

  const saveAdmin = async () => {
    setAdminSaving(true)
    setAdminResult(null)
    try {
      await postAdminConfig(adminDraft.password, adminDraft)
      await fetchCloudConfig()
      onSave({ ...settings, provider: 'shared' })
      setAdminResult({ ok: true, message: '共享大模型配置成功，已启用共享远程模型。' })
    } catch (e) {
      setAdminResult({ ok: false, message: e.message })
    } finally {
      setAdminDraft(adminDefaults)
      setAdminSaving(false)
    }
  }

  const remote = draft.provider !== 'local'
  const shared = draft.provider === 'shared'
  const ready = isRemoteReady(draft)

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="关闭设置" onClick={onClose} className="absolute inset-0 bg-[#111319]/35 backdrop-blur-sm" />
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="settings-title"
            initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: 4 }}
            className="relative max-h-[86vh] w-full max-w-[480px] overflow-y-auto rounded-[22px] bg-white p-6 shadow-float sm:p-7"
          >
            <button type="button" onClick={onClose} className="absolute right-5 top-5 text-muted hover:text-ink" aria-label="关闭"><X size={18} /></button>
            <h2 id="settings-title" className="text-lg font-semibold tracking-[-0.025em]">AI 引擎设置</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">本地模式无需联网即可面试、复盘和编辑简历。只有主动选择并保存远程模式，才会把相关文本发送给远程模型。</p>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              {modes.map(({ id, title, detail, Icon }) => {
                const active = id === draft.provider
                const available = id !== 'shared' || sharedApiAvailable()
                return <button
                  key={id} type="button" onClick={() => update({ provider: id })} aria-pressed={active} disabled={!available || testing}
                  className={cx('rounded-[14px] border p-3 text-left transition-all disabled:opacity-50', active ? 'border-accent bg-[#f8f8ff] ring-1 ring-accent' : 'border-line hover:border-[#cfd1d8]')}
                >
                  <span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', active ? 'bg-accent text-white' : 'bg-paper text-muted')}><Icon size={15} /></span>
                  <span className="mt-2.5 block text-xs font-semibold">{title}</span>
                  <span className="mt-1 block text-[11px] leading-4 text-muted">{available ? detail : isNative() ? '此安装包未配置共享服务' : '需通过 HTTPS 或本机地址访问'}</span>
                </button>
              })}
            </div>

            {remote && <div className="space-y-3 pt-4">
              <div className="flex items-start gap-2 rounded-xl bg-paper px-3.5 py-3 text-[11px] leading-4 text-muted">
                <ShieldCheck size={13} className="mt-0.5 shrink-0" />
                {shared
                  ? '开始远程面试或使用 AI 修改简历时，简历文本和相关对话会经应用服务器发送给共享模型提供方。共享密钥不会下发到设备。'
                  : '开始远程面试或使用 AI 修改简历时，简历文本和相关对话会直接发送给你配置的模型提供方。自定义密钥只保存在当前浏览器或 App。'}
              </div>
              {shared && <p className={cx('text-[11px]', cloudActive ? 'text-coach' : 'text-muted')}>{cloudActive ? '共享服务已配置。' : '可先测试共享服务是否可用。'}</p>}
              {!shared && <>
                <ConfigFields value={draft} onChange={update} />
                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-line px-3.5 py-3">
                  <span>
                    <span className="block text-xs font-medium">联网检索岗位职责</span>
                    <span className="mt-1 block text-[11px] leading-4 text-muted">向支持联网的接口发送岗位名称；关闭时使用本地岗位知识库。</span>
                  </span>
                  <input type="checkbox" checked={draft.enableSearch === true} onChange={(e) => update({ enableSearch: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
                </label>
              </>}
              <div className="flex items-center gap-3">
                <button type="button" onClick={runTest} disabled={testing || !ready} className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3.5 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-40">
                  {testing ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />}
                  {testing ? '测试中…' : '测试连接'}
                </button>
                {testResult ? <Result value={testResult} /> : <span className="text-[11px] text-muted">仅发送一条测试消息，不发送简历。</span>}
              </div>
            </div>}

            {!isNative() && sharedApiAvailable() && <div className="mt-4 rounded-[14px] border border-line">
              <button type="button" onClick={() => { setAdminOpen(!adminOpen); setAdminDraft(adminDefaults); setAdminResult(null) }} aria-expanded={adminOpen} className="flex w-full items-center justify-between px-3.5 py-3 text-xs font-semibold text-ink">
                <span className="flex items-center gap-2"><ShieldCheck size={14} className="text-accent" /> 管理员 · 共享 AI 配置</span>
                <ChevronDown size={14} className={cx('text-muted transition-transform', adminOpen && 'rotate-180')} />
              </button>
              {adminOpen && <div className="space-y-3 border-t border-line px-3.5 py-4">
                <p className="text-[11px] leading-4 text-muted">部署时须设置管理员密码。保存需要重新输入密钥；旧密钥无法查看。设置共享模型不会替用户切换到远程模式。</p>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-muted">管理员密码</span>
                  <input type="password" value={adminDraft.password} onChange={(e) => setAdminDraft((d) => ({ ...d, password: e.target.value }))} autoComplete="off" className={fieldClass} />
                </label>
                <ConfigFields value={adminDraft} onChange={(patch) => setAdminDraft((d) => ({ ...d, ...patch }))} />
                <div className="flex items-center gap-3">
                  <button type="button" onClick={saveAdmin} disabled={adminSaving || !adminDraft.password || fields.some(({ key }) => !adminDraft[key].trim())} className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-ink px-3.5 text-xs font-medium text-white hover:bg-[#303239] disabled:bg-[#d9dbe0]">
                    {adminSaving ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                    {adminSaving ? '保存中…' : '保存共享配置'}
                  </button>
                  <Result value={adminResult} />
                </div>
              </div>}
            </div>}

            <div className="mt-6 flex gap-3">
              <button type="button" onClick={onClose} className="h-10 flex-1 rounded-xl border border-line text-xs font-medium text-muted hover:bg-paper">取消</button>
              <button type="button" onClick={() => onSave(normalizeAISettings(draft))} disabled={remote && !ready} className="h-10 flex-1 rounded-xl bg-ink text-xs font-medium text-white hover:bg-[#303239] disabled:bg-[#d9dbe0]">保存设置</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
