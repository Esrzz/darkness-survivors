import { useEffect, useState } from 'react'
import Avatar from './Avatar'
import { onProgress, readProgress } from '../lib/progress'

interface Props {
  accountId: string
  name: string
  avatar: string | null
  onLogout: () => void
  onSettings: () => void
  /** Solo el desarrollador: abre Dar o quitar oro */
  onGold?: () => void
}

/** Tuerca de Configuración (contorno, hereda el color del texto). */
const Gear = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
)

export default function Header({ accountId, name, avatar, onLogout, onSettings, onGold }: Props) {
  const [coins, setCoins] = useState(() => readProgress(accountId).coins)
  useEffect(() => {
    setCoins(readProgress(accountId).coins)
    return onProgress(() => setCoins(readProgress(accountId).coins))
  }, [accountId])
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="brand-top">Gaming Zone</span>
        <span className="brand-name">Darkness Survivors</span>
      </div>
      <div className="topbar-user">
        {/* Monedas de la cuenta; el + (comprar monedas) todavía no funciona, salvo para el desarrollador: da y quita oro */}
        <div className="topbar-coins" title="Monedas">
          <img src="/game/icons/moneda.png" alt="" draggable={false} />
          <span>{coins.toLocaleString('es-AR')}</span>
          {onGold ? (
            <button type="button" className="topbar-coins-add" aria-label="Dar o quitar oro" title="Dar o quitar oro" onClick={onGold}>+</button>
          ) : (
            <button type="button" className="topbar-coins-add" aria-label="Comprar monedas" title="Comprar monedas: muy pronto">+</button>
          )}
        </div>
        <Avatar name={name} src={avatar} size={34} />
        <span className="user-name">{name}</span>
        <button type="button" className="link with-icon" onClick={onSettings}>
          <Gear />
          Configuración
        </button>
        <button type="button" className="link" onClick={onLogout}>Cerrar sesión</button>
      </div>
    </header>
  )
}
