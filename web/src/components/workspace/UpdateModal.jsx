import { Download, Loader2, RefreshCw, Rocket, X } from 'lucide-react'
import { useDialogFocus } from '../../lib/dialogFocus.js'

// 应用更新弹窗：展示新版本说明、下载进度与安装引导。
export default function UpdateModal({ update, onClose }) {
  const open = update.promptOpen
  const { panelRef, onKeyDown } = useDialogFocus(open, () => { if (!update.latest?.force) onClose() })
  if (!open || !update.latest) return null
  const latest = update.latest
  const downloading = update.downloadState === 'downloading'
  const permission = update.downloadState === 'permission'
  const failed = update.downloadState === 'error'
  const force = latest.force === true
  const currentName = update.current?.versionName ? `v${update.current.versionName}` : ''
  return <div className="desk-modal-backdrop">
    <div aria-hidden="true" className="desk-modal-scrim" onClick={() => { if (!force && !downloading) onClose() }} />
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="update-modal-title" tabIndex={-1} onKeyDown={onKeyDown} className="desk-modal desk-update-modal">
      <header className="desk-modal-head">
        <h2 id="update-modal-title" className="flex items-center gap-2"><Rocket size={18} className="text-accent" />发现新版本</h2>
        {!force && !downloading && <button type="button" className="desk-icon" onClick={onClose} aria-label="关闭更新提示"><X size={18} /></button>}
      </header>
      <div className="chat-scroll desk-modal-body">
        <div className="desk-update-versions">
          <div><small>当前版本</small><strong>{currentName || '—'}</strong></div>
          <span aria-hidden="true">→</span>
          <div className="is-new"><small>最新版本</small><strong>v{latest.versionName}</strong></div>
        </div>
        {latest.releaseNotes?.length > 0 && <section>
          <h3>更新内容</h3>
          <ul className="desk-update-notes">
            {latest.releaseNotes.map((note, index) => <li key={index}>{note}</li>)}
          </ul>
        </section>}
        {downloading && <div className="desk-update-progress" role="status">
          <div className="desk-update-bar"><i style={{ width: `${Math.max(0, Math.min(100, update.progress ?? 0))}%` }} /></div>
          <span>{update.message || `正在下载 ${update.progress ?? 0}%`}</span>
        </div>}
        {permission && <p role="status" className="desk-update-notice">{update.message}</p>}
        {failed && <p role="alert" className="desk-update-error">{update.message || '更新失败，请稍后重试'}</p>}
        {latest.force && <p className="desk-update-notice">此版本为重要更新，请完成更新后继续使用。</p>}
      </div>
      <footer className="desk-modal-foot desk-update-foot">
        {!force && !downloading && <button type="button" className="oc-btn oc-btn-ghost" onClick={onClose}>稍后再说</button>}
        <button type="button" className="oc-btn oc-btn-primary" disabled={downloading} onClick={() => update.startUpdate()}>
          {downloading ? <Loader2 size={14} className="desk-spin" /> : failed ? <RefreshCw size={14} /> : <Download size={14} />}
          {downloading ? `下载中 ${update.progress ?? 0}%` : failed ? '重新下载' : '立即更新'}
        </button>
      </footer>
    </div>
  </div>
}
