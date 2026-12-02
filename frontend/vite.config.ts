import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// npm run dev: gọi /api sang backend chạy ở cổng 3000 (npm run start:dev trong backend/).
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { '/api': 'http://localhost:3000' } },
})
