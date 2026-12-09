import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clearResumeDraft, hasResumeDraft, isResumeDraftPhase, readResumeDraft, saveResumeDraft } from '../lib/resumeDraft.js'

export function useResumeDraft(open, snapshot) {
  const [status, setStatus] = useState('idle')
  const latest = useRef(null)
  const saved = useRef(null)
  const active = open && isResumeDraftPhase(snapshot.phase)

  useLayoutEffect(() => {
    if (active) latest.current = snapshot
  }, [active, snapshot])

  const flush = useCallback(() => {
    const current = latest.current
    if (!current || saved.current?.snapshot === current) return
    if (!hasResumeDraft(current)) {
      if (saved.current && !clearResumeDraft()) { setStatus('clear-failed'); return }
      saved.current = null
      setStatus((previous) => previous === 'invalid' || previous === 'unavailable' ? previous : 'idle')
      return
    }
    const result = saveResumeDraft(current)
    if (result.savedAt) saved.current = { snapshot: current, savedAt: result.savedAt }
    setStatus(result.status)
  }, [])

  useEffect(() => {
    if (!active) return undefined
    const timer = window.setTimeout(flush, 300)
    return () => window.clearTimeout(timer)
  }, [active, snapshot, flush])

  useEffect(() => {
    if (!open) return undefined
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [open, flush])

  const read = useCallback(() => {
    if (hasResumeDraft(latest.current)) {
      const savedAt = saved.current?.snapshot === latest.current ? saved.current.savedAt : null
      return { draft: { ...latest.current, savedAt } }
    }
    const result = readResumeDraft()
    setStatus(result.status || 'idle')
    return result
  }, [])

  const discard = useCallback(() => {
    if (!clearResumeDraft()) { setStatus('clear-failed'); return false }
    latest.current = null
    saved.current = null
    setStatus('idle')
    return true
  }, [])

  return { status, read, flush, discard }
}
