import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export function loadPdfDocument(source) {
  // 中文 PDF 常用预定义 CMap 的非嵌入字体，资源随应用离线分发。
  return pdfjsLib.getDocument({
    ...source,
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
  })
}

// 真实提取 PDF 文本：按页读取 textContent，并按纵坐标重建行结构
export async function extractPdfText(file, onPage) {
  const data = await file.arrayBuffer()
  const loadingTask = loadPdfDocument({ data })
  const doc = await loadingTask.promise
  const pages = []
  try {
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const lines = []
      let currentY = null
      let currentLine = []
      const items = [...content.items].filter((item) => typeof item.str === 'string')
      items.sort((a, b) => {
        const dy = b.transform[5] - a.transform[5]
        return Math.abs(dy) > 2 ? dy : a.transform[4] - b.transform[4]
      })
      for (const item of items) {
        const y = item.transform[5]
        if (currentY === null || Math.abs(y - currentY) <= 2) {
          currentLine.push(item.str)
          currentY = currentY === null ? y : currentY
        } else {
          lines.push(currentLine.join(''))
          currentLine = [item.str]
          currentY = y
        }
        if (item.hasEOL) {
          lines.push(currentLine.join(''))
          currentLine = []
          currentY = null
        }
      }
      if (currentLine.length) lines.push(currentLine.join(''))
      pages.push(lines.join('\n'))
      onPage?.(i, doc.numPages)
    }
  } finally {
    await loadingTask.destroy()
  }
  return pages.join('\n')
}

// 解析逻辑为纯函数，独立于 pdfjs，供 Agent 生成路径与 Node 测试复用
export { parseResume } from './resumeParse'

export const SAMPLE_FILE = '林然_软件开发_简历.pdf'

export const SAMPLE_RESUME_TEXT = `林然
求职意向：软件开发

教育背景
福州软件职业技术学院 · 软件技术 · 专科 · 2023—2026

专业技能
React、TypeScript、Node.js、Redis、MySQL、Docker、Webpack、Tailwind CSS

项目经历
高并发订单系统 · 核心开发
负责订单接口稳定性设计，大促峰值期间通过 Redis + Lua 脚本实现分布式限流，并设计本地令牌桶降级链路，配合监控告警保障核心下单链路可用。
校园活动平台 · 前端负责人
使用 React + TypeScript 重构活动报名页面，首屏加载时间从 3.2s 优化到 1.1s，报名转化率提升 18%。

实习经历
某互联网公司 · 软件开发实习生
参与中后台组件库建设，独立负责表格与表单组件的性能优化与单元测试。

自我评价
关注工程效率与用户体验，习惯用数据验证优化效果。`
