import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import offline from './tools/offline'
import patchNotes from './tools/patch-notes'

/** Versión que se ve en los pedidos de soporte: fecha y commit con que se armó */
const version = (() => {
  try {
    return execSync('git log -1 --format="%cs %h"').toString().trim()
  } catch {
    return 'desconocida'
  }
})()

// En desarrollo, las salas (/api) las atiende `npm run worker:dev` (wrangler dev, en el puerto 8787)
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [react(), patchNotes(), offline()],
  // Los mismos navegadores de siempre (los celulares viejos también)
  build: { target: ['es2020', 'chrome87', 'edge88', 'firefox78', 'safari14'] },
  server: { proxy: { '/api': { target: 'http://localhost:8787', ws: true } } },
})
