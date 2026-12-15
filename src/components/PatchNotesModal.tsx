import { useEffect, useState } from 'react'
import type { PatchNote } from '../../tools/patch-notes'
import { FALLBACK_MEMBERS } from '../lib/profile'
import Avatar from './Avatar'

interface Props {
  onClose: () => void
}

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Firmas de IA: si la firma nombra un modelo, va su ícono (`public/game/ia/<id>.png`; si falta, su inicial) */
const AI = [
  { id: 'claude', name: 'Claude', match: /claude|opus|sonnet|haiku|fable|mythos|anthropic/i },
  { id: 'chatgpt', name: 'ChatGPT', match: /chat\s*gpt|\bgpt|openai|codex/i },
  { id: 'gemini', name: 'Gemini', match: /gemini/i },
  { id: 'copilot', name: 'Copilot', match: /copilot/i },
  { id: 'kiro', name: 'Kiro', match: /kiro/i },
  { id: 'grok', name: 'Grok', match: /grok/i },
  { id: 'deepseek', name: 'DeepSeek', match: /deepseek/i },
]

/** Lo que no firmó una IA lo hizo Misunder: va su foto de Discord */
const OWNER = FALLBACK_MEMBERS.find((m) => m.name === 'Misunder')

function NoteIcon({ author }: { author: string }) {
  const ai = AI.find((item) => item.match.test(author))
  if (ai) return <Avatar name={ai.name} src={`/game/ia/${ai.id}.png`} size={28} />
  return <Avatar name={OWNER?.name ?? author} src={OWNER?.avatar} size={28} />
}

/** Notas del parche: cada commit del repo (título, firma, fecha y el ícono de quién lo hizo), del más nuevo al más viejo. Salen de `git log` al compilar. */
export default function PatchNotesModal({ onClose }: Props) {
  const [notes, setNotes] = useState<PatchNote[] | null>(null)

  // Se cargan aparte para no sumarle los textos de todos los commits a la carga inicial del juego
  useEffect(() => {
    import('virtual:patch-notes').then((module) => setNotes(module.default), () => setNotes([]))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal patch-modal" role="dialog" aria-modal="true" aria-labelledby="patch-title">
        <div className="st-header">
          <h2 id="patch-title">Notas del parche</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>×</button>
        </div>
        {notes === null && <p className="st-hint">Cargando…</p>}
        {notes?.length === 0 && <p className="st-hint">No hay notas.</p>}
        {!!notes?.length && (
          <ol className="patch-list">
            {notes.map((note) => (
              <li key={note.hash}>
                <NoteIcon author={note.author} />
                <div>
                  <p className="patch-title">{note.title}</p>
                  <span className="patch-meta">{note.author} · {date(note.date)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
