import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 后端代理目标：默认本地后端 http://localhost:8081。
// 一键启动脚本选择「服务器后端」时，通过环境变量 API_TARGET 注入远程地址。
const API_TARGET = process.env.API_TARGET || 'http://localhost:8081'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': API_TARGET,
    },
  },
  preview: {
    port: 4174,
    proxy: {
      '/api': API_TARGET,
    },
  },
})
