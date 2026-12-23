import { useEffect, useState } from 'react'
import type { PatchNote } from '../../tools/patch-notes'
import { FALLBACK_MEMBERS, findAvatar } from '../lib/profile'
import Avatar from './Avatar'
import { useDialog } from '../lib/dialog'
import { useSmall } from '../lib/touch'

interface Props {
  /** Versión que ya había visto: lo de arriba de ella va como nuevo (null: solo la última) */
  seen: string | null
  onClose: () => void
}

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Cuántas notas se ven al abrir, y cuántas suma «Ver anteriores» */
const FIRST = 5
const MORE = 15
/** De las notas largas que ya no son nuevas se ven estos cambios, y el resto con un toque */
const BRIEF = 4
/** En el celular, además, de cada nota se ve solo el principio (de la última, un poco más) */
const BRIEF_PHONE = 1

/** Cada oración de la nota es un cambio, en su renglón */
const changes = (title: string): string[] => title.split(/(?<=[.!?…»)])\s+(?=[«¿¡]*[A-ZÁÉÍÓÚÑ0-9])/)

/** Firmas de IA y programas: si la firma nombra uno, va su ícono (`public/game/ia/<id>.png`; si falta, su inicial) */
const AI = [
  { id: 'claude', name: 'Claude', match: /claude|opus|sonnet|haiku|fable|mythos|anthropic/i },
  { id: 'codex', name: 'Codex', match: /codex/i },
  { id: 'chatgpt', name: 'ChatGPT', match: /chat\s*gpt|\bgpt|openai/i },
  { id: 'flowmusic', name: 'Google Flow Music', match: /flow\s*music/i },
  { id: 'gemini', name: 'Gemini', match: /gemini|nano\s*banana|google/i },
  { id: 'copilot', name: 'Copilot', match: /copilot/i },
  { id: 'kiro', name: 'Kiro', match: /kiro/i },
  { id: 'photoshop', name: 'Photoshop', match: /photoshop/i },
  { id: 'elevenlabs', name: 'Eleven Labs', match: /eleven\s*labs/i },
  { id: 'grok', name: 'Grok', match: /grok/i },
  { id: 'deepseek', name: 'DeepSeek', match: /deepseek/i },
]

/** Lo que no firmó una IA ni otro miembro del Discord lo hizo Misunder (con cualquiera de sus firmas): va su foto */
const OWNER = FALLBACK_MEMBERS.find((m) => m.name === 'Misunder')

/** Quiénes firmaron: «Claude Sonnet 5.5, Misundertood» son dos. Cada uno con su ícono, sin repetir. */
function signers(author: string): { key: string; name: string; src: string | null | undefined }[] {
  const out: { key: string; name: string; src: string | null | undefined }[] = []
  for (const part of author.split(/\s*(?:,|&|\+|\by\b)\s*/)) {
    if (!part.trim()) continue
    const ai = AI.find((item) => item.match.test(part))
    const member = ai ? null : findAvatar(part, FALLBACK_MEMBERS)
    const who = ai ? { key: ai.id, name: ai.name, src: `/game/ia/${ai.id}.png` } : member ? { key: member.id, name: member.name, src: member.avatar } : { key: 'owner', name: OWNER?.name ?? part, src: OWNER?.avatar }
    if (!out.some((o) => o.key === who.key)) out.push(who)
  }
  return out.length ? out : [{ key: 'owner', name: OWNER?.name ?? author, src: OWNER?.avatar }]
}

function Changes({ title, brief }: { title: string; brief: number }) {
  const [open, setOpen] = useState(false)
  const list = changes(title)
  if (list.length === 1) return <p className="patch-title">{title}</p>
  const hidden = brief && !open && list.length > brief + 1 ? list.length - brief : 0
  return (
    <>
      <ul className="patch-changes">{list.slice(0, list.length - hidden).map((text) => <li key={text}>{text}</li>)}</ul>
      {hidden > 0 && <button type="button" className="link patch-more" onClick={() => setOpen(true)}>Ver {hidden} cambios más</button>}
    </>
  )
}

function NoteIcons({ author }: { author: string }) {
  return (
    <span className="patch-icons">
      {signers(author).map((who) => (
        <Avatar key={who.key} name={who.name} src={who.src} size={28} />
      ))}
    </span>
  )
}

/** Notas del parche: cada commit del repo (título, firma, fecha y el ícono de quién lo hizo), del más nuevo al más viejo. Salen de `git log` al compilar. */
export default function PatchNotesModal({ seen, onClose }: Props) {
  const dialog = useDialog()
  const small = useSmall()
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

  const at = seen === null || !notes ? 1 : notes.findIndex((n) => n.hash === seen)
  const fresh = at < 0 ? 1 : at
  const [shown, setShown] = useState(FIRST)
  const visible = notes?.slice(0, Math.max(shown, Math.min(fresh, 30))) ?? []

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal patch-modal" role="dialog" aria-modal="true" aria-labelledby="patch-title">
        <div className="st-header">
          <h2 id="patch-title">Notas del parche</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {notes === null && <p className="st-hint">Cargando…</p>}
        {notes?.length === 0 && <p className="st-hint">No hay notas.</p>}
        {!!notes?.length && (
          <ol className="patch-list">
            {visible.map((note, i) => (
              <li key={note.hash}>
                <NoteIcons author={note.author} />
                <div>
                  {i < fresh && <span className="new-tag">Nuevo</span>}
                  <Changes title={note.title} brief={small ? (i ? BRIEF_PHONE : BRIEF) : i > 0 && i >= fresh ? BRIEF : 0} />
                  <span className="patch-meta">{note.author} · {date(note.date)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
        {!!notes && visible.length < notes.length && <button type="button" className="btn ghost" onClick={() => setShown(visible.length + MORE)}>Ver anteriores</button>}
      </section>
    </div>
  )
}
