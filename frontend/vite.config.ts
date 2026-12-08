import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// npm run dev: gọi /api (REST và WebSocket /api/ws) sang backend chạy ở cổng 3000.
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { '/api': { target: 'http://localhost:3000', ws: true } } },
})
