import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom', 'framer-motion', 'lucide-react'] },
  css: { postcss: { plugins: [] } },
  server: { fs: { allow: ['.', '../src'].map((dir) => fileURLToPath(new URL(dir, import.meta.url))) } },
})
