import { useEffect, useRef } from 'react'

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

// 弹窗键盘与焦点管理：打开时把焦点移入面板、Tab 在面板内循环、Escape 关闭，关闭后把焦点还给触发元素。
// 面板需要 ref={panelRef}、tabIndex={-1} 与 onKeyDown={onKeyDown}。
export function useDialogFocus(open, onClose, openerRef) {
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return
    const previous = openerRef?.current || document.activeElement
    panel.focus({ preventScroll: true })
    return () => {
      if (previous && typeof previous.focus === 'function') previous.focus({ preventScroll: true })
    }
  }, [open, openerRef])

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && event.target.tagName !== 'SELECT') {
      event.preventDefault()
      onClose?.()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = [...event.currentTarget.querySelectorAll(FOCUSABLE)]
      .filter((item) => item.getClientRects().length && item.tabIndex >= 0)
    const first = focusable[0]
    const last = focusable.at(-1)
    if (event.shiftKey && (event.target === first || event.target === event.currentTarget)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return { panelRef, onKeyDown }
}
