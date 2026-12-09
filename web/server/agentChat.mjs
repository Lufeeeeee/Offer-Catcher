// 向旧客户端保留本地规则入口。服务器不接受客户端提供的模型地址或密钥。
import { runAgentChat as runClientAgentChat } from '../src/lib/agentChatLocal.js'

export { runAgentFallback } from '../src/lib/agentChatLocal.js'

export function runAgentChat(payload) {
  const { info, message, history } = payload || {}
  return runClientAgentChat({ info, message, history })
}
