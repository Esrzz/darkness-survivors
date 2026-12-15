import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import patchNotes from './tools/patch-notes'

// En desarrollo, las salas (/api) las atiende `npm run worker:dev` (wrangler dev, en el puerto 8787)
export default defineConfig({
  plugins: [react(), patchNotes()],
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
})
