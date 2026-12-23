import { useEffect, useState } from 'react'
import RecoverForm from './RecoverForm'
import Avatar from './Avatar'
import { loginUrl } from '../lib/auth'
import { pwLogin } from '../lib/password'
import { ACCOUNT_ERRORS, accountOptions, loginAccount, type StoredAccount } from '../lib/account'
import RegisterForm from './RegisterForm'
import SupportModal from './SupportModal'
import { findAvatar, NAME_MAX, suggest, validName } from '../lib/profile'
import type { DiscordAvatar } from '../lib/profile'
import { canDownload } from '../lib/desktop'
import DownloadModal from './DownloadModal'

interface Props {
  members: DiscordAvatar[]
  error: string | null
  /** El Worker devolvió una sesión (nombre + contraseña de perfil) */
  onToken: (token: string) => void
  /** Entró con una cuenta del juego (o la acaba de crear) */
  onAccount: (account: StoredAccount) => void
  /** Entrar sin cuenta: después puede crearla sin perder lo que juntó */
  onGuest: () => void
}

/** Entrada: Discord (la sesión de Gaming Zone), una cuenta del juego o un perfil de Gaming Zone con su contraseña, o invitado. */
export default function LoginScreen({ members, error, onToken, onAccount, onGuest }: Props) {
  const [registering, setRegistering] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [canRecover, setCanRecover] = useState(false)
  useEffect(() => void accountOptions().then((r) => r.ok && setCanRecover(r.value.recover)), [])
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // Cuenta bloqueada: puede escribirle a soporte sin entrar
  const [banned, setBanned] = useState(false)
  const [supportOpen, setSupportOpen] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const match = findAvatar(name, members)
  const hints = match ? [] : suggest(name, members)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validName(name) || !pw || busy) return
    setBusy(true)
    setProblem(null)
    // Primero, una cuenta del juego con ese nombre; si no hay, un perfil de Gaming Zone
    const own = await loginAccount(name.trim(), pw)
    if (own.ok) {
      setBusy(false)
      return onAccount({ token: own.value.token, id: own.value.account.id, name: own.value.account.name })
    }
    if (own.error !== 'no-account') {
      setBusy(false)
      setBanned(own.error === 'banned')
      return setProblem(ACCOUNT_ERRORS[own.error])
    }
    const r = await pwLogin(name.trim(), pw)
    setBusy(false)
    if (r.ok) return onToken(r.token)
    setProblem(
      r.why === 'locked' ? 'Demasiados intentos. Probá de nuevo en 15 minutos.'
        : r.why === 'wrong' ? `Perfil o contraseña incorrectos${r.left !== undefined ? ` (${r.left} intento${r.left === 1 ? '' : 's'} más)` : ''}.`
        : 'No se pudo comprobar ahora. Probá de nuevo en un rato.',
    )
  }

  const brand = (
    <div className="brandline">
      <div className="brand-top">Gaming Zone</div>
      <h1>Darkness Survivors</h1>
    </div>
  )
  if (recovering) {
    return (
      <main className="stage login-stage">
        {brand}
        <div className="card">
          <h2>Recuperar la cuenta</h2>
          <RecoverForm initial={name.trim()} onDone={onAccount} onCancel={() => setRecovering(false)} />
        </div>
      </main>
    )
  }
  if (registering) {
    return (
      <main className="stage login-stage">
        {brand}
        <div className="card">
          <h2>Crear cuenta</h2>
          <RegisterForm onDone={onAccount} onCancel={() => setRegistering(false)} />
        </div>
      </main>
    )
  }

  return (
    <main className="stage login-stage">
      {brand}
      <form className="card login-card" onSubmit={submit}>
        <h2>Cruzá el umbral</h2>
        <a className="btn primary" href={loginUrl()}>Iniciar sesión con Discord</a>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="or"><span>o con tu cuenta</span></div>
        <p className="muted">Tu cuenta del juego o tu perfil de Gaming Zone, con su contraseña.</p>
        <div className="name-row">
          <Avatar name={name || '?'} src={match?.avatar} size={48} />
          <input
            className="input"
            maxLength={NAME_MAX}
            placeholder="Nombre"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setProblem(null)
            }}
            aria-label="Nombre"
          />
        </div>
        {hints.length > 0 && (
          <ul className="suggest">
            {hints.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setName(m.name)}>
                  <Avatar name={m.name} src={m.avatar} size={26} />
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          className="input"
          type={showPw ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder="Contraseña"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value)
            setProblem(null)
          }}
          aria-label="Contraseña"
        />
        <label className="show-password"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Mostrar contraseña</label>
        {problem && <p className="err" role="alert">{problem}</p>}
        {problem && banned && (
          <button className="btn" type="button" onClick={() => setSupportOpen(true)}>Soporte</button>
        )}
        <div className="login-buttons">
        <button className="btn" type="submit" disabled={busy || !validName(name) || !pw}>
          {busy ? 'Comprobando…' : 'Entrar'}
        </button>
        <button className="btn" type="button" onClick={() => setRegistering(true)}>Crear cuenta</button>
        </div>
        {canRecover && <button className="link" type="button" onClick={() => setRecovering(true)}>Olvidé mi contraseña</button>}
        <div className="or"><span>o sin cuenta</span></div>
        <button className="btn" type="button" onClick={onGuest}>Entrar como invitado</button>
        <p className="muted login-guest-hint">Después podés crear tu cuenta sin perder lo que jugaste.</p>
        {canDownload && <button className="link" type="button" onClick={() => setDownloading(true)}>Descargar para Windows</button>}
      </form>
      {downloading && <DownloadModal onClose={() => setDownloading(false)} />}
      {supportOpen && <SupportModal token={null} name={name.trim()} onClose={() => setSupportOpen(false)} />}
    </main>
  )
}
