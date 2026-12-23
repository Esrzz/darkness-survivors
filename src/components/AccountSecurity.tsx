import { useState } from 'react'
import { ACCOUNT_PW_MAX, ACCOUNT_PW_MIN, passwordProblem } from '../../shared/account'
import { ACCOUNT_ERRORS, changePassword, logoutOthers } from '../lib/account'

/** Configuración → Cuenta, solo cuentas propias del juego: cambiar la contraseña y cerrar las demás sesiones. */
export default function AccountSecurity({ token, name }: { token: string; name: string }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const weak = pw ? passwordProblem(pw, name) : null
  const ready = !!current && !!pw && !weak && pw === pw2
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    const r = await changePassword(token, current, pw)
    setBusy(false)
    if (!r.ok) return setNote(r.error === 'wrong' ? 'La contraseña actual no es esa.' : ACCOUNT_ERRORS[r.error])
    setOpen(false)
    setCurrent('')
    setPw('')
    setPw2('')
    setNote('Contraseña cambiada. Se cerró tu sesión en los demás dispositivos.')
  }
  const closeAll = async () => {
    setBusy(true)
    const r = await logoutOthers(token)
    setBusy(false)
    setNote(r.ok ? 'Listo: solo quedó abierta esta sesión.' : ACCOUNT_ERRORS[r.error])
  }

  return (
    <div className="st-row">
      <div className="st-label"><span>Contraseña y sesiones</span></div>
      {open ? (
        <form className="register-form" onSubmit={submit}>
          <input className="input" type="password" autoFocus maxLength={ACCOUNT_PW_MAX} placeholder="Contraseña actual" aria-label="Contraseña actual" autoComplete="current-password" value={current} onChange={(e) => (setCurrent(e.target.value), setNote(null))} />
          <input className="input" type="password" maxLength={ACCOUNT_PW_MAX} placeholder={`Contraseña nueva (mínimo ${ACCOUNT_PW_MIN})`} aria-label="Contraseña nueva" autoComplete="new-password" value={pw} aria-invalid={!!weak} onChange={(e) => (setPw(e.target.value), setNote(null))} />
          <input className="input" type="password" maxLength={ACCOUNT_PW_MAX} placeholder="Repetila" aria-label="Repetir contraseña nueva" autoComplete="new-password" value={pw2} aria-invalid={!!pw2 && pw !== pw2} onChange={(e) => setPw2(e.target.value)} />
          {(weak || (pw2 && pw !== pw2)) && <p className="register-missing" aria-live="polite">{weak ? ACCOUNT_ERRORS[weak] : 'Las dos contraseñas no son iguales.'}</p>}
          <div className="email-row">
            <button type="submit" className="btn" disabled={!ready || busy}>Cambiar contraseña</button>
            <button type="button" className="btn ghost" onClick={() => (setOpen(false), setNote(null))}>Cancelar</button>
          </div>
        </form>
      ) : (
        <div className="email-row">
          <button type="button" className="btn ghost" onClick={() => (setOpen(true), setNote(null))}>Cambiar contraseña</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={closeAll}>Cerrar sesión en los demás dispositivos</button>
        </div>
      )}
      {note && <p className="st-note" role="status">{note}</p>}
    </div>
  )
}
