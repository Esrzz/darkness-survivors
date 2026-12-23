import { useState } from 'react'
import { ACCOUNT_NAME_MAX, ACCOUNT_PW_MAX, ACCOUNT_PW_MIN, REWARD_EMAIL, validAccountName, passwordProblem, validEmail } from '../../shared/account'
import { ACCOUNT_ERRORS, registerAccount, type StoredAccount } from '../lib/account'

interface Props {
  /** Se creó la cuenta (ya con su sesión) */
  onDone: (account: StoredAccount) => void
  onCancel?: () => void
}

const number = (n: number) => n.toLocaleString('es-AR')

/** Crear una cuenta del juego: nombre, contraseña y, si quiere, correo (regala oro). */
export default function RegisterForm({ onDone, onCancel }: Props) {
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [email, setEmail] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const mail = email.trim()
  // Lo que falta para poder crearla: se dice a medida que se completa
  const missing = [
    !name.trim() ? 'un nombre' : !validAccountName(name) ? `un nombre válido (hasta ${ACCOUNT_NAME_MAX} letras)` : '',
    !pw ? 'una contraseña' : pw.length < ACCOUNT_PW_MIN ? `${ACCOUNT_PW_MIN - pw.length} ${ACCOUNT_PW_MIN - pw.length === 1 ? 'letra más' : 'letras más'} en la contraseña` : passwordProblem(pw, name) === 'common' ? 'una contraseña menos fácil de adivinar' : '',
    pw && pw !== pw2 ? (pw2 ? 'que las dos contraseñas sean iguales' : 'repetir la contraseña') : '',
    mail && !validEmail(mail) ? 'un correo válido (o dejarlo vacío)' : '',
  ].filter(Boolean)
  const ready = !missing.length

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    const r = await registerAccount(name.trim(), pw, mail)
    setBusy(false)
    if (!r.ok) return setProblem(ACCOUNT_ERRORS[r.error])
    onDone({ token: r.value.token, id: r.value.account.id, name: r.value.account.name })
  }

  return (
    <form className="register-form" onSubmit={submit}>
      <input className="input" maxLength={ACCOUNT_NAME_MAX} placeholder="Nombre" autoComplete="username" aria-label="Nombre" value={name} onChange={(e) => (setName(e.target.value), setProblem(null))} />
      <input className="input" type={showPw ? 'text' : 'password'} maxLength={ACCOUNT_PW_MAX} placeholder={`Contraseña (mínimo ${ACCOUNT_PW_MIN})`} autoComplete="new-password" aria-label="Contraseña" value={pw} onChange={(e) => (setPw(e.target.value), setProblem(null))} />
      <input className="input" type={showPw ? 'text' : 'password'} maxLength={ACCOUNT_PW_MAX} placeholder="Repetila" autoComplete="new-password" aria-label="Repetir contraseña" value={pw2} aria-invalid={!!pw2 && pw2 !== pw} onChange={(e) => (setPw2(e.target.value), setProblem(null))} />
      <label className="show-password"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Mostrar contraseña</label>
      <input className="input" type="email" maxLength={120} placeholder="Correo (opcional)" autoComplete="email" aria-label="Correo (opcional)" value={email} aria-invalid={!!mail && !validEmail(mail)} onChange={(e) => (setEmail(e.target.value), setProblem(null))} />
      <p className="muted register-hint">Con un correo ganás {number(REWARD_EMAIL)} monedas. También lo podés cargar después, desde Configuración.</p>
      {!ready && (name || pw || pw2 || mail) && <p className="register-missing" aria-live="polite">Falta {missing.join(', ')}.</p>}
      {problem && <p className="err" role="alert">{problem}</p>}
      <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? 'Creando…' : 'Crear cuenta'}</button>
      {onCancel && (
        <button className="btn ghost" type="button" onClick={onCancel}>Volver</button>
      )}
    </form>
  )
}
