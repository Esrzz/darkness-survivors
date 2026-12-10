import { useEffect, useState } from 'react'
import AuroraBackground from './components/AuroraBackground'
import Header from './components/Header'
import LoginScreen from './components/LoginScreen'
import PasswordModal from './components/PasswordModal'
import SettingsModal from './components/SettingsModal'
import StartScreen from './components/StartScreen'
import { checkSession, consumeLoginFragment, LOGIN_ERRORS, readToken, sessionFromToken, storeToken } from './lib/auth'
import { useMembers } from './lib/members'
import { pwHasPassword } from './lib/password'

export default function App() {
  const [token, setToken] = useState<string | null>(() => readToken())
  const [loginError, setLoginError] = useState<string | null>(null)
  const session = sessionFromToken(token)
  const { members } = useMembers()
  const [playing, setPlaying] = useState(false)
  // Contraseña del perfil: se crea tras el primer ingreso con Discord y se puede cambiar desde el encabezado
  const [pwModal, setPwModal] = useState<'create' | 'change' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  // Al volver de Discord
  useEffect(() => {
    const r = consumeLoginFragment()
    if (!r) return
    if (r.token && sessionFromToken(r.token)) {
      storeToken(r.token)
      setToken(r.token)
    } else setLoginError(LOGIN_ERRORS[r.error ?? ''] ?? LOGIN_ERRORS.exchange)
  }, [])

  // Si el Worker de Gaming Zone dice que la sesión ya no vale, se cierra
  useEffect(() => {
    if (!token) return
    let off = false
    checkSession(token).then((ok) => {
      if (!ok && !off) {
        storeToken(null)
        setToken(null)
        setLoginError('Tu sesión venció. Iniciá sesión de nuevo.')
      }
    })
    return () => {
      off = true
    }
  }, [token])

  // Si la cuenta todavía no tiene contraseña, hay que crearla (igual que en Nonogram Zone)
  useEffect(() => {
    if (!token) return
    let off = false
    pwHasPassword(token).then((set) => {
      if (!off && set === false) setPwModal('create')
    })
    return () => {
      off = true
    }
  }, [token])

  const member = members.find((m) => m.id === session?.id)
  const name = member?.name ?? session?.name ?? ''

  const logout = () => {
    storeToken(null)
    setToken(null)
    setPwModal(null)
    setSettingsOpen(false)
    setPlaying(false)
  }

  const takeToken = (t: string) => {
    storeToken(t)
    setToken(t)
    setLoginError(null)
  }

  return (
    <>
      <AuroraBackground />
      {!session ? (
        <LoginScreen members={members} error={loginError} onToken={takeToken} />
      ) : (
        <>
          <Header name={name} avatar={member?.avatar ?? null} onLogout={logout} onSettings={() => setSettingsOpen(true)} />
          {!playing ? (
            <StartScreen onPlay={() => setPlaying(true)} />
          ) : (
            <main className="stage game-placeholder">
              <h2>El juego va acá</h2>
              <p className="muted">Todavía no hay partida: esta pantalla es el lugar donde se va a armar.</p>
              <button type="button" className="btn" onClick={() => setPlaying(false)}>Volver</button>
            </main>
          )}
          {settingsOpen && (
            <SettingsModal
              onClose={() => setSettingsOpen(false)}
              onPassword={() => {
                setSettingsOpen(false)
                setPwModal('change')
              }}
            />
          )}
          {pwModal && token && (
            <PasswordModal
              mode={pwModal}
              token={token}
              onDone={() => setPwModal(null)}
              onCancel={() => (pwModal === 'create' ? logout() : setPwModal(null))}
              onSessionLost={() => {
                logout()
                setLoginError('Tu sesión venció. Iniciá sesión de nuevo.')
              }}
            />
          )}
        </>
      )}
    </>
  )
}
