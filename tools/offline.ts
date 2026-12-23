// Arma sw.js (el que hace andar el juego sin conexión, ver tools/sw.js) con la lista de archivos de esta versión.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** Todo lo de public/, menos lo que no usa la partida */
function publicFiles(dir: string, at = ''): string[] {
  return readdirSync(join(dir, at)).flatMap((name) => {
    const path = `${at}/${name}`
    if (path === '/game/ia' || name.startsWith('.')) return []
    return statSync(join(dir, path)).isDirectory() ? publicFiles(dir, path) : [path]
  })
}

export default function offline(): Plugin {
  let dir = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved: (config) => void (dir = config.publicDir),
    generateBundle(_, bundle) {
      const code = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`)
      const rows = new Set(readdirSync(join(dir, 'game/filas')).map((f) => f.replace(/-\d+\.webp$/, '')))
      // Las hojas enteras solo se piden si el navegador no puede con las partidas (filas/) o con webp
      const spare = (f: string) => f.endsWith('.png') && (existsSync(join(dir, f.replace(/\.png$/, '.webp'))) || rows.has(f.replace('/game/', '').replace('.png', '')))
      const files = publicFiles(dir).filter((f) => !spare(f))
      const heavy = files.filter((f) => f.startsWith('/game/filas/') || f.startsWith('/music/'))
      const light = files.filter((f) => !heavy.includes(f))
      const version = createHash('sha256').update(JSON.stringify([code, files.map((f) => [f, statSync(join(dir, f)).size])])).digest('hex').slice(0, 12)
      const source = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__CODE__', JSON.stringify(code))
        .replace('__LIGHT__', JSON.stringify(light))
        .replace('__HEAVY__', JSON.stringify(heavy))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}
