import { useState } from 'react'
import Avatar from './Avatar'
import { loginUrl } from '../lib/auth'
import { pwLogin } from '../lib/password'
import { findAvatar, NAME_MAX, suggest, validName } from '../lib/profile'
import type { DiscordAvatar } from '../lib/profile'

interface Props {
  members: DiscordAvatar[]
  error: string | null
  /** El Worker devolvió una sesión (nombre + contraseña de perfil) */
  onToken: (token: string) => void
  /** Entrar sin cuenta (para pruebas en varios dispositivos) */
  onGuest: () => void
}

/** Entrada: Discord (la sesión de Gaming Zone) o el nombre de un perfil con su contraseña. */
export default function LoginScreen({ members, error, onToken, onGuest }: Props) {
  const [name, setName] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const match = findAvatar(name, members)
  const hints = match ? [] : suggest(name, members)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validName(name) || !pw || busy) return
    setBusy(true)
    setProblem(null)
    const r = await pwLogin(name.trim(), pw)
    setBusy(false)
    if (r.ok) return onToken(r.token)
    setProblem(
      r.why === 'locked' ? 'Demasiados intentos. Probá de nuevo en 15 minutos.'
        : r.why === 'wrong' ? `Perfil o contraseña incorrectos${r.left !== undefined ? ` (${r.left} intento${r.left === 1 ? '' : 's'} más)` : ''}.`
        : 'No se pudo comprobar ahora. Probá de nuevo en un rato.',
    )
  }

  return (
    <main className="stage">
      <div className="brandline">
        <div className="brand-top">Gaming Zone</div>
        <h1>Darkness Survivors</h1>
      </div>
      <form className="card" onSubmit={submit}>
        <h2>Cruzá el umbral</h2>
        <a className="btn primary" href={loginUrl()}>Iniciar sesión con Discord</a>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="or"><span>o con tu perfil</span></div>
        <p className="muted">Escribí el nombre de tu perfil de Gaming Zone y su contraseña.</p>
        <div className="name-row">
          <Avatar name={name || '?'} src={match?.avatar} size={48} />
          <input
            className="input"
            maxLength={NAME_MAX}
            placeholder="Nombre de perfil"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setProblem(null)
            }}
            aria-label="Nombre de perfil"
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
          type="password"
          autoComplete="current-password"
          placeholder="Contraseña"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value)
            setProblem(null)
          }}
          aria-label="Contraseña"
        />
        {problem && <p className="err" role="alert">{problem}</p>}
        <button className="btn" type="submit" disabled={busy || !validName(name) || !pw}>
          {busy ? 'Comprobando…' : 'Entrar'}
        </button>
        <div className="or"><span>o sin cuenta</span></div>
        <button className="btn" type="button" onClick={onGuest}>Entrar como invitado</button>
      </form>
    </main>
  )
}
