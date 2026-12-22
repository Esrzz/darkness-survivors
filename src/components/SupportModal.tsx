import { useEffect, useState } from 'react'
import { validEmail } from '../../shared/account'
import { SUPPORT_MESSAGE_MAX, SUPPORT_SUBJECT_MAX } from '../../shared/support'
import { ACCOUNT_ERRORS, accountMe, sendTicket } from '../lib/account'
import { useDialog } from '../lib/dialog'

interface Props {
  /** Sesión de la cuenta (los invitados no tienen) */
  token: string | null
  name: string
  onClose: () => void
}

/** Soporte: un mensaje para los desarrolladores, que llega como ticket. Responden por correo. */
export default function SupportModal({ token, name, onClose }: Props) {
  const dialog = useDialog()
  const [email, setEmail] = useState('')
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
  const ready = validEmail(mail) && subject.trim().length > 0 && message.trim().length >= 5

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    const r = await sendTicket(token, { name, email: mail, subject: subject.trim(), message: message.trim() })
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
        {sent ? (
          <>
            <p>Recibimos tu mensaje. Te vamos a responder a {mail}.</p>
            <button type="button" className="btn primary" onClick={onClose}>Cerrar</button>
          </>
        ) : (
          <form className="support-form" onSubmit={submit}>
            <p className="muted">¿Encontraste un error o tenés una idea? Contanos y te respondemos por correo.</p>
            <input className="input" type="email" maxLength={120} placeholder="Tu correo" aria-label="Tu correo" autoComplete="email" value={email} aria-invalid={!!mail && !validEmail(mail)} onChange={(e) => (setEmail(e.target.value), setProblem(null))} />
            <input className="input" maxLength={SUPPORT_SUBJECT_MAX} placeholder="Asunto" aria-label="Asunto" value={subject} onChange={(e) => (setSubject(e.target.value), setProblem(null))} />
            <textarea className="input support-message" maxLength={SUPPORT_MESSAGE_MAX} placeholder="Mensaje" aria-label="Mensaje" rows={7} value={message} onChange={(e) => (setMessage(e.target.value), setProblem(null))} />
            {problem && <p className="err" role="alert">{problem}</p>}
            <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? 'Enviando…' : 'Enviar'}</button>
          </form>
        )}
      </section>
    </div>
  )
}
