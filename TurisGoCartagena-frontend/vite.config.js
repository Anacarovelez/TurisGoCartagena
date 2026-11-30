import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // En desarrollo, las peticiones a /api se reenvían al backend.
    // Así el navegador ve un solo origen y no hay problemas de CORS.
    // API_PROXY permite apuntar a otro backend (por ejemplo, uno de pruebas).
    proxy: {
      '/api': process.env.API_PROXY || 'http://localhost:3000',
    },
  },
})
