import { useState } from 'react'
import { ACCOUNT_NAME_MAX, ACCOUNT_PW_MAX, ACCOUNT_PW_MIN, passwordProblem } from '../../shared/account'
import { ACCOUNT_ERRORS, finishRecover, startRecover, type StoredAccount } from '../lib/account'

/** Olvidó la contraseña: se le manda un código al correo confirmado y con él elige otra. */
export default function RecoverForm({ initial, onDone, onCancel }: { initial: string; onDone: (account: StoredAccount) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial)
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const weak = pw ? passwordProblem(pw, name) : null
  const ready = sent ? code.trim().length === 6 && !!pw && !weak : !!name.trim()
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    if (!sent) {
      const r = await startRecover(name.trim())
      setBusy(false)
      return r.ok ? setSent(true) : setProblem(ACCOUNT_ERRORS[r.error])
    }
    const r = await finishRecover(name.trim(), code.trim(), pw)
    setBusy(false)
    if (!r.ok) return setProblem(ACCOUNT_ERRORS[r.error])
    onDone({ token: r.value.token, id: r.value.account.id, name: r.value.account.name })
  }

  return (
    <form className="register-form" onSubmit={submit}>
      <p className="muted">{sent ? 'Si esa cuenta tiene un correo confirmado, le mandamos un código de 6 números. Vale por 15 minutos.' : 'Te mandamos un código al correo confirmado de tu cuenta del juego.'}</p>
      {!sent ? (
        <input className="input" autoFocus maxLength={ACCOUNT_NAME_MAX} placeholder="Nombre" aria-label="Nombre" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} />
      ) : (
        <>
          <input className="input" autoFocus inputMode="numeric" maxLength={6} placeholder="Código" aria-label="Código" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <input className="input" type="password" maxLength={ACCOUNT_PW_MAX} placeholder={`Contraseña nueva (mínimo ${ACCOUNT_PW_MIN})`} aria-label="Contraseña nueva" autoComplete="new-password" value={pw} aria-invalid={!!weak} onChange={(e) => setPw(e.target.value)} />
          {weak && <p className="register-missing" aria-live="polite">{ACCOUNT_ERRORS[weak]}</p>}
        </>
      )}
      {problem && <p className="err" role="alert">{problem}</p>}
      <button className="btn primary" type="submit" disabled={!ready || busy}>{sent ? 'Cambiar contraseña' : 'Mandar código'}</button>
      <button className="btn ghost" type="button" onClick={onCancel}>Volver</button>
    </form>
  )
}
