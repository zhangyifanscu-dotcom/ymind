import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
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
