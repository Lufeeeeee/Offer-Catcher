// 通用小工具：延时、类名拼接、日志时间戳与消息 ID
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export const cx = (...classes) => classes.filter(Boolean).join(' ')
export const now = () => new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const uid = () => Date.now() + Math.random()
