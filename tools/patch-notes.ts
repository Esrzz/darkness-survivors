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
 * posteriores perderían su firma verificada).
 */
const EXTRA_CREDITS: Record<string, string> = {
  // modelos y animaciones
  Photoshop:
    '45a12ab a34da05 238c742 c39093b 78a9b4c 60e3fff 198a86e 62da585 52b5649 3845842 9197411 5580a91 ' +
    'cfdde7a 9dadd48 a63c6f0 6afb524 1601b46 c2cd9b5 b114ac8 4729be6 509f638 53b971e 432f151 5dd1699 ' +
    '01837a0 7a4fd6b 21cb7df 84557ad b4f0a08 9b533c1 56b667c 119b80d 7107de1 f8808e1 f1a3114 9a5640f ' +
    'a02997b 64cae14 5e7f420 fd517e4',
  // Miles, Luna y Olgrim
  Gemini:
    '5580a91 c2cd9b5 4729be6 53b971e 9a5640f a02997b',
  // CLAUDE.md y lógica del multijugador
  Claude:
    'fcc9c4c cc63c1f 81c9601 a7f3140 cbc2b4f a8eb1aa 1a95c64 ff2a8f7 a7eb16a 168a989 2468846 0e4ae3d ' +
    '1f612a7 d0f3094 642dd4a 54d947a',
  // Pentagrama
  Codex:
    '56b667c 119b80d e983300 c5b58c7 6ad890d',
  // sonidos
  'Eleven Labs':
    'f1a3114 174ef6a 5ee8ffe dcd1c7a 0cec7e5',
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
      const signed = last && !last.includes('\n') && !last.includes('://') && (last.length <= 40 || (last.length <= 120 && /claude|gemini|gpt|codex/i.test(last)))
      const author = signed ? last.replace(/^[—–-]\s*/, '') : gitAuthor
      const extra = Object.keys(EXTRA_CREDITS).filter((who) => EXTRA_CREDITS[who].includes(hash.slice(0, 7)) && !author.toLowerCase().includes(who.toLowerCase()))
      return { hash, date, title, author: [author, ...extra].join(', ') }
    })
}

export default function patchNotes(): Plugin {
  return {
    name: 'patch-notes',
    resolveId: (id) => (id === ID ? RESOLVED : null),
    load: (id) => (id === RESOLVED ? `export default ${JSON.stringify(readNotes())}` : null),
  }
}
