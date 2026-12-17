import { useEffect } from 'react'

// iOS / Android 键盘可能只缩小 visualViewport；缩放阅读时不要改写布局。
export function useKeyboardViewport(ref) {
  useEffect(() => {
    const viewport = window.visualViewport
    const node = ref.current
    if (!viewport || !node) return
    const resize = () => {
      if (viewport.scale === 1 && viewport.height < window.innerHeight - 64) node.style.setProperty('--oc-visible-height', `${viewport.height}px`)
      else node.style.removeProperty('--oc-visible-height')
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [ref])
}
