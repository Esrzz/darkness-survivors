import { useEffect, useState } from 'react'
import { ROOM_MAPS } from '../../shared/room'
import { dailyBoard, dailyOf } from '../../shared/daily'
import { RANKING_PAGE, RANKING_SIZE, type RankingBoard, type RankingMode, type RankingStanding } from '../../shared/ranking'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { fetchRanking, fetchStanding, formatTime, readBest } from '../lib/ranking'
import { Portrait } from './CharacterSelectModal'
import { PlayerLink } from './ProfileModal'
import { useDialog } from '../lib/dialog'

interface Props {
  accountId: string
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

/** Los tiempos más largos de cada mapa (de a diez, y se pueden ver solo los de un personaje), jugando solo y en grupo (los guarda el Worker para todos). */
export default function RankingModal({ accountId, map: initialMap, mode: initialMode, highlight, onClose }: Props) {
  const dialog = useDialog()
  const [map, setMap] = useState(initialMap ?? ROOM_MAPS[0].id)
  const [mode, setMode] = useState<RankingMode>(initialMode ?? 'solo')
  const [board, setBoard] = useState<RankingBoard | null | undefined>(undefined)
  const [standing, setStanding] = useState<RankingStanding | null>(null)
  /** Cuántos se ven, y solo los de qué personaje («»: todos) */
  const [size, setSize] = useState(RANKING_PAGE)
  const [character, setCharacter] = useState('')
  useEffect(() => setSize(RANKING_PAGE), [map, mode, character])
  /** El desafío que se mira (el de hoy, o el de la partida que acaba de terminar) */
  const challenge = dailyBoard(initialMap) ?? dailyOf()
  const daily = map === challenge.board
  const mine = standing?.[mode] ?? null
  const own = Math.max(mine?.time ?? 0, readBest(accountId, map, mode) ?? 0)
  const showHighlight = highlight && map === initialMap && mode === initialMode

  useEffect(() => {
    let off = false
    setBoard(undefined)
    setStanding(null)
    fetchStanding(map, accountId).then((s) => {
      if (!off) setStanding(s)
    })
    fetchRanking(map).then((b) => {
      if (!off) setBoard(b)
    })
    return () => {
      off = true
    }
  }, [map, accountId])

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

  // Cada uno con su puesto de verdad, también al ver un solo personaje
  const all = (board?.[mode] ?? []).map((entry, i) => ({ entry, position: i + 1 }))
  const played = CHARACTERS.filter((c) => c.id === character || all.some(({ entry }) => entry.players.some((p) => p.character === c.id)))
  const rows = all.filter(({ entry }) => !character || entry.players.some((p) => p.character === character))
  const marked = (showHighlight ? highlight : mine?.position) ?? 0
  const at = rows.findIndex((r) => r.position === marked)
  // El propio se ve siempre, aunque esté más abajo
  const shown = rows.filter((_, i) => i < size || i === at)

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
            <button type="button" className={`st-choice${daily ? ' on' : ''}`} onClick={() => (setMap(challenge.board), setMode('solo'), setCharacter(''))}>Desafío del día</button>
          </div>
        )}
        {daily && <p className="st-hint">{CHARACTERS.find((c) => c.id === challenge.character)?.name} en {ROOM_MAPS.find((m) => m.id === challenge.map)?.name}. Cada uno figura una sola vez, con su mejor tiempo del día.</p>}
        {!daily && <div className="st-tabs" role="tablist">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} className={`st-tab${mode === m.id ? ' on' : ''}`} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>}
        {board === undefined && <p className="st-hint ranking-empty">Cargando…</p>}
        {board === null && <p className="err ranking-empty">No se pudo cargar el ranking. Probá de nuevo en un rato.</p>}
        {board && !daily && all.length > 0 && (
          <label className="ranking-filter">
            <span>Personaje</span>
            <select className="input" value={character} onChange={(e) => setCharacter(e.target.value)}>
              <option value="">Todos</option>
              {played.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {board && !rows.length && <p className="st-hint ranking-empty">{character ? 'Todavía no hay tiempos con este personaje.' : 'Todavía no hay tiempos.'}</p>}
        {board && rows.length > 0 && (
          <ol className="ranking-list">
            {shown.map(({ entry, position }) => (
              <li key={`${entry.at}-${position}`} className={`${position < 4 ? `top${position}` : ''}${marked === position ? ' mine' : ''}`}>
                <span className="ranking-pos">{position}</span>
                <span className="ranking-who">
                  {entry.players.map((p, j) => (
                    <PlayerLink key={j} className="ranking-player" target={{ name: p.name, ref: p.ref }}>
                      <span className="ranking-portrait">
                        <Portrait character={p.character} color={p.color || defaultColorOf(p.character)} size="mini" />
                      </span>
                      {p.name}
                    </PlayerLink>
                  ))}
                </span>
                <span className="ranking-date">{date(entry.at)}</span>
                <strong className="ranking-time">{formatTime(entry.time)}</strong>
              </li>
            ))}
          </ol>
        )}
        {rows.length > size && <button type="button" className="btn ghost ranking-more" onClick={() => setSize((n) => n + RANKING_PAGE * 2)}>Ver más puestos</button>}
        <p className="ranking-own">
          <span>Tu mejor tiempo</span>
          <strong>{own ? formatTime(own) : '—'}</strong>
          <span>{mine ? `Puesto ${mine.position}` : accountId.startsWith('guest-') ? 'Los invitados no entran al ranking' : 'Sin puesto'}</span>
        </p>
        <p className="st-hint ranking-note">Se guardan los {RANKING_SIZE} tiempos más largos. No cuentan las partidas con teclas de desarrollo ni las de invitados.</p>
      </section>
    </div>
  )
}
