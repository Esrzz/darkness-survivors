import { useCallback, useEffect, useRef, useState } from 'react'
import { SUPPORT_MESSAGE_MAX, SUPPORT_NOTE_MAX, TICKET_KINDS, type Ticket, type TicketKind } from '../../shared/support'
import { ACCOUNT_ERRORS, listTickets, noteTicket, replyTicket, resolveTicket } from '../lib/account'
import { ago } from '../lib/ago'
import { useDialog } from '../lib/dialog'
import { normalizeName } from '../lib/profile'

interface Props {
  token: string
  /** Ticket para mostrar de entrada (al volver del panel de usuarios) */
  focus?: number | null
  /** Abre el panel de usuarios con quien mandó el ticket */
  onUser?: (user: { id: string; name: string }, ticket: number) => void
  onClose: () => void
}

const when = (at: number) => new Date(at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })

type Writing = { id: number; what: 'reply' | 'note'; text: string }

/** Para los desarrolladores: los pedidos de soporte. Se responden acá (a un invitado, por correo) y se marcan como resueltos. */
export default function TicketsModal({ token, focus = null, onUser, onClose }: Props) {
  const dialog = useDialog()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [kind, setKind] = useState<TicketKind | null>(null)
  const [search, setSearch] = useState('')
  const [writing, setWriting] = useState<Writing | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const focused = useRef<HTMLElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        // Escribiendo, Escape cancela eso y no se pierde la ventana
        if (writing) setWriting(null)
        else onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, writing])

  const load = useCallback(async () => {
    const r = await listTickets(token)
    if (r.ok) {
      setTickets(r.value)
      if (focus !== null && r.value.some((t) => t.id === focus && t.done)) setShowDone(true)
    } else setProblem(ACCOUNT_ERRORS[r.error])
  }, [token, focus])
  useEffect(() => {
    void load()
  }, [load])
  const loaded = tickets !== null
  useEffect(() => {
    if (loaded) focused.current?.scrollIntoView({ block: 'center' })
  }, [loaded])

  const change = (id: number, with_: Partial<Ticket>) => setTickets((all) => all?.map((x) => (x.id === id ? { ...x, ...with_ } : x)) ?? null)

  const toggle = async (t: Ticket) => {
    change(t.id, { done: !t.done })
    const r = await resolveTicket(token, t.id, !t.done)
    if (!r.ok) {
      setProblem(ACCOUNT_ERRORS[r.error])
      void load()
    }
  }

  const send = async (t: Ticket, done: boolean) => {
    if (!writing || busy) return
    const text = writing.text.trim()
    setBusy(true)
    setProblem(null)
    if (writing.what === 'note') {
      const r = await noteTicket(token, t.id, text)
      if (r.ok) change(t.id, { note: text })
      else setProblem(ACCOUNT_ERRORS[r.error])
      if (r.ok) setWriting(null)
    } else {
      const r = await replyTicket(token, t.id, text, done)
      if (r.ok) change(t.id, { replies: [...t.replies, r.value], done: t.done || done })
      else setProblem(ACCOUNT_ERRORS[r.error])
      if (r.ok) setWriting(null)
    }
    setBusy(false)
  }

  const wanted = normalizeName(search)
  const matches = (tickets ?? []).filter((t) => (!kind || t.kind === kind) && (!wanted || normalizeName([t.name, t.email, t.subject, t.message, t.note, `#${t.id}`].join(' ')).includes(wanted)))
  const open = matches.filter((t) => !t.done)
  const done = matches.filter((t) => t.done)
  const shown = showDone ? done : open
  const filtering = !!kind || !!wanted

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !writing?.text && onClose()}>
      <section className="modal tickets-modal" role="dialog" aria-modal="true" aria-labelledby="tickets-title">
        <div className="st-header">
          <h2 id="tickets-title">Tickets de soporte</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="tickets-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!showDone} className={`st-tab${!showDone ? ' on' : ''}`} onClick={() => setShowDone(false)}>Abiertos ({open.length})</button>
          <button type="button" role="tab" aria-selected={showDone} className={`st-tab${showDone ? ' on' : ''}`} onClick={() => setShowDone(true)}>Resueltos ({done.length})</button>
        </div>
        <div className="tickets-filters">
          <input className="input" type="search" placeholder="Buscar en los tickets" aria-label="Buscar en los tickets" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="st-choices" role="radiogroup" aria-label="Tipo">
            <button type="button" role="radio" aria-checked={!kind} className={`st-choice${!kind ? ' on' : ''}`} onClick={() => setKind(null)}>Todos</button>
            {TICKET_KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={`st-choice${kind === k.id ? ' on' : ''}`} onClick={() => setKind(k.id)}>{k.label}</button>
            ))}
          </div>
        </div>
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="tickets-list">
          {tickets === null && !problem && <p className="muted">Cargando…</p>}
          {tickets !== null && shown.length === 0 && <p className="muted">{filtering ? 'Ningún ticket coincide.' : showDone ? 'Todavía no hay tickets resueltos.' : 'No hay tickets abiertos.'}</p>}
          {shown.map((t) => {
            const now = writing?.id === t.id ? writing : null
            return (
              <article key={t.id} ref={t.id === focus ? focused : undefined} className={`ticket${t.done ? ' done' : ''}${t.id === focus ? ' focus' : ''}`}>
                <header className="ticket-head">
                  <strong>{t.kind && <span className={`ticket-kind ${t.kind}`}>{TICKET_KINDS.find((k) => k.id === t.kind)?.label}</span>}{t.subject}</strong>
                  <small title={when(t.at)}>#{t.id} · {ago(t.at)}</small>
                </header>
                <p className="ticket-from">
                  {t.user && onUser ? (
                    <button type="button" className="link ticket-user" title="Abrir en el panel de usuarios" onClick={() => onUser({ id: t.user, name: t.name }, t.id)}>{t.name}</button>
                  ) : (
                    t.name
                  )}
                  {!t.user && <small> (invitado)</small>} · <a href={`mailto:${t.email}?subject=${encodeURIComponent('Re: ' + t.subject)}`}>{t.email}</a>
                </p>
                <p className="ticket-message">{t.message}</p>
                {t.info && <small className="muted">{t.info}</small>}
                {t.replies.map((r) => (
                  <div key={r.id} className="ticket-reply">
                    <small>{r.by} respondió {ago(r.at)}</small>
                    <p className="ticket-message">{r.text}</p>
                  </div>
                ))}
                {t.note && now?.what !== 'note' && (
                  <div className="ticket-note">
                    <small>Nota interna</small>
                    <p className="ticket-message">{t.note}</p>
                  </div>
                )}
                {now ? (
                  <div className="ticket-write">
                    <textarea
                      className="input support-message"
                      autoFocus
                      rows={4}
                      maxLength={now.what === 'reply' ? SUPPORT_MESSAGE_MAX : SUPPORT_NOTE_MAX}
                      placeholder={now.what === 'reply' ? 'La respuesta le aparece en Soporte' : 'Solo la ven los desarrolladores'}
                      aria-label={now.what === 'reply' ? 'Respuesta' : 'Nota interna'}
                      value={now.text}
                      onChange={(e) => setWriting({ ...now, text: e.target.value })}
                    />
                    <div className="ticket-actions">
                      {now.what === 'reply' ? (
                        <>
                          {!t.done && <button type="button" className="btn small primary" disabled={busy || !now.text.trim()} onClick={() => void send(t, true)}>Responder y resolver</button>}
                          <button type="button" className="btn small" disabled={busy || !now.text.trim()} onClick={() => void send(t, false)}>Responder</button>
                        </>
                      ) : (
                        <button type="button" className="btn small" disabled={busy} onClick={() => void send(t, false)}>Guardar nota</button>
                      )}
                      <button type="button" className="btn small ghost" onClick={() => setWriting(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <div className="ticket-actions">
                    {t.user && <button type="button" className="btn small" onClick={() => setWriting({ id: t.id, what: 'reply', text: '' })}>Responder</button>}
                    <button type="button" className="btn small ghost" onClick={() => setWriting({ id: t.id, what: 'note', text: t.note })}>{t.note ? 'Editar nota' : 'Agregar nota'}</button>
                    <button type="button" className="btn small ghost" onClick={() => void toggle(t)}>{t.done ? 'Reabrir' : 'Marcar resuelto'}</button>
                    {!t.user && <small className="muted">Es un invitado: respondele por correo.</small>}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}
