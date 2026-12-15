import { useEffect, useState } from 'react'
import type { PatchNote } from '../../tools/patch-notes'

interface Props {
  onClose: () => void
}

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Notas del parche: cada commit del repo (título, firma y fecha), del más nuevo al más viejo. Salen de `git log` al compilar. */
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
                <p className="patch-title">{note.title}</p>
                <span className="patch-meta">{note.author} · {date(note.date)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
