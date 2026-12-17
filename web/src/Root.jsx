import { lazy, Suspense, useEffect, useState } from 'react'
import Home from './Home.jsx'
import { isNative } from './lib/native'

const App = lazy(() => import('./App.jsx'))

// 哈希路由：#/app → 应用本体；其余（#/、#features 等页内锚点）→ 首页。
// 安卓 App 原生壳默认直接进入工作台，不展示网页宣传页。
function getRoute() {
  // 明确请求返回介绍页时优先回落地页（网页端）；原生壳仍直接进工作台。
  if (window.location.hash === '#/' && !isNative()) return 'home'
  if (window.location.hash.startsWith('#/app')) return 'app'
  if (isNative()) return 'app'
  return 'home'
}

export default function Root() {
  const [route, setRoute] = useState(getRoute)

  useEffect(() => {
    const onHash = () => setRoute(getRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('oc-app-locked', route === 'app')
    return () => document.documentElement.classList.remove('oc-app-locked')
  }, [route])

  useEffect(() => {
    if (route === 'app') {
      window.scrollTo(0, 0)
      return
    }
    const id = window.location.hash.slice(1)
    if (id && !id.startsWith('/')) {
      document.getElementById(id)?.scrollIntoView()
    } else {
      window.scrollTo(0, 0)
    }
  }, [route])

  if (route === 'home') return <Home />
  return (
    <Suspense fallback={<div role="status" className="grid min-h-dvh place-items-center bg-paper text-muted">正在打开工作台…</div>}>
      <App />
    </Suspense>
  )
}