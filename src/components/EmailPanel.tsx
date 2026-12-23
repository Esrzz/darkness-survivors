import { useEffect, useState } from 'react'
import { REWARD_EMAIL, validEmail } from '../../shared/account'
import AccountSecurity from './AccountSecurity'
import type { AccountInfo } from '../../shared/account'
import { ACCOUNT_ERRORS, accountMe, setAccountEmail, verifyEmail } from '../lib/account'

const number = (n: number) => n.toLocaleString('es-AR')

/** Configuración → Cuenta: el correo de la cuenta (opcional; el primero regala oro). */
export default function EmailPanel({ token }: { token: string }) {
  const [info, setInfo] = useState<AccountInfo | null>(null)
  const saved = info ? info.email : undefined
  /** Se le mandó un código para confirmar el correo */
  const [code, setCode] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    let off = false
    accountMe(token).then((r) => {
      if (off) return
      if (r.ok) {
        setInfo(r.value)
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
    setInfo(r.value)
    setCode(null)
    setNote(first ? `Correo guardado. Ganaste ${number(REWARD_EMAIL)} monedas.` : 'Correo guardado.')
  }

  const verify = async (typed?: string) => {
    setBusy(true)
    const r = await verifyEmail(token, typed)
    setBusy(false)
    if (!r.ok) return setNote(r.error === 'locked' ? 'Ya te mandamos muchos códigos hoy. Probá mañana.' : ACCOUNT_ERRORS[r.error])
    setInfo(r.value)
    setCode(typed === undefined ? '' : null)
    setNote(typed === undefined ? `Te mandamos un código a ${saved}. Vale por 15 minutos.` : 'Correo confirmado: con él podés recuperar tu contraseña.')
  }

  return (
    <>
    {info?.own && <AccountSecurity token={token} name={info.name} />}
    <div className="st-row">
      <div className="st-label">
        <span>Correo</span>
      </div>
      <p className="st-hint">{saved ? 'Tu correo, por si alguna vez necesitás recuperar la cuenta.' : `Opcional. La primera vez que lo cargás ganás ${number(REWARD_EMAIL)} monedas.`}</p>
      <div className="email-row">
        <input className="input" type="email" maxLength={120} placeholder="Correo" aria-label="Correo" autoComplete="email" value={email} disabled={saved === undefined} aria-invalid={!!mail && !validEmail(mail)} onChange={(e) => (setEmail(e.target.value), setNote(null))} />
        <button type="button" className="btn" disabled={busy || !validEmail(mail) || mail === saved} onClick={save}>Guardar</button>
      </div>
      {/* Confirmarlo sirve para recuperar la contraseña: solo las cuentas propias, y si el servidor puede mandar correos */}
      {info?.own && info.mail && saved && mail === saved && !info.verified && (code === null ? (
        <div className="email-row"><button type="button" className="btn ghost" disabled={busy} onClick={() => verify()}>Confirmar correo</button></div>
      ) : (
        <div className="email-row">
          <input className="input" inputMode="numeric" maxLength={6} placeholder="Código" aria-label="Código" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button type="button" className="btn" disabled={busy || code.length !== 6} onClick={() => verify(code)}>Confirmar</button>
        </div>
      ))}
      {info?.verified && mail === saved && <p className="st-hint">Correo confirmado ✓</p>}
      {note && <p className="st-note" role="status">{note}</p>}
    </div>
    </>
  )
}
