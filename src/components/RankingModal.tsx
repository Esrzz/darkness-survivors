import { useEffect, useState } from 'react'
import { ROOM_MAPS } from '../../shared/room'
import { RANKING_SIZE, type RankingBoard, type RankingMode } from '../../shared/ranking'
import { defaultColorOf } from '../game/sprite'
import { fetchRanking, formatTime } from '../lib/ranking'
import { Portrait } from './CharacterSelectModal'
import { useDialog } from '../lib/dialog'

interface Props {
  /** Mapa y modo con que se abre (desde el final de partida, el de esa partida) */
  map?: string
  mode?: RankingMode
  /** Puesto que se resalta (el que se acaba de sacar) */
  highlight?: number | null
  onClose: () => void
}

const MODES: { id: RankingMode; label: string }[] = [
  { id: 'solo', label: 'Solo' },
  { id: 'grupo', label: 'Grupo' },
]

const date = (at: number) => new Date(at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Los 10 tiempos más largos de cada mapa, jugando solo y en grupo (los guarda el Worker para todos). */
export default function RankingModal({ map: initialMap, mode: initialMode, highlight, onClose }: Props) {
  const dialog = useDialog()
  const [map, setMap] = useState(initialMap ?? ROOM_MAPS[0].id)
  const [mode, setMode] = useState<RankingMode>(initialMode ?? 'solo')
  const [board, setBoard] = useState<RankingBoard | null | undefined>(undefined)
  const showHighlight = highlight && map === initialMap && mode === initialMode

  useEffect(() => {
    let off = false
    setBoard(undefined)
    fetchRanking(map).then((b) => {
      if (!off) setBoard(b)
    })
    return () => {
      off = true
    }
  }, [map])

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

  const rows = board?.[mode] ?? []

  return (
    <div ref={dialog} className="modal-backdrop ranking-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal ranking-modal" role="dialog" aria-modal="true" aria-labelledby="ranking-title">
        <div className="st-header">
          <h2 id="ranking-title">Ranking</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {ROOM_MAPS.length > 1 && (
          <div className="st-choices ranking-maps">
            {ROOM_MAPS.map((m) => (
              <button key={m.id} type="button" className={`st-choice${map === m.id ? ' on' : ''}`} onClick={() => setMap(m.id)}>{m.name}</button>
            ))}
          </div>
        )}
        <p className="ranking-map-name">{ROOM_MAPS.find((m) => m.id === map)?.name}</p>
        <div className="st-tabs" role="tablist">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} className={`st-tab${mode === m.id ? ' on' : ''}`} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        {board === undefined && <p className="st-hint ranking-empty">Cargando…</p>}
        {board === null && <p className="err ranking-empty">No se pudo cargar el ranking. Probá de nuevo en un rato.</p>}
        {board && !rows.length && <p className="st-hint ranking-empty">Todavía no hay tiempos.</p>}
        {board && rows.length > 0 && (
          <ol className="ranking-list">
            {rows.map((entry, i) => (
              <li key={`${entry.at}-${i}`} className={`${i < 3 ? `top${i + 1}` : ''}${showHighlight && highlight === i + 1 ? ' mine' : ''}`}>
                <span className="ranking-pos">{i + 1}</span>
                <span className="ranking-who">
                  {entry.players.map((p, j) => (
                    <span key={j} className="ranking-player">
                      <span className="ranking-portrait">
                        <Portrait character={p.character} color={p.color || defaultColorOf(p.character)} size="mini" />
                      </span>
                      {p.name}
                    </span>
                  ))}
                </span>
                <span className="ranking-date">{date(entry.at)}</span>
                <strong className="ranking-time">{formatTime(entry.time)}</strong>
              </li>
            ))}
          </ol>
        )}
        <p className="st-hint ranking-note">Los {RANKING_SIZE} tiempos más largos. No cuentan las partidas con teclas de desarrollo ni las de invitados.</p>
      </section>
    </div>
  )
}
