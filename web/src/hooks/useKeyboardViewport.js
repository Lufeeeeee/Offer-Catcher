import { useEffect } from 'react'

const EDITABLE = 'input, textarea, select, [contenteditable="true"]'

// 手机软键盘适配：键盘弹出时 visualViewport 高度缩小，将容器高度同步为可视高度，
// 输入框固定在键盘上方；同时把当前输入框滚动到可视区域，键盘收起后恢复。
export function useKeyboardViewport(ref) {
  useEffect(() => {
    const node = ref.current
    if (!node) return undefined
    const viewport = window.visualViewport
    let baseline = Math.max(window.innerHeight || 0, viewport?.height || 0)
    let frame = 0

    const apply = () => {
      frame = 0
      const vv = window.visualViewport
      const visible = vv?.height || window.innerHeight
      if (!vv) return
      baseline = Math.max(baseline, window.innerHeight || 0, vv.height)
      const keyboardOpen = vv.scale === 1 && visible < baseline - 80
      const active = document.activeElement
      const editing = !!active && typeof active.matches === 'function' && active.matches(EDITABLE)
      if (keyboardOpen || (editing && vv.scale === 1 && visible < baseline - 40)) {
        node.style.setProperty('--oc-visible-height', `${Math.round(visible)}px`)
        if (vv.offsetTop) node.style.setProperty('--oc-keyboard-offset', `${Math.round(vv.offsetTop)}px`)
        else node.style.removeProperty('--oc-keyboard-offset')
        node.classList.add('oc-keyboard-open')
        // 键盘弹出后把输入区带到可视范围底部。
        const composer = node.querySelector('.desk-composer-pad, .practice-composer')
        if (composer && typeof composer.scrollIntoView === 'function') {
          requestAnimationFrame(() => { try { composer.scrollIntoView({ block: 'nearest' }) } catch { /* ignore */ } })
        }
      } else {
        node.style.removeProperty('--oc-visible-height')
        node.style.removeProperty('--oc-keyboard-offset')
        node.classList.remove('oc-keyboard-open')
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(apply) }
    const onResize = () => { baseline = Math.max(baseline, window.innerHeight || 0); schedule() }
    const onFocus = () => { setTimeout(schedule, 120); setTimeout(schedule, 360) }
    const onBlur = () => { setTimeout(() => { if (!document.activeElement?.matches?.(EDITABLE)) baseline = Math.max(window.innerHeight || 0, viewport?.height || 0); schedule() }, 80) }

    apply()
    viewport?.addEventListener('resize', onResize)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onBlur)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      viewport?.removeEventListener('resize', onResize)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onBlur)
      node.style.removeProperty('--oc-visible-height')
      node.style.removeProperty('--oc-keyboard-offset')
      node.classList.remove('oc-keyboard-open')
    }
  }, [ref])
}
