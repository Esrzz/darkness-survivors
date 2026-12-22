import { useEffect, useState } from 'react'
import { REWARD_EMAIL, validEmail } from '../../shared/account'
import { ACCOUNT_ERRORS, accountMe, setAccountEmail } from '../lib/account'

const number = (n: number) => n.toLocaleString('es-AR')

/** Configuración → Cuenta: el correo de la cuenta (opcional; el primero regala oro). */
export default function EmailPanel({ token }: { token: string }) {
  const [saved, setSaved] = useState<string | null | undefined>(undefined)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let off = false
    accountMe(token).then((r) => {
      if (off) return
      if (r.ok) {
        setSaved(r.value.email)
        setEmail(r.value.email ?? '')
      } else setNote(ACCOUNT_ERRORS[r.error])
    })
    return () => {
      off = true
    }
  }, [token])

  const mail = email.trim()
  const save = async () => {
    if (!validEmail(mail) || busy) return
    setBusy(true)
    const first = !saved
    const r = await setAccountEmail(token, mail)
    setBusy(false)
    if (!r.ok) return setNote(ACCOUNT_ERRORS[r.error])
    setSaved(r.value.email)
    setNote(first ? `Correo guardado. Ganaste ${number(REWARD_EMAIL)} monedas.` : 'Correo guardado.')
  }

  return (
    <div className="st-row">
      <div className="st-label">
        <span>Correo</span>
      </div>
      <p className="st-hint">{saved ? 'Tu correo, por si alguna vez necesitás recuperar la cuenta.' : `Opcional. La primera vez que lo cargás ganás ${number(REWARD_EMAIL)} monedas.`}</p>
      <div className="email-row">
        <input className="input" type="email" maxLength={120} placeholder="Correo" aria-label="Correo" autoComplete="email" value={email} disabled={saved === undefined} aria-invalid={!!mail && !validEmail(mail)} onChange={(e) => (setEmail(e.target.value), setNote(null))} />
        <button type="button" className="btn" disabled={busy || !validEmail(mail) || mail === saved} onClick={save}>Guardar</button>
      </div>
      {note && <p className="st-note" role="status">{note}</p>}
    </div>
  )
}
