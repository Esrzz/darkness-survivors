// Arma sw.js (el que hace andar el juego sin conexión, ver tools/sw.js) con la lista de archivos de esta versión.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** Todo lo de public/, menos lo que no usa la partida */
function publicFiles(dir: string, at = ''): string[] {
  return readdirSync(join(dir, at)).flatMap((name) => {
    const path = `${at}/${name}`
    if (path === '/game/ia' || path === '/app' || path === '/_headers' || name.startsWith('.')) return []
    return statSync(join(dir, path)).isDirectory() ? publicFiles(dir, path) : [path]
  })
}

/** Cambia con cualquier cosa que cambie del juego: la aplicación de Windows la compara para saber si hay una versión nueva */
function versionOf(names: string[], dir: string): string {
  const hash = createHash('sha256').update(JSON.stringify(names.filter((f) => f.startsWith('assets/')).sort()))
  for (const f of publicFiles(dir).sort()) hash.update(f).update(readFileSync(join(dir, f)))
  return hash.digest('hex').slice(0, 12)
}

export default function offline(): Plugin {
  let dir = ''
  let version = ''
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    configResolved: (config) => void (dir = config.publicDir),
    transformIndexHtml: {
      order: 'post',
      handler: (_, ctx) => {
        version = versionOf(Object.keys(ctx.bundle ?? {}), dir)
        return [{ tag: 'meta', attrs: { name: 'ds-version', content: version }, injectTo: 'head' }]
      },
    },
    generateBundle(_, bundle) {
      if (!version) this.error('la página se armó sin su versión')
      const code = Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`)
      const rows = new Set(readdirSync(join(dir, 'game/filas')).map((f) => f.replace(/-\d+\.webp$/, '')))
      // Las hojas enteras solo se piden si el navegador no puede con las partidas (filas/) o con webp
      const spare = (f: string) => f.endsWith('.png') && (existsSync(join(dir, f.replace(/\.png$/, '.webp'))) || rows.has(f.replace('/game/', '').replace('.png', '')))
      const files = publicFiles(dir).filter((f) => !spare(f))
      const heavy = files.filter((f) => f.startsWith('/game/filas/') || f.startsWith('/music/'))
      const light = files.filter((f) => !heavy.includes(f))
      const source = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__CODE__', JSON.stringify(code))
        .replace('__LIGHT__', JSON.stringify(light))
        .replace('__HEAVY__', JSON.stringify(heavy))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      const app = JSON.parse(readFileSync(join(dir, 'app/app.json'), 'utf8')) as { version: string }
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ juego: version, app: app.version }) })
    },
  }
}
