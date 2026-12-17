import { useCallback, useEffect, useRef, useState } from 'react'
import { sharedApiUrl } from '../lib/cloudConfig.js'
import { isNative } from '../lib/native.js'
import { APP_VERSION_PATH, hasUpdate, parseVersionInfo, resolveApkUrl } from '../lib/appUpdate.js'

const CHECK_COOLDOWN_MS = 30_000

function updaterPlugin() {
  return typeof window !== 'undefined' ? window.Capacitor?.Plugins?.AppUpdater || null : null
}

// 检查并下载安装安卓 App 更新：启动、回到前台自动检查，也可手动检查。
export default function useAppUpdate({ auto = true } = {}) {
  const [current, setCurrent] = useState(null)
  const [latest, setLatest] = useState(null)
  const [status, setStatus] = useState('idle') // idle | checking | update | latest | error | unsupported
  const [message, setMessage] = useState('')
  const [promptOpen, setPromptOpen] = useState(false)
  const [progress, setProgress] = useState(null)
  const [downloadState, setDownloadState] = useState('idle') // idle | downloading | permission | installing | error
  const dismissed = useRef(null)
  const lastCheck = useRef(0)
  const mounted = useRef(true)
  const latestRef = useRef(null)
  const checkRef = useRef(null)
  const downloadStateRef = useRef('idle')
  latestRef.current = latest
  downloadStateRef.current = downloadState

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  // 读取当前原生版本号并监听下载进度。
  useEffect(() => {
    const plugin = updaterPlugin()
    if (!isNative() || !plugin?.getVersion) return undefined
    let disposed = false
    let progressHandle = null
    let statusHandle = null
    let resumeHandle = null
    Promise.resolve(plugin.getVersion()).then((info) => {
      if (disposed || !mounted.current) return
      const code = Number(info?.versionCode)
      if (Number.isFinite(code) && code > 0) {
        setCurrent({ versionCode: code, versionName: String(info?.versionName || '') })
      }
    }).catch(() => { /* 读取版本失败时不影响手动检查 */ })
    if (plugin.addListener) {
      Promise.resolve(plugin.addListener('downloadProgress', (data) => {
        if (!mounted.current) return
        const percent = Number(data?.percent)
        if (percent === -1) {
          setDownloadState('error')
          setProgress(null)
          setMessage(String(data?.message || '下载失败，请重试'))
          return
        }
        if (Number.isFinite(percent)) {
          setDownloadState('downloading')
          setProgress(percent)
          setMessage(percent >= 100 ? '下载完成，正在调起安装…' : `正在下载新版本 ${percent}%`)
        }
      })).then((handle) => { progressHandle = handle }).catch(() => {})
      Promise.resolve(plugin.addListener('installStatus', (data) => {
        if (!mounted.current) return
        if (data?.status === 'permission') {
          setDownloadState('permission')
          setMessage('请允许「安装未知应用」，返回后会自动继续安装')
        }
      })).then((handle) => { statusHandle = handle }).catch(() => {})
      Promise.resolve(plugin.addListener('resume', () => {
        if (!mounted.current) return
        if (downloadStateRef.current === 'permission') return
        void checkRef.current?.({ manual: false })
      })).then((handle) => { resumeHandle = handle }).catch(() => {})
    }
    return () => {
      disposed = true
      try { progressHandle?.remove?.() } catch { /* ignore */ }
      try { statusHandle?.remove?.() } catch { /* ignore */ }
      try { resumeHandle?.remove?.() } catch { /* ignore */ }
    }
  }, [])

  const check = useCallback(async ({ manual = false } = {}) => {
    if (!isNative() || !updaterPlugin()) {
      if (manual) {
        setStatus('unsupported')
        setMessage('当前环境不支持应用内更新')
      }
      return { status: 'unsupported' }
    }
    const now = Date.now()
    if (!manual && now - lastCheck.current < CHECK_COOLDOWN_MS) return null
    lastCheck.current = now
    if (manual) {
      setMessage('正在检查更新…')
      setDownloadState('idle')
      setProgress(null)
    }
    setStatus('checking')
    try {
      const url = sharedApiUrl(APP_VERSION_PATH)
      if (!url) throw new Error('no endpoint')
      const res = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`http-${res.status}`)
      const data = await res.json()
      const info = parseVersionInfo(data)
      if (!info) throw new Error('invalid')
      if (!mounted.current) return null
      setLatest(info)
      const currentVersion = current || await updaterPlugin().getVersion().then((v) => ({ versionCode: Number(v?.versionCode), versionName: String(v?.versionName || '') })).catch(() => null)
      if (currentVersion && !current) setCurrent(currentVersion)
      if (!hasUpdate(currentVersion, info)) {
        setStatus('latest')
        setMessage('当前已是最新版本')
        return { status: 'latest', latest: info }
      }
      setStatus('update')
      setMessage(`发现新版本 ${info.versionName}`)
      const shouldShow = info.force || manual || dismissed.current !== info.versionCode
      if (shouldShow) {
        setPromptOpen(true)
        setProgress(null)
        setDownloadState('idle')
      }
      return { status: 'update', latest: info }
    } catch {
      if (!mounted.current) return null
      if (manual) {
        setStatus('error')
        setMessage('检查更新失败，请检查网络后重试')
      } else setStatus('idle')
      return { status: 'error', message: '检查更新失败，请检查网络后重试' }
    }
  }, [current])

  checkRef.current = check
  // 启动时检查一次；回到前台时重新检查（有冷却时间，避免频繁请求）。
  useEffect(() => {
    if (!auto || !isNative() || !updaterPlugin()) return undefined
    const timer = setTimeout(() => { void checkRef.current?.({ manual: false }) }, 600)
    const onVisibility = () => { if (document.visibilityState === 'visible') void checkRef.current?.({ manual: false }) }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onVisibility)
    }
  }, [auto])

  const dismiss = useCallback(() => {
    if (latestRef.current?.force) return
    dismissed.current = latestRef.current?.versionCode ?? null
    setPromptOpen(false)
  }, [])

  const startUpdate = useCallback(async () => {
    const plugin = updaterPlugin()
    const target = latestRef.current
    if (!plugin?.downloadAndInstall || !target) return
    const origin = sharedApiUrl('') ? sharedApiUrl('').replace(/\/+$/, '') : window.location.origin
    const url = resolveApkUrl(target.apkUrl, origin)
    if (!url) {
      setDownloadState('error')
      setMessage('更新地址无效，请稍后重试')
      return
    }
    setDownloadState('downloading')
    setProgress(0)
    setMessage('正在准备下载…')
    try {
      await plugin.downloadAndInstall({ url, versionName: target.versionName })
    } catch {
      setDownloadState('error')
      setProgress(null)
      setMessage('无法启动下载，请稍后重试')
    }
  }, [])

  return {
    supported: isNative() && !!updaterPlugin(),
    current,
    latest,
    status,
    message,
    promptOpen,
    progress,
    downloadState,
    check,
    dismiss,
    startUpdate,
  }
}
