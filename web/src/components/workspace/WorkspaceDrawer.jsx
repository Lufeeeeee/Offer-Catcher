import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useDialogFocus } from '../../lib/dialogFocus.js'

// 移动端双侧抽屉：支持边缘滑动关闭（左抽屉向左滑、右抽屉向右滑）。
export default function WorkspaceDrawer({ side, label, close, openerRef, children }) {
  const { panelRef, onKeyDown } = useDialogFocus(true, close, openerRef)
  const touch = useRef(null)
  useEffect(() => {
    const wide = window.matchMedia(`(min-width: ${side === 'left' ? 1024 : 1280}px)`)
    const resize = () => { if (wide.matches) close() }
    wide.addEventListener('change', resize)
    return () => wide.removeEventListener('change', resize)
  }, [side, close])
  return <div className="desk-overlay">
    <div className="desk-scrim" aria-hidden="true" onClick={close} />
    <div className={`desk-drawer ${side}`} ref={panelRef} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}
      onTouchStart={(e) => { const t = e.touches?.[0]; if (t) touch.current = { x: t.clientX, y: t.clientY } }}
      onTouchEnd={(e) => {
        const start = touch.current
        touch.current = null
        const t = e.changedTouches?.[0]
        if (!start || !t) return
        const dx = t.clientX - start.x
        const dy = Math.abs(t.clientY - start.y)
        if (dy > 70) return
        if ((side === 'left' && dx < -60) || (side === 'right' && dx > 60)) close()
      }}>
      <button className="desk-icon desk-drawer-close" type="button" aria-label={`关闭${label}`} onClick={close}><X size={18} /></button>{children}
    </div>
  </div>
}
