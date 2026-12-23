import { useEffect, useState } from 'react'
import { validEmail } from '../../shared/account'
import { SUPPORT_MESSAGE_MAX, SUPPORT_SUBJECT_MAX, TICKET_KINDS, type MyTicket, type TicketKind } from '../../shared/support'
import { ACCOUNT_ERRORS, accountMe, myTickets, seeTickets, sendTicket } from '../lib/account'
import { ago } from '../lib/ago'
import { useDialog } from '../lib/dialog'
import { useSmall } from '../lib/touch'
import { getSettings } from '../lib/settingsStore'
import { QUALITIES } from '../lib/settings'

interface Props {
  /** Sesión de la cuenta (los invitados no tienen) */
  token: string | null
  name: string
  onClose: () => void
}

/** Navegador y sistema, en corto (del texto con que se presenta el navegador) */
function browserName(): string {
  const ua = navigator.userAgent
  const browser = ([['Edg', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Version', 'Safari']] as const).find(([id]) => ua.includes(`${id}/`))
  const version = browser && ua.match(new RegExp(`${browser[0]}/(\\d+)`))?.[1]
  const system = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return [browser ? `${browser[1]} ${version ?? ''}`.trim() : 'Navegador desconocido', system].filter(Boolean).join(' en ')
}
/** Lo que se manda solo con el mensaje (se muestra antes de enviar) */
const techInfo = () => `Versión ${__VERSION__} · calidad ${QUALITIES.find((q) => q.id === getSettings().video.quality)?.label ?? '?'} · ${browserName()} · ventana de ${window.innerWidth}×${window.innerHeight}`

/** Soporte: un mensaje para los desarrolladores, que llega como ticket. La respuesta se lee acá (con cuenta) o llega por correo. */
export default function SupportModal({ token, name, onClose }: Props) {
  const dialog = useDialog()
  // En el celular el formulario se abre recién al elegir qué se manda
  const small = useSmall()
  const [mine, setMine] = useState<MyTicket[]>([])
  const [reading, setReading] = useState(false)
  // Los mensajes que ya mandó: si hay una respuesta sin leer, se abre ahí
  useEffect(() => {
    if (!token) return
    let off = false
    void myTickets(token).then((r) => {
      if (off || !r.ok) return
      setMine(r.value)
      if (r.value.some((t) => t.unread)) setReading(true)
    })
    return () => {
      off = true
    }
  }, [token])
  const unread = mine.some((t) => t.unread)
  useEffect(() => {
    if (token && reading && unread) void seeTickets(token)
  }, [token, reading, unread])
  const [email, setEmail] = useState('')
  const [kind, setKind] = useState<TicketKind | null>(null)
  const [info] = useState(techInfo)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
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

  // Si la cuenta tiene correo, ya viene puesto
  useEffect(() => {
    if (!token) return
    let off = false
    accountMe(token).then((r) => {
      if (!off && r.ok && r.value.email) setEmail((now) => now || (r.value.email ?? ''))
    })
    return () => {
      off = true
    }
  }, [token])

  const mail = email.trim()
  const ready = !!kind && validEmail(mail) && subject.trim().length > 0 && message.trim().length >= 5

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    const r = await sendTicket(token, { name, email: mail, subject: subject.trim(), message: message.trim(), kind: kind!, info })
    setBusy(false)
    if (r.ok) return setSent(true)
    setProblem(r.error === 'locked' ? 'Mandaste varios mensajes seguidos. Probá de nuevo en un rato.' : ACCOUNT_ERRORS[r.error])
  }

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal support-modal" role="dialog" aria-modal="true" aria-labelledby="support-title">
        <div className="st-header">
          <h2 id="support-title">Soporte</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {mine.length > 0 && (
          <div className="tickets-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!reading} className={`st-tab${!reading ? ' on' : ''}`} onClick={() => setReading(false)}>Escribir</button>
            <button type="button" role="tab" aria-selected={reading} className={`st-tab${reading ? ' on' : ''}`} onClick={() => setReading(true)}>Mis mensajes ({mine.length})</button>
          </div>
        )}
        {reading ? (
          <div className="tickets-list support-mine">
            {mine.map((t) => (
              <details key={t.id} className="ticket" open={!small || t.unread || mine.length === 1}>
                <summary className="ticket-head">
                  <strong>{t.unread && <span className="new-tag">Nuevo</span>}{t.subject}</strong>
                  <small>{ago(t.at)}</small>
                </summary>
                <p className="ticket-message">{t.message}</p>
                {t.replies.map((r) => (
                  <div key={r.id} className="ticket-reply">
                    <small>Respuesta de Soporte · {ago(r.at)}</small>
                    <p className="ticket-message">{r.text}</p>
                  </div>
                ))}
                {!t.replies.length && <small className="muted">{t.done ? 'Resuelto.' : 'Todavía sin respuesta.'}</small>}
              </details>
            ))}
          </div>
        ) : sent ? (
          <>
            <p>Recibimos tu mensaje. {token ? `Te respondemos acá, en Soporte, o a ${mail}.` : `Te vamos a responder a ${mail}.`}</p>
            <button type="button" className="btn primary" onClick={onClose}>Cerrar</button>
          </>
        ) : (
          <form className="support-form" onSubmit={submit}>
            <p className="muted">Contanos y te respondemos {token ? 'acá mismo o por correo' : 'por correo'}. ¿Qué nos querés mandar?</p>
            <div className="st-choices" role="radiogroup" aria-label="Qué nos querés mandar">
              {TICKET_KINDS.map((k) => (
                <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={`st-choice${kind === k.id ? ' on' : ''}`} onClick={() => setKind(k.id)}>{k.label}</button>
              ))}
            </div>
            {(!small || kind) && (<>
            <input className="input" type="email" maxLength={120} placeholder="Tu correo" aria-label="Tu correo" autoComplete="email" value={email} aria-invalid={!!mail && !validEmail(mail)} onChange={(e) => (setEmail(e.target.value), setProblem(null))} />
            <input className="input" maxLength={SUPPORT_SUBJECT_MAX} placeholder="Asunto" aria-label="Asunto" value={subject} onChange={(e) => (setSubject(e.target.value), setProblem(null))} />
            <textarea className="input support-message" maxLength={SUPPORT_MESSAGE_MAX} placeholder={kind === 'error' ? 'Qué pasó y qué estabas haciendo' : kind === 'idea' ? 'Contanos tu idea' : 'Mensaje'} aria-label="Mensaje" rows={small ? 4 : 7} value={message} onChange={(e) => (setMessage(e.target.value), setProblem(null))} />
            <small className="muted">Se manda también: {info}.</small>
            {problem && <p className="err" role="alert">{problem}</p>}
            <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? 'Enviando…' : 'Enviar'}</button>
            </>)}
          </form>
        )}
      </section>
    </div>
  )
}
