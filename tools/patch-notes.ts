// Notas del parche: al compilar (y al arrancar `npm run dev`) se leen todos los commits con `git log` y quedan en el
// módulo `virtual:patch-notes`. Así cada commit nuevo aparece solo en el próximo deploy, sin tocar nada a mano.
import { execFileSync } from 'node:child_process'
import type { Plugin } from 'vite'

export interface PatchNote {
  hash: string
  date: string
  title: string
  author: string
}

/**
 * Créditos que faltan en la firma de commits viejos: se suman acá en lugar de reescribir el historial (los commits
 * posteriores perderían su firma verificada). Estos cinco agregaron o cambiaron sonidos.
 */
const EXTRA_CREDITS: Record<string, string> = {
  f1a3114: 'Eleven Labs',
  '174ef6a': 'Eleven Labs',
  '5ee8ffe': 'Eleven Labs',
  dcd1c7a: 'Eleven Labs',
  '0cec7e5': 'Eleven Labs',
}

const ID = 'virtual:patch-notes'
const RESOLVED = '\0' + ID

/** Commits de más nuevo a más viejo. El autor es la firma (la última línea del mensaje); si no hay, el autor de git. */
function readNotes(): PatchNote[] {
  let log: string
  try {
    log = execFileSync('git', ['log', '--date=short', '--format=%h%x1f%ad%x1f%an%x1f%B%x1e'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return []
  }
  return log
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash, date, gitAuthor, body = ''] = entry.split('\x1f')
      const paragraphs = body.trim().split(/\n\s*\n/)
      const title = paragraphs[0].replace(/\s*\n\s*/g, ' ').trim()
      const last = paragraphs.length > 1 ? paragraphs[paragraphs.length - 1].trim() : ''
      // Una firma larga vale si nombra a las IA («Misunder, Claude Opus 5.5, Gemini…»); si no, es parte del mensaje
      const signed = last && !last.includes('\n') && (last.length <= 40 || (last.length <= 120 && /claude|gemini|gpt|codex/i.test(last)))
      const author = signed ? last.replace(/^[—–-]\s*/, '') : gitAuthor
      const extra = EXTRA_CREDITS[hash.slice(0, 7)]
      return { hash, date, title, author: extra ? `${author}, ${extra}` : author }
    })
}

export default function patchNotes(): Plugin {
  return {
    name: 'patch-notes',
    resolveId: (id) => (id === ID ? RESOLVED : null),
    load: (id) => (id === RESOLVED ? `export default ${JSON.stringify(readNotes())}` : null),
  }
}
