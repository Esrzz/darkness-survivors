import { useEffect, useState } from 'react'
import { MAP_LOCKS, ROOM_MAPS } from '../../shared/room'
import { difficultyText, MAP_RULES, MAPS, sceneOf, type MapId } from '../game/maps'
import { formatTime, readBest } from '../lib/ranking'
import { openMaps, readProgress } from '../lib/progress'
import { useDialog } from '../lib/dialog'
import { lockedFx } from '../lib/fx'
import { DEMO_MAP } from '../../shared/full'
import { BreakingLock, MapBoss } from './MapParts'
import RankingModal from './RankingModal'

interface Props {
  accountId: string
  current: MapId
  /** Tiene el juego completo; si no, solo se juega el mapa de la demo */
  full: boolean
  onFull?: () => void
  onChoose: (map: MapId) => void
  onCancel: () => void
}

const LAST_MAP_KEY = 'ds-map'

const PLURAL = { cuervo: 'cuervos', zombie: 'zombis', ghost: 'fantasmas', esqueleto: 'esqueletos', cazador: 'cazadores malditos', sepulturero: 'el Sepulturero', rey: 'el Rey esqueleto', arbol: 'el Árbol maldito', ahogado: 'ahogados', llorona: 'La Llorona' }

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

/** Mapas abiertos que ya se mostraron acá: a los nuevos se les rompe el candado la primera vez */
const seenKey = (accountId: string) => `ds-mapas-vistos:${accountId}`
function newMaps(accountId: string, opened: MapId[]): MapId[] {
  try {
    const seen = localStorage.getItem(seenKey(accountId))?.split(',')
    return seen ? opened.filter((id) => !seen.includes(id)) : []
  } catch {
    return []
  }
}

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] ?? '')

/** Jugar solo, primer paso: elegir el mapa (después se elige el personaje). */
export default function MapSelectModal({ accountId, current, full, onFull, onChoose, onCancel }: Props) {
  const dialog = useDialog()
  /** Mapa del que se está mirando el ranking */
  const [ranking, setRanking] = useState<MapId | null>(null)
  const opened = openMaps(accountId)
  const progress = readProgress(accountId)
  const [fresh] = useState(() => newMaps(accountId, opened))
  const known = opened.join(',')
  useEffect(() => {
    try {
      localStorage.setItem(seenKey(accountId), known)
    } catch {
      /* sin almacenamiento: no se recuerda */
    }
  }, [accountId, known])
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
          {ROOM_MAPS.map((m, i) => {
            const solo = readBest(accountId, m.id, 'solo')
            const group = readBest(accountId, m.id, 'grupo')
            const enemies = MAP_RULES[m.id].enemies.map((k) => PLURAL[k])
            const inFull = !full && m.id !== DEMO_MAP
            /** Qué hay que hacer para abrirlo */
            const lock = inFull || opened.includes(m.id) ? undefined : MAP_LOCKS[m.id]
            const next = ROOM_MAPS[i + 1]
            const opening = !lock && !inFull && fresh.includes(m.id)
            return (
              <div key={m.id} className={`map-choice${next ? '' : ' last'}${next && opened.includes(next.id) && full ? ' done' : ''}`}>
              <button
                type="button"
                className={`map-card${m.id === current ? ' selected' : ''}${inFull || lock ? ' locked' : ''}${opening ? ' opening' : ''}`}
                disabled={inFull && !onFull}
                aria-disabled={!!lock || undefined}
                autoFocus={m.id === current}
                style={{ backgroundImage: `linear-gradient(180deg, rgba(10,7,8,0) 95px, #0a0708 160px), url('${sceneOf(m.id)}')` }}
                onClick={(e) => (inFull ? onFull?.() : lock ? lockedFx(e.currentTarget) : onChoose(m.id))}
              >
                {(opening || lock) && <BreakingLock closed={!opening} />}
                {inFull && <small className="full-tag">Versión completa</small>}
                {lock && <small className="map-closed">Bloqueado</small>}
                <em className="map-difficulty">Dificultad: {difficultyText(m.id)}</em>
                <strong>{m.name}</strong>
                <span className="map-enemies">Enemigos: {list(enemies)}</span>
                {lock ? (
                  <small className="map-lock">Para abrirlo: <b>{lock.how}</b></small>
                ) : (
                  <>
                    <small>Tu récord solo: <b>{solo ? formatTime(solo) : '—'}</b></small>
                    <small>En grupo: <b>{group ? formatTime(group) : '—'}</b></small>
                  </>
                )}
                <MapBoss progress={progress} map={m.id} />
              </button>
              <button type="button" className="btn small" aria-label={`Ranking de ${m.name}`} onClick={() => setRanking(m.id)}>Ranking</button>
              </div>
            )
          })}
        </div>
        <div className="character-select-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>
        </div>
      </section>
      {ranking && <RankingModal accountId={accountId} map={ranking} onClose={() => setRanking(null)} />}
    </div>
  )
}
