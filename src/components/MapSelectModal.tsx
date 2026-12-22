import { useEffect } from 'react'
import { ROOM_MAPS } from '../../shared/room'
import { difficultyText, MAP_RULES, MAPS, type MapId } from '../game/maps'
import { formatTime, readBest } from '../lib/ranking'
import { useDialog } from '../lib/dialog'

interface Props {
  accountId: string
  current: MapId
  onChoose: (map: MapId) => void
  onCancel: () => void
}

const LAST_MAP_KEY = 'ds-map'

const PLURAL = { cuervo: 'cuervos', zombie: 'zombis', ghost: 'fantasmas', esqueleto: 'esqueletos', sepulturero: 'el Sepulturero', rey: 'el Rey esqueleto' }

/** Último mapa elegido para jugar solo (en este navegador) */
export function readLastMap(): MapId {
  try {
    const id = localStorage.getItem(LAST_MAP_KEY)
    return id && id in MAPS ? (id as MapId) : 'pradera'
  } catch {
    return 'pradera'
  }
}

export function storeLastMap(map: MapId) {
  try {
    localStorage.setItem(LAST_MAP_KEY, map)
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] ?? '')

/** Jugar solo, primer paso: elegir el mapa (después se elige el personaje). */
export default function MapSelectModal({ accountId, current, onChoose, onCancel }: Props) {
  const dialog = useDialog()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <section className="modal map-select-modal" role="dialog" aria-modal="true" aria-labelledby="map-select-title">
        <div className="character-select-heading">
          <h2 id="map-select-title">Elegí el mapa</h2>
          <button type="button" className="st-close" aria-label="Volver" onClick={onCancel}>✕</button>
        </div>
        <div className="map-cards">
          {ROOM_MAPS.map((m) => {
            const solo = readBest(accountId, m.id, 'solo')
            const group = readBest(accountId, m.id, 'grupo')
            const enemies = MAP_RULES[m.id].enemies.map((k) => PLURAL[k])
            return (
              <button
                key={m.id}
                type="button"
                className={`map-card${m.id === current ? ' selected' : ''}`}
                autoFocus={m.id === current}
                style={{ backgroundImage: `linear-gradient(180deg, rgba(6,5,7,0.05) 30%, rgba(6,5,7,0.92) 92%), url('${MAPS[m.id].ground}')` }}
                onClick={() => onChoose(m.id)}
              >
                <em className="map-difficulty">Dificultad: {difficultyText(m.id)}</em>
                <strong>{m.name}</strong>
                <span>Enemigos: {list(enemies)}</span>
                <small>Tu récord solo: <b>{solo ? formatTime(solo) : '—'}</b></small>
                <small>En grupo: <b>{group ? formatTime(group) : '—'}</b></small>
              </button>
            )
          })}
        </div>
        <div className="character-select-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>
        </div>
      </section>
    </div>
  )
}
