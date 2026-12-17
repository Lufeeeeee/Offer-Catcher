import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, ChevronDown, Globe, KeyRound, Loader2, RefreshCw, ShieldCheck, X, XCircle } from 'lucide-react'
import { isRemoteReady, normalizeAISettings, testConnection } from '../lib/ai'
import { addModel, readModels } from '../lib/modelCatalog'
import { missingAdminFields, postAdminConfig, sharedAdminAvailable, sharedApiAvailable } from '../lib/cloudConfig'
import { isNative } from '../lib/native'
import { useDialogFocus } from '../lib/dialogFocus'

const emptyAdmin = { password: '', baseURL: '', apiKey: '', model: '' }
const fields = [
  { key: 'baseURL', label: '接口地址（Base URL）', placeholder: '例如：https://api.openai.com/v1' },
  { key: 'apiKey', label: 'API Key', type: 'password', placeholder: '输入供应商提供的密钥' },
  { key: 'model', label: '模型名称', placeholder: '例如：gpt-4o-mini' },
]
const modes = [
  { id: 'shared', title: '共享远程模型', detail: '通过应用后端调用', Icon: Globe },
  { id: 'custom', title: '自定义远程模型', detail: '仅在本设备配置', Icon: KeyRound },
]
const stateText = {
  idle: '正在确认共享服务状态…', checking: '正在确认共享服务状态…',
  ready: '后端已连接，共享配置已保存。',
  unconfigured: '后端已连接，尚未保存共享模型。',
  unreachable: '未连接到共享后端。请确认本地服务或部署的 API 代理已启动，再刷新状态。',
  unsupported: '当前地址不能使用共享服务。',
}
const fieldClass = 'min-h-11 w-full rounded-control border border-line bg-white px-3.5 text-sm placeholder:text-text-subtle focus:border-accent'

function ConfigFields({ value, onChange }) {
  return fields.map(({ key, label, type, placeholder }) => <label key={key} className="block">
    <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
    <input required value={value[key]} type={type} placeholder={placeholder} autoComplete="off" spellCheck={false} autoCapitalize="none" className={fieldClass} onChange={(e) => onChange({ [key]: e.target.value })} />
  </label>)
}
function Result({ value }) {
  if (!value) return null
  const Icon = value.ok ? CheckCircle2 : XCircle
  return <p role={value.ok ? 'status' : 'alert'} className={`flex items-start gap-1.5 text-xs leading-5 ${value.ok ? 'text-coach' : 'text-danger'}`}><Icon size={14} className="mt-0.5 shrink-0" />{value.message}</p>
}

function SettingsEditor({ settings, sharedStatus, onRefreshShared, onSave, onClose }) {
  const [draft, setDraft] = useState(() => ({ ...settings, provider: settings.provider === 'local' ? 'shared' : settings.provider }))
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [adminExpanded, setAdminExpanded] = useState(null)
  const [adminDraft, setAdminDraft] = useState(emptyAdmin)
  const [saving, setSaving] = useState(false)
  const [adminResult, setAdminResult] = useState(null)
  const mounted = useRef(true)
  const locked = useRef(false)
  const reduce = useReducedMotion()
  const { panelRef, onKeyDown } = useDialogFocus(true, onClose)
  const shared = draft.provider === 'shared'
  const available = sharedStatus === 'ready'
  const connected = available || sharedStatus === 'unconfigured'
  const busy = testing || saving
  const expanded = adminExpanded ?? (sharedStatus === 'unconfigured')
  const dirty = Object.values(adminDraft).some(Boolean)
  const missing = missingAdminFields(adminDraft)
  const canSaveDevice = !busy && (shared ? available && !dirty : fields.every(({ key }) => draft[key]?.trim()))
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { if (shared) void onRefreshShared() }, [shared, onRefreshShared])

  const update = (patch) => { setDraft((d) => ({ ...d, ...patch })); setTestResult(null) }
  const editAdmin = (patch) => { setAdminDraft((d) => ({ ...d, ...patch })); setAdminResult(null) }
  const selectMode = (provider) => {
    if (provider === draft.provider) return
    update({ provider }); setAdminDraft(emptyAdmin); setAdminResult(null); setAdminExpanded(null)
  }
  const runTest = async () => {
    if (locked.current || !isRemoteReady(draft) || (shared && (!available || dirty))) return
    locked.current = true; setTesting(true); setTestResult(null)
    try {
      const result = await testConnection(draft)
      if (mounted.current) {
        setTestResult(result)
        if (shared && !result.ok) void onRefreshShared()
      }
    } finally { locked.current = false; if (mounted.current) setTesting(false) }
  }
  const saveAdmin = async (event) => {
    event.preventDefault()
    if (locked.current || missing.length || !connected) return
    locked.current = true; setSaving(true); setAdminResult(null); setTestResult(null)
    try {
      await postAdminConfig(adminDraft.password, adminDraft)
      if (!mounted.current) return
      setAdminDraft(emptyAdmin); setAdminExpanded(false)
      setAdminResult({ ok: true, message: '共享配置已保存，本机已启用。点击「测试连接」验证供应商是否可用。' })
      onSave(normalizeAISettings({ provider: 'shared' }), { sharedConfigured: true })
    } catch (error) {
      // 失败不清空草稿；关闭面板/弹窗时才丢弃未保存的管理员密码和密钥。
      if (mounted.current) setAdminResult({ ok: false, message: error.message })
    } finally { locked.current = false; if (mounted.current) setSaving(false) }
  }
  const saveDevice = () => {
    if (!canSaveDevice) return
    const next = normalizeAISettings(draft)
    if (next.provider === 'custom') {
      const existing = readModels().find((m) => m.name === next.model)
      addModel({ name: next.model, rate: existing?.rate, baseURL: next.baseURL, apiKey: next.apiKey, model: next.model })
    }
    onSave(next)
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
    <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-ink/35 backdrop-blur-sm" />
    <motion.div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} onKeyDown={onKeyDown}
      initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .16 }}
      className="relative flex max-h-[min(92dvh,840px)] w-full max-w-[520px] flex-col overflow-hidden rounded-card bg-white text-ink shadow-float focus:outline-none">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-2 sm:px-6">
        <h2 id="settings-title" className="text-lg font-semibold">AI 引擎设置</h2><button type="button" className="desk-icon" onClick={onClose} aria-label="关闭设置"><X size={18} /></button>
      </header>
      <div className="chat-scroll min-h-0 overflow-y-auto px-5 py-4 sm:px-6">
        <p className="mb-3 text-xs leading-5 text-text-subtle">{settings.provider === 'local' ? '本机当前使用本地引擎。选择并启用远程模型后，助手才能使用它。' : `本机当前使用${settings.provider === 'shared' ? '共享' : '自定义'}远程模型。`}</p>
        <div className="grid grid-cols-2 gap-2">
          {modes.map(({ id, title, detail, Icon }) => <button key={id} type="button" onClick={() => selectMode(id)} aria-pressed={id === draft.provider} disabled={busy || (id === 'shared' && !sharedApiAvailable())} className={`rounded-control border p-3 text-left disabled:opacity-50 ${id === draft.provider ? 'border-accent bg-accent-soft' : 'border-line'}`}>
            <Icon size={17} className={id === draft.provider ? 'text-accent' : 'text-muted'} /><span className="mt-2 block text-sm font-semibold">{title}</span><span className="block text-xs text-text-subtle">{detail}</span>
          </button>)}
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-control bg-paper px-3 py-2 text-xs leading-5 text-muted"><ShieldCheck size={15} className="mt-0.5 shrink-0" />{shared ? '远程练习会经应用后端发送相关简历文本和对话；共享密钥不会下发到设备。' : '相关简历文本和对话将直接发往指定的模型供应商；此模式的密钥仅保存在本机。'}</p>
        {shared ? <div className="mt-3 flex items-center justify-between gap-2"><p role="status" className={`text-xs leading-5 ${available ? 'text-coach' : 'text-muted'}`}>{stateText[sharedStatus]}</p><button type="button" onClick={onRefreshShared} disabled={busy || sharedStatus === 'checking'} className="oc-btn shrink-0 px-2 text-accent"><RefreshCw size={13} />刷新状态</button></div> : <fieldset disabled={busy} className="mt-4 space-y-3">
          <ConfigFields value={draft} onChange={update} />
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-control border border-line px-3 text-xs"><span>联网检索岗位职责</span><input type="checkbox" checked={draft.enableSearch === true} onChange={(e) => update({ enableSearch: e.target.checked })} /></label>
        </fieldset>}

        {shared && sharedAdminAvailable() && <section className="mt-3 rounded-control border border-line">
          <button type="button" disabled={busy} onClick={() => { setAdminExpanded(!expanded); setAdminDraft(emptyAdmin); setAdminResult(null) }} aria-expanded={expanded} aria-controls="shared-admin-form" className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-sm font-semibold"><span className="flex items-center gap-2"><ShieldCheck size={15} className="text-accent" />管理员 · 共享 AI 配置</span><ChevronDown size={15} className={expanded ? 'rotate-180' : ''} /></button>
          {expanded && <form id="shared-admin-form" onSubmit={saveAdmin} className="space-y-3 border-t border-line px-3.5 py-3">
            <p className="text-xs leading-5 text-text-subtle">{available ? '已保存的密钥不可查看。替换配置时，请重新填写所有字段。' : '先把供应商的接口、密钥和模型保存到后端，再测试连接。'} 普通使用者无需填写此表。</p>
            <fieldset disabled={busy} className="space-y-3">
              <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">管理员密码</span><input required type="password" value={adminDraft.password} onChange={(e) => editAdmin({ password: e.target.value })} autoComplete="off" className={fieldClass} /></label>
              <details className="text-xs leading-5 text-text-subtle"><summary className="cursor-pointer text-accent">管理员密码在哪里？</summary><p className="pt-1">使用后端的 ADMIN_PASSWORD。标准本机开发或一键启动未指定密码时，请在本机打开项目目录下的 <code className="break-all">.offer-catcher-runtime/dev-admin-password.txt</code>；部署环境请联系管理员。不要把密码或 API Key 发到聊天中。</p></details>
              <ConfigFields value={adminDraft} onChange={editAdmin} />
              {!adminDraft.baseURL && !adminDraft.model && <button type="button" className="min-h-9 text-xs text-accent" onClick={() => editAdmin({ baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini' })}>填入 OpenAI 示例地址和模型</button>}
            </fieldset>
            <p id="shared-save-help" className="text-xs leading-5 text-text-subtle">{!connected ? '连接到后端后才能保存。' : missing.length ? `还需填写：${missing.join('、')}。示例文字不算已填写。` : '保存后将替换服务器的共享配置，并在本机启用。'}</p>
            <button type="submit" disabled={busy || !connected || !!missing.length} aria-describedby="shared-save-help" className="oc-btn oc-btn-primary"><ShieldCheck size={14} />{saving ? '正在保存…' : '保存共享配置'}</button>
          </form>}
        </section>}
        {shared && !sharedAdminAvailable() && <p className="mt-2 text-xs leading-5 text-muted">{isNative() ? '请在网页端配置服务器的共享模型。' : '管理员请在 HTTPS 网页或本机 localhost 上配置，以免明文传输密钥。'}</p>}
        {adminResult && <div className="mt-2"><Result value={adminResult} /></div>}
        <div className="mt-4 flex flex-wrap items-center gap-2"><button type="button" disabled={busy || !isRemoteReady(draft) || (shared && (!available || dirty))} onClick={runTest} className="oc-btn oc-btn-ghost disabled:opacity-50">{testing ? <Loader2 size={14} className="motion-safe:animate-spin" /> : <KeyRound size={14} />}{testing ? '测试中…' : '测试连接'}</button><p className="min-w-0 flex-1 text-xs leading-5 text-text-subtle">{shared && (!available || dirty) ? '测试使用服务器已保存的配置，不测试未保存的表单。' : '仅发送一条测试消息，不发送简历。'}</p></div>
        <Result value={testResult} />
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-white px-4 py-2 sm:px-6">
        {settings.provider !== 'local' && <button type="button" disabled={busy} className="mr-auto min-h-11 text-xs text-muted" onClick={() => onSave(normalizeAISettings({ provider: 'local' }))}>停用本机远程 AI</button>}
        <button type="button" onClick={onClose} className="oc-btn oc-btn-ghost">关闭</button>
        <button type="button" disabled={!canSaveDevice} onClick={saveDevice} className="oc-btn oc-btn-primary">{shared ? settings.provider === 'shared' ? '完成' : '本机启用共享模型' : '保存本机设置'}</button>
      </footer>
    </motion.div>
  </div>
}

export default function SettingsModal({ open, ...props }) {
  // 关闭即卸载：草稿中的管理员密码与密钥不会遗留到下一次打开。
  return open ? <SettingsEditor {...props} /> : null
}
