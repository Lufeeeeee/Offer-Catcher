import { useEffect, useState } from 'react'
import App from './App.jsx'
import Home from './Home.jsx'

// 哈希路由：#/app → 应用本体；其余（#/、#features 等页内锚点）→ 首页。
function getRoute() {
  return window.location.hash.startsWith('#/app') ? 'app' : 'home'
}

export default function Root() {
  const [route, setRoute] = useState(getRoute)

  useEffect(() => {
    const onHash = () => setRoute(getRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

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

  return route === 'app' ? <App /> : <Home />
}