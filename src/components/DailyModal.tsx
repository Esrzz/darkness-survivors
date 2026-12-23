import { useEffect, useState } from 'react'
import type { Daily } from '../../shared/daily'
import { ROOM_MAPS } from '../../shared/room'
import type { RankingBoard, RankingStanding } from '../../shared/ranking'
import { sceneOf } from '../game/maps'
import { CHARACTERS } from '../game/sprite'
import { useDialog } from '../lib/dialog'
import { fetchRanking, fetchStanding, formatTime, readBest } from '../lib/ranking'
import { openMaps, ownsCharacter } from '../lib/progress'
import { Portrait } from './CharacterSelectModal'
import { useLook } from './LookEditor'
import { leftText } from './Missions'
import { PlayerLink } from './ProfileModal'

interface Props {
  accountId: string
  daily: Daily
  /** No lo puede jugar porque está en la demo: abre la ventana de la versión completa */
  onFull?: () => void
  onPlay: () => void
  onRanking: () => void
  onClose: () => void
}

/** Qué presta hoy el desafío: lo que la cuenta todavía no tiene (null: lo tiene todo) */
export function dailyTrial(accountId: string, daily: Daily): string | null {
  const map = !openMaps(accountId).includes(daily.map)
  const character = !ownsCharacter(accountId, daily.character)
  return map && character ? 'Todavía no abriste este mapa ni tenés a este personaje.' : map ? 'Todavía no abriste este mapa.' : character ? 'Todavía no tenés a este personaje.' : null
}

/** Desafío del día: qué toca hoy, sus reglas, cómo van los demás y a jugar. */
export default function DailyModal({ accountId, daily, onFull, onPlay, onRanking, onClose }: Props) {
  const dialog = useDialog()
  const look = useLook(accountId, daily.character)
  const [board, setBoard] = useState<RankingBoard | null>(null)
  const [standing, setStanding] = useState<RankingStanding | null>(null)
  useEffect(() => {
    let off = false
    void fetchRanking(daily.board).then((b) => !off && setBoard(b))
    void fetchStanding(daily.board, accountId).then((s) => !off && setStanding(s))
    return () => {
      off = true
    }
  }, [daily.board, accountId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const best = readBest(accountId, daily.board, 'solo')
  const top = board?.solo.slice(0, 3) ?? []
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal daily-modal" role="dialog" aria-modal="true" aria-labelledby="daily-title">
        <div className="character-select-heading">
          <h2 id="daily-title">Desafío del día</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="daily-scene" style={{ backgroundImage: `linear-gradient(180deg, rgba(6,5,7,0.1) 40%, rgba(6,5,7,0.9)), url('${sceneOf(daily.map)}')` }}>
          <Portrait character={daily.character} color={look} size="card" walking />
          <span>
            <strong>{CHARACTERS.find((c) => c.id === daily.character)?.name}</strong>
            <b>{ROOM_MAPS.find((m) => m.id === daily.map)?.name}</b>
            <small>Cambia en {leftText()}</small>
          </span>
        </div>
        {!onFull && dailyTrial(accountId, daily) && <p className="daily-trial"><span className="full-tag">Hoy lo probás gratis</span> {dailyTrial(accountId, daily)}</p>}
        <ul className="daily-rules">
          <li>Hoy todos juegan lo mismo: mapa, personaje y suerte.</li>
          <li>Sin pasivas de la Tienda, nuevos sorteos ni descartes.</li>
          <li>Probá las veces que quieras: cuenta tu mejor tiempo.</li>
        </ul>
        {top.length > 0 && (
          <ol className="daily-top">
            {top.map((entry, i) => (
              <li key={entry.at}><span>{i + 1}</span><PlayerLink target={{ name: entry.players[0].name, ref: entry.players[0].ref }}>{entry.players[0].name}</PlayerLink><b>{formatTime(entry.time)}</b></li>
            ))}
          </ol>
        )}
        <p className="daily-mine">Tu mejor tiempo hoy: <b>{best ? formatTime(best) : '—'}</b>{standing?.solo && <> · Puesto {standing.solo.position}</>}</p>
        {onFull && <p className="st-hint">El desafío es de la versión completa. Los domingos lo puede jugar cualquiera.</p>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onRanking}>Ranking</button>
          {onFull ? <button type="button" className="btn primary" autoFocus onClick={onFull}>Versión completa</button> : <button type="button" className="btn primary" autoFocus onClick={onPlay}>Jugar</button>}
        </div>
      </section>
    </div>
  )
}
