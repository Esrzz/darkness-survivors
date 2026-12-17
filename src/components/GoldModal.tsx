import { useEffect, useMemo, useState } from 'react'
import { GOLD_MAX } from '../../shared/gold'
import { giveGold, useGold } from '../lib/gold'
import { normalizeName, type DiscordAvatar } from '../lib/profile'
import Avatar from './Avatar'

interface Props {
  members: DiscordAvatar[]
  onClose: () => void
}

const number = (n: number) => n.toLocaleString('es-AR')

/** Solo para el desarrollador: da o quita oro a cualquier usuario. Si está jugando, le cambia en el momento. */
export default function GoldModal({ members, onClose }: Props) {
  const { connected, users } = useGold()
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const [amountText, setAmountText] = useState('100')
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Los del Discord más los que alguna vez entraron y los invitados conectados; primero los que están ahora
  const list = useMemo(() => {
    const rows = new Map(members.map((m) => [m.id, { id: m.id, name: m.name, avatar: m.avatar, coins: null as number | null, online: false, pending: 0 }]))
    for (const u of users) {
      const member = rows.get(u.id)
      rows.set(u.id, { ...u, name: member?.name ?? (u.name || u.id), avatar: member?.avatar ?? null })
    }
    return [...rows.values()].sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'es'))
  }, [members, users])
  const wanted = normalizeName(search)
  const shown = wanted ? list.filter((u) => normalizeName(u.name).includes(wanted)) : list
  const user = list.find((u) => u.id === chosen)
  const amount = Number(amountText)
  const valid = Number.isInteger(amount) && amount > 0 && amount <= GOLD_MAX

  const give = (sign: 1 | -1) => {
    if (!user || !valid) return
    if (!giveGold(user.id, sign * amount)) {
      setNote('Sin conexión. Probá de nuevo en un momento.')
      return
    }
    setNote(`${sign > 0 ? 'Le diste' : 'Le quitaste'} ${number(amount)} a ${user.name}.${user.online ? '' : ' Lo va a ver cuando entre.'}`)
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal gold-modal" role="dialog" aria-modal="true" aria-labelledby="gold-title">
        <div className="st-header">
          <h2 id="gold-title">Dar o quitar oro</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>×</button>
        </div>
        <input className="input" type="search" placeholder="Buscar usuario" aria-label="Buscar usuario" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="gold-list" role="radiogroup" aria-label="Usuario">
          {shown.map((u) => (
            <button
              key={u.id}
              type="button"
              role="radio"
              aria-checked={u.id === chosen}
              className={`st-choice gold-user${u.id === chosen ? ' on' : ''}`}
              onClick={() => {
                setChosen(u.id)
                setNote(null)
              }}
            >
              <Avatar name={u.name} src={u.avatar} size={30} />
              <span className="gold-name">
                {u.name}
                {u.online && <small>Conectado</small>}
              </span>
              {u.pending !== 0 && (
                <small className="gold-pending">
                  Pendiente {u.pending > 0 ? '+' : '−'}
                  {number(Math.abs(u.pending))}
                </small>
              )}
              <span className="shop-price">
                <img src="/game/icons/moneda.png" alt="" draggable={false} />
                {u.coins === null ? '—' : number(u.coins)}
              </span>
            </button>
          ))}
          {!shown.length && <p className="st-hint">Nadie con ese nombre.</p>}
        </div>
        <div className="gold-give">
          <input className="input" type="number" min={1} max={GOLD_MAX} step={1} aria-label="Cantidad de oro" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          <button type="button" className="btn" disabled={!connected || !user || !valid} onClick={() => give(1)}>Dar</button>
          <button type="button" className="btn ghost" disabled={!connected || !user || !valid} onClick={() => give(-1)}>Quitar</button>
        </div>
        <p className="st-hint gold-note" role="status">{!connected ? 'Conectando…' : (note ?? (user ? '' : 'Elegí un usuario.'))}</p>
      </section>
    </div>
  )
}
