// 简历的编辑、生成和历史统一留在当前浏览器或 App。
// 只有显式选用远程引擎时，简历 Agent 才通过 ai.js 向该引擎发送文本。
export {
  ApiError, getHealth, listTemplates, getTemplate, optimize, agentChat, previewResume,
  generateDocx, listResumes, getResumeMeta, downloadResume, deleteResume,
} from './localApi.js'
