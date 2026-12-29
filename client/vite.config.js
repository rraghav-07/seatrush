import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Fixed port: the backend's CLIENT_ORIGIN (CORS) expects 5173
  server: { port: 5173, strictPort: true },
})
