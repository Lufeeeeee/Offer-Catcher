// 面试会话本地持久化：刷新后可断点续练。仅存本机浏览器 localStorage，简历不上传服务器；
// 密钥另存于 AI 设置，不在此快照内。reset / 演示模式 / 上传页会清除快照。
const SESSION_KEY = 'offer-catcher-session'
const RESTORABLE = ['configure', 'interview', 'report']

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const obj = JSON.parse(raw)
    if (!obj || obj.v !== 1 || !obj.summary || !RESTORABLE.includes(obj.stage) || !Array.isArray(obj.rounds)) return null
    return obj
  } catch {
    return null
  }
}

export function saveSession(snapshot) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(snapshot))
  } catch { /* 存储满/隐私模式：忽略，不影响面试 */ }
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch { /* 忽略 */ }
}