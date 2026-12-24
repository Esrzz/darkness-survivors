import { ROLE_LABEL, type Role } from '../../shared/gold'
import { useEffect, useState } from 'react'
import Avatar from './Avatar'
import { Tween } from './Count'
import { onProgress, readProgress } from '../lib/progress'
import { openProfile } from '../lib/profileView'

interface Props {
  accountId: string
  name: string
  avatar: string | null
  onLogout: () => void
  onSettings: () => void
  /** Solo invitados: crear la cuenta que guarda lo jugado */
  onSave?: () => void
  /** Solo Owner y Developer: abre el panel de usuarios */
  onGold?: () => void
  /** Rango, para la insignia al lado del nombre */
  role?: Role | null
}

/** Lo último que mostró el contador de cada cuenta: al volver de una partida, cuenta desde ahí */
const lastCoins = new Map<string, number>()
const number = (n: number) => n.toLocaleString('es-AR')

/** Tuerca de Configuración (contorno, hereda el color del texto). */
const Gear = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
)

export default function Header({ accountId, name, avatar, onLogout, onSettings, onSave, onGold, role }: Props) {
  const [coins, setCoins] = useState(() => readProgress(accountId).coins)
  useEffect(() => {
    setCoins(readProgress(accountId).coins)
    return onProgress(() => setCoins(readProgress(accountId).coins))
  }, [accountId])
  const [from] = useState(() => lastCoins.get(accountId))
  useEffect(() => void lastCoins.set(accountId, coins), [accountId, coins])
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="brand-top">Gaming Zone</span>
        <span className="brand-name">Darkness Survivors</span>
      </div>
      <div className="topbar-user">
        {/* Monedas de la cuenta; con un + solo para el desarrollador, que abre el control de usuarios */}
        <div className="topbar-coins" title="Monedas">
          <img src="/game/icons/moneda.png" alt="" draggable={false} />
          <span className={coins < 0 ? 'coins-debt' : undefined}><Tween key={accountId} value={coins} from={from} format={number} /></span>
          {onGold && <button type="button" className="topbar-coins-add" aria-label="Usuarios" title="Usuarios" onClick={onGold}>+</button>}
        </div>
        <button type="button" className="player-link topbar-profile" title="Ver tu perfil" onClick={() => openProfile({ id: accountId, name })}>
          <Avatar name={name} src={avatar} size={34} />
          <span className="user-name">{name}</span>
        </button>
        {role && <span className={`role-badge ${role}`}>{ROLE_LABEL[role]}</span>}
        {onSave && <button type="button" className="btn small" title="Como invitado, tu progreso está solo en este navegador" onClick={onSave}>Guardar mi progreso</button>}
        <button type="button" className="link with-icon" onClick={onSettings}>
          <Gear />
          Configuración
        </button>
        <button type="button" className="link" onClick={onLogout}>Cerrar sesión</button>
      </div>
    </header>
  )
}
