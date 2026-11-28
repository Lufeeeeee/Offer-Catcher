import React from 'react'
import ReactDOM from 'react-dom/client'
import Root from './Root.jsx'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-sc'
import '@fontsource-variable/space-grotesk'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
)

// 启动动画：应用挂载后淡出并移除 splash
const splash = document.getElementById('oc-splash')
if (splash) {
  setTimeout(() => {
    splash.classList.add('oc-hide')
    setTimeout(() => splash.remove(), 500)
  }, 900)
}
