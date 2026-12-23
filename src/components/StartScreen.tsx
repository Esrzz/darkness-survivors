import { useEffect, useState, useRef } from 'react'
import type { CollectionTab } from './CollectionModal'
import { Portrait } from './CharacterSelectModal'
import { useLook } from './LookEditor'
import { dailyTrial } from './DailyModal'
import { bossRecord, MAP_BOSS } from './MapParts'
import { CHARACTERS } from '../game/sprite'
import type { MapId } from '../game/maps'
import { MAP_LOCKS, ROOM_MAPS } from '../../shared/room'
import type { Daily } from '../../shared/daily'
import { sceneOf } from '../game/maps'
import { statsOf } from '../game/characters'
import { masteryTotal, WEAPONS } from '../game/upgrades'
import { askInstall, useInstall } from '../lib/install'
import Missions from './Missions'
import InstallModal from './InstallModal'
import DownloadModal from './DownloadModal'
import { achievementIcon, isTimeMetric, metricValue, nearest, rewardSum, unclaimed } from '../lib/achievements'
import { onProgress, openMaps, readProgress, shopNews } from '../lib/progress'
import { formatTime, readBest } from '../lib/ranking'
import { useOnline } from '../lib/offline'
import type { LiveRun } from '../lib/runLive'
import { clearNotices, onNotices, readNotices } from '../lib/notices'

interface Props {
  /** Sala en la que estaba cuando se le cerró la pestaña */
  lastRoom: { code: string; playing: boolean } | null
  onRejoin: () => void
  onForgetRoom: () => void
  /** Partida cortada que puede seguir: seguirla, o darla por terminada y cobrarla */
  live: LiveRun | null
  onResume: () => void
  onSettle: () => void
  /** Partidas que se habían cortado al cerrar la pestaña y se acaban de sumar a la cuenta */
  recovered: { runs: number; coins: number } | null
  onRecovered: () => void
  accountId: string
  /** Personaje y mapa de la última vez que jugó solo */
  character: string
  map: MapId
  /** Empezar de una con esos dos; si no se pasa, no aparece */
  onRepeat?: () => void
  /** Está en la demo: abre la ventana de la versión completa */
  onFull?: () => void
  /** Logros ganados que todavía no se vieron en Colección */
  news: number
  onPlay: () => void
  onCollection: (tab: CollectionTab) => void
  onInvite: () => void
  /** Solo el Owner: crear y cambiar las misiones */
  onMissions?: () => void
  daily: Daily
  onDaily: () => void
  onFriends: () => void
  /** Amigos conectados y solicitudes sin contestar */
  friendsOnline: number
  friendsAsking: number
  onRanking: () => void
  onShop: () => void
  onPatchNotes: () => void
  /** Hay una versión cuyas notas no vio */
  newPatch: boolean
  onSupport: () => void
  /** Respuestas de soporte sin leer */
  replies: number
  /** Solo los desarrolladores: los tickets de soporte */
  onTickets?: () => void
  /** Solo desarrolladores: tiempos del ranking para revisar */
  onReviews?: () => void
  openReviews?: number
  /** Tickets sin resolver (el número al lado de Tickets) */
  openTickets?: number
  /** Solo los desarrolladores: el panel de usuarios */
  onDevMenu?: () => void
}

/** Primera pantalla después del login: Jugar y Multijugador (la sala para jugar en red) bien a la vista; después Colección (bestiario, logros, desbloqueados y personalizar), Tienda y Ranking; abajo, las notas del parche, Soporte y, para los desarrolladores, los tickets. */
export default function StartScreen({ onReviews, openReviews = 0, lastRoom, onRejoin, onForgetRoom, live, onResume, onSettle, recovered, onRecovered, accountId, character, map, onRepeat, onFull, news, onPlay, onCollection, onInvite, daily, onDaily, onMissions, onFriends, friendsOnline, friendsAsking, onRanking, onShop, onPatchNotes, newPatch, onSupport, replies, onTickets, openTickets = 0, onDevMenu }: Props) {
  const [progress, setProgress] = useState(() => readProgress(accountId))
  useEffect(() => {
    setProgress(readProgress(accountId))
    return onProgress(() => setProgress(readProgress(accountId)))
  }, [accountId])
  const [notices, setNotices] = useState(() => readNotices(accountId))
  useEffect(() => {
    setNotices(readNotices(accountId))
    return onNotices(() => setNotices(readNotices(accountId)))
  }, [accountId])
  // «Jugar» queda elegido, sin que la página se corra hasta él (en el celular tapaba el encabezado)
  const playRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    playRef.current?.focus({ preventScroll: true })
  }, [])
  const best = readBest(accountId, map, 'solo')
  const look = useLook(accountId, character)
  const dailyLook = useLook(accountId, daily.character)
  const affordable = shopNews(accountId, progress).length > 0
  const goal = nearest(progress, !!onFull)[0]
  const prizes = unclaimed(progress)
  const toClaim = prizes.length
  const install = useInstall()
  const trial = !onFull || daily.free ? dailyTrial(accountId, daily) : null
  // Lo próximo: el primer mapa sin abrir o, si están todos, el primer jefe sin vencer
  const opened = openMaps(accountId)
  const closed = ROOM_MAPS.find((m) => !opened.includes(m.id))
  const next = closed ?? ROOM_MAPS.find((m) => !bossRecord(progress, m.id).beaten)
  const hero = CHARACTERS.find((c) => c.id === character)
  const weapon = statsOf(character).weapon
  const own = progress.characterStats[character]
  const longest = progress.stats.timeByCharacter[character] ?? 0
  const online = useOnline()
  const [installing, setInstalling] = useState(false)
  const dailyBest = readBest(accountId, daily.board, 'solo')
  const badge = Math.max(news, toClaim)
  // Repetir: recién cuando ya jugó alguna vez
  const played = Object.values(progress.characterStats).some((s) => s.time > 0)
  const value = goal ? Math.floor(metricValue(progress.stats, goal)) : 0
  const show = (v: number) => (goal && isTimeMetric(goal) ? formatTime(v) : v.toLocaleString('es-AR'))
  return (
    <main className="stage mode-select">
      {lastRoom && (
        <p className="start-recovered" role="status">
          {lastRoom.playing ? 'Tu partida en red sigue sin vos' : 'Tu sala sigue abierta'} (<b>{lastRoom.code}</b>).
          <button type="button" className="btn small" onClick={onRejoin}>{lastRoom.playing ? 'Volver a la partida' : 'Volver a la sala'}</button>
          <button type="button" className="link" onClick={onForgetRoom}>Cerrar</button>
        </p>
      )}
      {!online && <p className="start-recovered" role="status">Sin conexión: podés jugar solo.</p>}
      {live && (
        <p className="start-recovered start-live" role="status">
          <span>Partida sin terminar: <b>{CHARACTERS.find((c) => c.id === live.character)?.name} · {live.day ? 'Desafío del día' : ROOM_MAPS.find((m) => m.id === live.map)?.name} · nivel {live.level} · {formatTime(live.clock)}</b></span>
          <button type="button" className="btn small primary" onClick={onResume}>Seguir la partida</button>
          <button type="button" className="link" onClick={onSettle}>Terminarla</button>
        </p>
      )}
      {recovered && (
        <p className="start-recovered" role="status">
          Se había cortado tu partida: guardamos lo que ganaste{recovered.coins > 0 && <> (<b>+{recovered.coins.toLocaleString('es-AR')} monedas</b>)</>}.
          <button type="button" className="link" onClick={onRecovered}>Cerrar</button>
        </p>
      )}
      {notices.length > 0 && (
        <div className="start-recovered" role="status">
          {notices.map((n) => (
            <p key={n.id}>
              {n.amount > 0 ? 'Te dieron' : 'Te quitaron'} <b>{Math.abs(n.amount).toLocaleString('es-AR')} monedas</b>: {n.note}
            </p>
          ))}
          <button type="button" className="link" onClick={() => clearNotices(accountId)}>Cerrar</button>
        </div>
      )}
      {/* En la computadora son tres columnas: tu personaje y lo próximo, los botones, y las misiones */}
      <div className="mode-board">
      <div className="mode-cards">
        <button type="button" className="mode-card survivors" onClick={onPlay} ref={playRef}>
          {/* Antorchas que titilan a los costados y tu personaje caminando */}
          <i className="mode-torch left" aria-hidden="true" />
          <i className="mode-torch right" aria-hidden="true" />
          <span className="mode-hero" aria-hidden="true"><Portrait character={character} color={look} size="card" walking /></span>
          <strong>Jugar</strong>
        </button>
        {onRepeat && played && (
          <button type="button" className="btn framed mode-repeat" onClick={onRepeat}>
            Repetir
            <small>{CHARACTERS.find((c) => c.id === character)?.name} · {ROOM_MAPS.find((m) => m.id === map)?.name}{best !== null && <> · Mejor tiempo {formatTime(best)}</>}</small>
          </button>
        )}
        <button type="button" className="mode-daily" onClick={onDaily} style={{ backgroundImage: `linear-gradient(90deg, rgba(12,9,10,0.35), rgba(12,9,10,0.9) 60%), url('${sceneOf(daily.map)}')` }}>
          <Portrait character={daily.character} color={dailyLook} size="mini" />
          <span>
            <b>Desafío del día</b>
            <small>{CHARACTERS.find((c) => c.id === daily.character)?.name} · {ROOM_MAPS.find((m) => m.id === daily.map)?.name}{dailyBest !== null && <> · Mejor tiempo {formatTime(dailyBest)}</>}</small>
          </span>
          {onFull && !daily.free && <small className="full-tag">Versión completa</small>}
          {trial && <small className="full-tag">Hoy lo probás gratis</small>}
        </button>
        <div className="mode-extras">
          <button type="button" className="btn big framed primary mode-wide" onClick={onInvite}>
            Multijugador
            {onFull && <small className="full-tag">Versión completa</small>}
          </button>
          <button type="button" className="btn framed mode-friends" onClick={onFriends} aria-label={friendsAsking ? `Amigos: ${friendsAsking === 1 ? '1 solicitud' : `${friendsAsking} solicitudes`}` : `Amigos: ${friendsOnline} conectados`}>
            Amigos
            {friendsAsking > 0 ? <span className="ticket-count">{friendsAsking}</span> : friendsOnline > 0 && <small className="friends-on"><i className="friend-dot" />{friendsOnline}</small>}
          </button>
          <button type="button" className="btn framed" onClick={() => onCollection(badge ? 'logros' : 'bestiario')} aria-label={badge ? `Colección: ${badge} logros para mirar o cobrar` : 'Colección'}>
            Colección
            {badge > 0 && <span className="ticket-count">{badge}</span>}
          </button>
          <button type="button" className="btn framed" onClick={onShop} aria-label={affordable ? 'Tienda: te alcanza para una pasiva' : 'Tienda'}>
            Tienda
            {affordable && <span className="new-dot" />}
          </button>
          <button type="button" className="btn framed" onClick={onRanking}>Ranking</button>
        </div>
        </div>
        <div className="mode-side">
        <button type="button" className="mode-you" onClick={() => onCollection('personalizar')}>
          <Portrait character={character} color={look} size="card" walking />
          <span>
            <small>Tu personaje</small>
            <b>{hero?.name}</b>
            {weapon && <em><img src={WEAPONS[weapon].icon} alt="" draggable={false} />{WEAPONS[weapon].name}</em>}
            <em>Mejor tiempo: <i>{longest ? formatTime(longest) : '—'}</i></em>
            <em>Enemigos: <i>{Math.floor(own?.kills ?? 0).toLocaleString('es-AR')}</i></em>
            <em>Maestría: <i>+{masteryTotal(progress.mastery[character])}</i></em>
          </span>
        </button>
        <div className="mode-next">
        {next && (
          <button type="button" className={`mode-map${closed ? ' locked' : ''}`} onClick={onPlay} style={{ backgroundImage: `linear-gradient(90deg, rgba(12,9,10,0.88) 45%, rgba(12,9,10,0.25)), url('${sceneOf(next.id)}')` }}>
            <small>{closed ? 'Próximo mapa' : 'Próximo jefe'}</small>
            <b>{closed ? next.name : MAP_BOSS[next.id].name}</b>
            <em>{closed ? MAP_LOCKS[next.id]?.how : next.name}</em>
          </button>
        )}
        {(toClaim > 0 || goal) && (
          <button type="button" className="mode-goal" onClick={() => onCollection('logros')}>
            {toClaim > 0 ? (
              <>
                <img src="/game/icons/moneda.png" alt="" draggable={false} />
                <span><small>Premios sin cobrar</small><b>{toClaim === 1 ? '1 logro' : `${toClaim} logros`}: +{rewardSum(prizes).toLocaleString('es-AR')} monedas</b></span>
              </>
            ) : goal && (
              <>
                <img src={achievementIcon(goal)} alt="" draggable={false} />
                <span>
                  <small>Próximo objetivo</small>
                  <b>{goal.name}</b>
                  <em>{goal.description}</em>
                  <span className="achievement-progress"><i style={{ width: `${Math.min(100, (value / goal.goal) * 100)}%` }} /><em>{show(value)} / {show(goal.goal)}</em></span>
                </span>
              </>
            )}
          </button>
        )}
        </div>
        <div className="mode-missions"><Missions progress={progress} demo={!!onFull} onEdit={onMissions} /></div>
        </div>
      </div>
      <footer className="start-footer">
        {onFull && <button type="button" className="link start-full" onClick={onFull}>Demo · Ver la versión completa</button>}
        <button type="button" className="link start-patch" onClick={onPatchNotes}>
          Notas del parche
          {newPatch && <span className="new-tag">Nuevo</span>}
        </button>
        <button type="button" className="link" onClick={onSupport} aria-label={replies ? `Soporte: ${replies === 1 ? '1 respuesta nueva' : `${replies} respuestas nuevas`}` : 'Soporte'}>
          Soporte
          {replies > 0 && <span className="ticket-count">{replies}</span>}
        </button>
        {onTickets && (
          <button type="button" className="link start-tickets" onClick={onTickets} aria-label={openTickets ? `Tickets: ${openTickets} sin resolver` : 'Tickets'}>
            Tickets
            {openTickets > 0 && <span className="ticket-count">{openTickets > 99 ? '99+' : openTickets}</span>}
          </button>
        )}
        {onReviews && (
          <button type="button" className="link start-tickets" onClick={onReviews} aria-label={openReviews ? `Tiempos: ${openReviews} para revisar` : 'Tiempos'}>
            Tiempos
            {openReviews > 0 && <span className="ticket-count">{openReviews > 99 ? '99+' : openReviews}</span>}
          </button>
        )}
        {install && <button type="button" className="link" onClick={() => (install === 'prompt' ? askInstall() : setInstalling(true))}>{install === 'windows' ? 'Descargar para Windows' : 'Instalar el juego'}</button>}
        {onDevMenu && <button type="button" className="link" onClick={onDevMenu}>Menú dev</button>}
      </footer>
      {installing && (install === 'windows' ? <DownloadModal onClose={() => setInstalling(false)} /> : <InstallModal onClose={() => setInstalling(false)} />)}
    </main>
  )
}
