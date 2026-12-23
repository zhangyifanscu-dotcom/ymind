import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// One source of truth for the in-app version: the same package.json that
// electron-builder stamps into the installers and app.getVersion() reports.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          editor: ['simple-mind-map'],
          formats: ['jszip', 'fast-xml-parser'],
          math: ['katex'],
          react: ['react', 'react-dom']
        }
      }
    }
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true }
})
