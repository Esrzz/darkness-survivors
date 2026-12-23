import { useCallback, useEffect, useState } from 'react'
import type { RankingReview } from '../../shared/ranking'
import { ROOM_MAPS } from '../../shared/room'
import { CHARACTERS } from '../game/sprite'
import { ACCOUNT_ERRORS, decideReview, listReviews } from '../lib/account'
import { ago } from '../lib/ago'
import { useDialog } from '../lib/dialog'
import { formatTime } from '../lib/ranking'

interface Props {
  token: string
  /** Abre el panel de usuarios con ese jugador */
  onUser?: (user: { id: string; name: string }) => void
  onClose: () => void
}

const WHY: Record<RankingReview['why'], string> = {
  rapido: 'Es más largo que el tiempo que estuvo jugando según el servidor.',
  largo: 'Es un tiempo muy largo.',
}
const mapName = (map: string) => (map.startsWith('dia-') ? `Desafío del ${map.slice(4).split('-').reverse().join('/')}` : (ROOM_MAPS.find((m) => m.id === map)?.name ?? map))

/** Para los desarrolladores: los tiempos dudosos del ranking. No figuran hasta que se aprueban. */
export default function ReviewsModal({ token, onUser, onClose }: Props) {
  const dialog = useDialog()
  const [runs, setRuns] = useState<RankingReview[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const load = useCallback(async () => {
    const r = await listReviews(token)
    if (r.ok) setRuns(r.value)
    else setProblem(ACCOUNT_ERRORS[r.error])
  }, [token])
  useEffect(() => void load(), [load])

  const decide = async (id: number, ok: boolean) => {
    setBusy(true)
    const r = await decideReview(token, id, ok)
    setBusy(false)
    if (!r.ok) return setProblem(ACCOUNT_ERRORS[r.error])
    setProblem(null)
    setRuns((list) => list?.filter((run) => run.id !== id) ?? null)
  }

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal tickets-modal" role="dialog" aria-modal="true" aria-labelledby="reviews-title">
        <div className="st-header">
          <h2 id="reviews-title">Tiempos para revisar</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <p className="st-hint">No aparecen en el ranking hasta que los apruebes. Si los rechazás, se borran.</p>
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="tickets-list">
          {runs === null && !problem && <p className="muted">Cargando…</p>}
          {runs?.length === 0 && <p className="muted">No hay tiempos para revisar.</p>}
          {runs?.map((run) => (
            <article key={run.id} className="ticket">
              <header className="ticket-head">
                <strong>{formatTime(run.time)} · {mapName(run.map)} · {run.mode === 'solo' ? 'Solo' : 'En grupo'}</strong>
                <small>{ago(run.at)}</small>
              </header>
              <p className="ticket-from">
                {run.players.map((p, i) => (
                  <span key={p.id || i}>
                    {i > 0 && ', '}
                    {onUser && p.id ? <button type="button" className="link ticket-user" title="Abrir en el panel de usuarios" onClick={() => onUser({ id: p.id, name: p.name })}>{p.name}</button> : p.name}
                    <small> ({CHARACTERS.find((c) => c.id === p.character)?.name ?? p.character})</small>
                  </span>
                ))}
              </p>
              <p className="ticket-message">{WHY[run.why]}</p>
              <div className="ticket-actions">
                <button type="button" className="btn" disabled={busy} onClick={() => void decide(run.id, true)}>Aprobar</button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void decide(run.id, false)}>Rechazar</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
