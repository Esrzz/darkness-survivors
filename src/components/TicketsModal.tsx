import { useCallback, useEffect, useState } from 'react'
import { TICKET_KINDS, type Ticket } from '../../shared/support'
import { ACCOUNT_ERRORS, listTickets, resolveTicket } from '../lib/account'
import { useDialog } from '../lib/dialog'

interface Props {
  token: string
  /** Abre el panel de usuarios con quien mandó el ticket */
  onUser?: (user: { id: string; name: string }) => void
  onClose: () => void
}

const when = (at: number) => new Date(at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })

/** Para los desarrolladores: los pedidos de soporte. Se responden por correo y se marcan como resueltos. */
export default function TicketsModal({ token, onUser, onClose }: Props) {
  const dialog = useDialog()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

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

  const load = useCallback(async () => {
    const r = await listTickets(token)
    if (r.ok) setTickets(r.value)
    else setProblem(ACCOUNT_ERRORS[r.error])
  }, [token])
  useEffect(() => {
    void load()
  }, [load])

  const toggle = async (t: Ticket) => {
    setTickets((all) => all?.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)) ?? null)
    const r = await resolveTicket(token, t.id, !t.done)
    if (!r.ok) {
      setProblem(ACCOUNT_ERRORS[r.error])
      void load()
    }
  }

  const open = tickets?.filter((t) => !t.done) ?? []
  const done = tickets?.filter((t) => t.done) ?? []
  const shown = showDone ? done : open

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal tickets-modal" role="dialog" aria-modal="true" aria-labelledby="tickets-title">
        <div className="st-header">
          <h2 id="tickets-title">Tickets de soporte</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="tickets-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!showDone} className={`st-tab${!showDone ? ' on' : ''}`} onClick={() => setShowDone(false)}>Abiertos ({open.length})</button>
          <button type="button" role="tab" aria-selected={showDone} className={`st-tab${showDone ? ' on' : ''}`} onClick={() => setShowDone(true)}>Resueltos ({done.length})</button>
        </div>
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="tickets-list">
          {tickets === null && !problem && <p className="muted">Cargando…</p>}
          {tickets !== null && shown.length === 0 && <p className="muted">{showDone ? 'Todavía no hay tickets resueltos.' : 'No hay tickets abiertos.'}</p>}
          {shown.map((t) => (
            <article key={t.id} className={`ticket${t.done ? ' done' : ''}`}>
              <header className="ticket-head">
                <strong>{t.kind && <span className={`ticket-kind ${t.kind}`}>{TICKET_KINDS.find((k) => k.id === t.kind)?.label}</span>}{t.subject}</strong>
                <small>#{t.id} · {when(t.at)}</small>
              </header>
              <p className="ticket-from">
                {t.user && onUser ? (
                  <button type="button" className="link ticket-user" title="Abrir en el panel de usuarios" onClick={() => onUser({ id: t.user, name: t.name })}>{t.name}</button>
                ) : (
                  t.name
                )}
                {!t.user && <small> (invitado)</small>} · <a href={`mailto:${t.email}?subject=${encodeURIComponent('Re: ' + t.subject)}`}>{t.email}</a>
              </p>
              <p className="ticket-message">{t.message}</p>
              {t.info && <small className="muted">{t.info}</small>}
              <button type="button" className="btn ghost" onClick={() => toggle(t)}>{t.done ? 'Reabrir' : 'Marcar resuelto'}</button>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
