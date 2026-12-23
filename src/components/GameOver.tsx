import { useState } from 'react'
import { ENEMY_INFO, type EnemyKind } from '../game/engine'
import type { PassiveId } from '../game/upgrades'
import { describeUpgrade, MASTERY_IDS, masteryTotal, PASSIVES, WEAPONS, type Mastery } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { clothOf, COLORS } from '../lib/color'
import { formatTime } from '../lib/ranking'
import { Portrait } from './CharacterSelectModal'
import { CHARACTERS } from '../game/sprite'
import { DEMO_MAP } from '../../shared/full'
import { mapOpenedBy, ROOM_MAPS } from '../../shared/room'
import { sceneOf, type MapId } from '../game/maps'
import type { MissionDef } from '../../shared/missions'
import { BreakingLock } from './MapParts'
import Missions from './Missions'
import { achievementIcon, claimAchievements, rewardSum, unclaimed, type Achievement } from '../lib/achievements'
import type { RunRecord } from '../../shared/profile'
import { PlayerLink } from './ProfileModal'
import { useDialog } from '../lib/dialog'
import { useSmall } from '../lib/touch'
import { playSound } from '../lib/audio'
import { purchaseFx } from '../lib/fx'
import { readProgress } from '../lib/progress'
import Count from './Count'

/** Cómo le fue a un jugador (se arma al terminar, con lo que llevó el motor) */
export interface PlayerSummary {
  id: string
  name: string
  character: string
  color: string
  level: number
  kills: number
  killsByKind: Partial<Record<EnemyKind, number>>
  damage: number
  weapons: { id: WeaponId; level: number; damage: number }[]
  passives: { id: PassiveId; level: number }[]
  /** Último golpe recibido, si terminó caído */
  killer: { kind: EnemyKind; damage: number } | null
  /** Daño recibido de cada tipo de enemigo */
  taken: Partial<Record<EnemyKind, number>>
  /** Maestría que juntó */
  relics: Mastery
}

/** Récord: el propio y el del mapa, y si el tiempo entró al ranking */
export interface RecordInfo {
  /** dev: teclas de desarrollo; guest: hay invitados; ok: cuenta; offline: no se pudo mandar; none: no aplica (partida cortada); quit: salió antes de que termine */
  /** Quedó esperando a que lo mire un desarrollador */
  review?: boolean
  status: 'dev' | 'guest' | 'ok' | 'offline' | 'none' | 'quit'
  previousBest: number | null
  newBest: boolean
  /** El mismo tiempo que el récord */
  tied?: boolean
  /** Primer puesto del ranking del mapa (con este tiempo incluido) */
  mapBest: { time: number; names: string[] } | null
  /** Duró menos de lo que pide el ranking (`RANKING_MIN_TIME`) */
  short?: boolean
  position: number | null
  loading: boolean
}

interface Props {
  accountId: string
  /** Aviso arriba (alguien se fue de la partida) */
  note: string
  time: number
  mapName: string
  me: PlayerSummary
  /** Todos (en red, más de uno) */
  players: PlayerSummary[]
  /** Daño acumulado de cada jugador, una muestra cada `HISTORY_STEP` segundos */
  history: { times: number[]; series: Record<string, number[]> }
  record: RecordInfo
  /** Logros ganados en esta partida */
  achievements: Achievement[]
  /** Misiones del día que se cumplieron en esta */
  missions: MissionDef[]
  /** Fue el desafío del día */
  daily: boolean
  /** Está en la demo: abre la ventana de la versión completa */
  onFull?: () => void
  /** Monedas que se sumaron a la cuenta (las de todo el grupo) */
  coins: number
  /** Con qué partidas anteriores de este mapa y modo se puede comparar */
  previous: { last: RunRecord; best: RunRecord } | null
  onRanking: () => void
  onExit: () => void
  /** Jugando solo: otra partida con el mismo mapa y personaje */
  onRetry?: () => void
  /** Jugando solo: elegir otro mapa y volver a jugar con el mismo personaje */
  onMap?: () => void
  /** Jugando solo: jugar el mapa que se acaba de abrir */
  onNewMap?: (map: MapId) => void
  /** Muestra la imagen para compartir */
  onShare: () => void
  /** En red: otra partida con los mismos personajes y mapa, y volver a la sala (sin volver a poner el código) */
  /** Solo el anfitrión decide si se repite o se vuelve a la sala */
  net?: { host: boolean; onAgain: () => void; onLobby: () => void; againProblem: string | null; closed: string | null }
}

const KINDS: Exclude<EnemyKind, 'cerco'>[] = ['cuervo', 'zombie', 'ghost', 'esqueleto', 'cazador', 'ahogado', 'sepulturero', 'rey', 'arbol', 'llorona']
const enemyName = (kind: EnemyKind): string => (kind === 'cerco' ? 'El cerco' : ENEMY_INFO[kind].name)
const number = (v: number) => Math.round(v).toLocaleString('es-AR')
const swatchOf = (color: string) => COLORS.find((c) => c.id === clothOf(color))?.swatch ?? '#c9b98f'
/** El negro no se ve sobre el fondo oscuro del gráfico */
const lineColor = (color: string) => (clothOf(color) === 'negro' ? '#8d93a0' : swatchOf(color))

/** Gráfico de líneas: daño acumulado de cada jugador a lo largo de la partida */
function DamageChart({ players, history }: { players: PlayerSummary[]; history: Props['history'] }) {
  const W = 460
  const H = 170
  const PAD = { left: 46, right: 10, top: 10, bottom: 22 }
  const times = history.times
  const end = Math.max(1, times[times.length - 1] ?? 1)
  const top = Math.max(1, ...players.map((p) => Math.max(0, ...(history.series[p.id] ?? [0]))))
  const x = (t: number) => PAD.left + (t / end) * (W - PAD.left - PAD.right)
  const y = (v: number) => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom)
  const ticks = [0, 0.5, 1].map((f) => f * top)
  return (
    <svg className="over-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daño acumulado de cada jugador">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="over-chart-grid" />
          <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" className="over-chart-label">{v >= 1000 ? `${Math.round(v / 1000)}k` : Math.round(v)}</text>
        </g>
      ))}
      <text x={PAD.left} y={H - 4} className="over-chart-label">0:00</text>
      <text x={W - PAD.right} y={H - 4} textAnchor="end" className="over-chart-label">{formatTime(end)}</text>
      {players.map((p) => {
        const values = history.series[p.id] ?? []
        const points = values.map((v, i) => `${x(times[i] ?? 0).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
        return <polyline key={p.id} points={points} fill="none" stroke={lineColor(p.color)} strokeWidth={2.5} strokeLinejoin="round" />
      })}
    </svg>
  )
}

/** Al terminar en la demo: lo que hay en la versión completa, con un personaje y un mapa distintos cada vez */
function FullOffer({ onFull }: { onFull: () => void }) {
  const [pick] = useState(() => {
    const others = CHARACTERS.slice(1)
    const maps = ROOM_MAPS.filter((m) => m.id !== DEMO_MAP)
    return { character: others[Math.floor(Math.random() * others.length)], map: maps[Math.floor(Math.random() * maps.length)] }
  })
  return (
    <div className="over-full" style={{ backgroundImage: `linear-gradient(90deg, rgba(10,7,8,0.25), rgba(10,7,8,0.92) 55%), url('${sceneOf(pick.map.id)}')` }}>
      <Portrait character={pick.character.id} color={pick.character.defaultColor} size="card" walking />
      <div>
        <strong>¿Seguís con {pick.character.name} en {pick.map.name}?</strong>
        <small>La versión completa trae los {ROOM_MAPS.length} mapas, los {CHARACTERS.length} personajes y el juego en red. Lo que ganaste acá sigue con vos.</small>
        <button type="button" className="btn primary" onClick={onFull}>Ver la versión completa</button>
      </div>
    </div>
  )
}

/** Con qué se compara el final: se recuerda la elección */
type Versus = 'last' | 'best'
const VERSUS_KEY = 'ds-comparar'
const readVersus = (): Versus => {
  try {
    return localStorage.getItem(VERSUS_KEY) === 'last' ? 'last' : 'best'
  } catch {
    return 'best'
  }
}

/** Final de partida: tiempo, récord, nivel, enemigos, armas y (en red) cómo le fue a cada uno. */
export default function GameOver({ accountId, note, time, mapName, me, players, history, record, achievements, missions, daily, onFull, coins, previous, onRanking, onExit, onRetry, onMap, onNewMap, onShare, net }: Props) {
  const dialog = useDialog()
  // En el celular va en pestañas; en la computadora entra todo junto
  const small = useSmall()
  const [tab, setTab] = useState<'resumen' | 'armas' | 'misiones'>('resumen')
  const on = (id: typeof tab) => !small || tab === id
  const killsTotal = players.reduce((sum, p) => sum + p.kills, 0)
  const byKind = (kind: EnemyKind) => players.reduce((sum, p) => sum + (p.killsByKind[kind] ?? 0), 0)
  const group = players.length > 1
  const weaponTotal = Math.max(1, me.weapons.reduce((sum, w) => sum + w.damage, 0))
  const weapons = [...me.weapons].sort((a, b) => b.damage - a.damage)
  const taken = (Object.entries(me.taken) as [EnemyKind, number][]).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1])
  const [versus, setVersus] = useState<Versus>(readVersus)
  const compare = (to: Versus) => {
    setVersus(to)
    try {
      localStorage.setItem(VERSUS_KEY, to)
    } catch {
      /* sin almacenamiento: dura hasta cerrar */
    }
  }
  /** Monedas cobradas acá por los logros de esta partida */
  const [claimed, setClaimed] = useState(0)
  const pending = unclaimed(readProgress(accountId)).map((a) => a.id)
  /** Mapas que se abrieron en esta partida (los que ya jugaba de antes no) */
  const newMaps = achievements.map((a) => mapOpenedBy(a.id)).filter((m) => m !== undefined && !readProgress(accountId).maps.includes(m.id)).map((m) => m!)
  const toClaim = achievements.filter((a) => pending.includes(a.id))
  const claim = (button: HTMLElement) => {
    const got = claimAchievements(accountId, toClaim.map((a) => a.id))
    if (!got) return
    playSound('compra')
    purchaseFx(button)
    setClaimed((n) => n + got)
  }
  const teamDamage = Math.max(1, players.reduce((sum, p) => sum + p.damage, 0))

  return (
    <div ref={dialog} className="modal-backdrop game-pause-backdrop over-backdrop" role="presentation">
      <section className="modal over-modal" role="dialog" aria-modal="true" aria-labelledby="over-title">
        <h2 id="over-title">Fin de la partida</h2>
        {note && <p className="room-note">{note}</p>}

        {small && (
          <div className="st-tabs over-tabs" role="tablist">
            {([['resumen', 'Resumen'], ['armas', 'Armas'], ['misiones', 'Misiones']] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={`st-tab${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
                {label}
                {id === 'misiones' && tab !== id && missions.length + toClaim.length > 0 && <span className="ticket-count">{missions.length + toClaim.length}</span>}
              </button>
            ))}
          </div>
        )}

        {on('resumen') && (<>
        <div className="over-hero">
          <div className="over-me">
            <Portrait character={me.character} color={me.color} size="focus" />
            <b>{CHARACTERS.find((c) => c.id === me.character)?.name}</b>
          </div>
          <div className="over-main">
          <span className="over-kicker">{mapName} · tiempo sobrevivido</span>
          <strong className="over-time"><Count to={time} format={formatTime} /></strong>
          <div className="over-record">
            {record.status === 'dev' && <span className="over-badge muted">Partida de prueba: no cuenta para el récord</span>}
            {record.status === 'quit' && <span className="over-badge muted">Saliste antes de terminar: el tiempo no cuenta para el récord</span>}
            {(record.status === 'ok' || record.status === 'guest' || record.status === 'offline') && record.newBest && <span className="over-badge gold stamp">¡Nuevo récord!</span>}
            {record.tied && <span className="over-badge gold">Igualaste tu récord</span>}
            {record.status !== 'dev' && record.status !== 'none' && !record.newBest && !record.tied && record.previousBest !== null && (
              <span>Tu récord: <b>{formatTime(record.previousBest)}</b> <small hidden={record.previousBest <= time}>(te faltaron {formatTime(Math.max(1, Math.ceil(record.previousBest - time)))})</small></span>
            )}
            {record.status === 'guest' && <span className="over-badge muted">Los invitados no entran al ranking</span>}
            {record.status === 'ok' && record.loading && <span className="muted">Mandando el tiempo al ranking…</span>}
            {record.status === 'offline' && <span className="muted">No se pudo mandar el tiempo al ranking.</span>}
            {record.review && <span className="over-badge muted">Tu tiempo quedó en revisión: entra al ranking cuando lo apruebe un desarrollador</span>}
            {record.short && <span className="over-badge muted">Los tiempos de menos de 1 minuto no entran al ranking</span>}
            {record.position !== null && <span className="over-badge">Puesto {record.position} del ranking</span>}
            {record.mapBest && (
              <span>{daily ? 'Mejor de hoy' : 'Récord del mapa'}: <b>{formatTime(record.mapBest.time)}</b> <small>({record.mapBest.names.join(', ')})</small></span>
            )}
          </div>
          </div>
        </div>

        {newMaps.map((m) => (
          <div key={m.id} className="over-map">
            <span className="over-map-scene opening" style={{ backgroundImage: `url('${sceneOf(m.id)}')` }}><BreakingLock /></span>
            <span className="over-map-text"><small>Mapa desbloqueado</small><strong>{m.name}</strong></span>
            {onNewMap && !net && !onFull && <button type="button" className="btn primary" onClick={() => onNewMap(m.id)}>Jugar ese mapa</button>}
          </div>
        ))}

        <div className="over-grid">
          <div className="over-box">
            <h3>Nivel alcanzado</h3>
            <strong className="over-big"><Count to={me.level} format={number} /></strong>
          </div>
          <div className="over-box">
            <h3>Monedas{group ? ' (grupo)' : ''}</h3>
            <strong className="over-big over-coins"><img src="/game/icons/moneda.png" alt="" draggable={false} /><Count to={coins} format={number} /></strong>
          </div>
          <div className="over-box">
            <h3>Maestría</h3>
            <strong className="over-big"><Count to={masteryTotal(me.relics)} format={(v) => `+${number(v)}`} /></strong>
            {masteryTotal(me.relics) > 0 && (
              <ul className="over-relics">
                {MASTERY_IDS.filter((id) => me.relics[id]).map((id) => (
                  <li key={id} title={PASSIVES[id].name}><img src={PASSIVES[id].icon} alt={PASSIVES[id].name} draggable={false} />{me.relics[id]}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="over-box">
            <h3>Enemigos eliminados{group ? ' (grupo)' : ''}</h3>
            <strong className="over-big"><Count to={killsTotal} format={number} /></strong>
            <ul className="over-kinds">
              {KINDS.filter((kind) => byKind(kind) > 0).map((kind) => (
                <li key={kind}><span>{ENEMY_INFO[kind].name}</span><b>{number(byKind(kind))}</b></li>
              ))}
            </ul>
          </div>
        </div>

        {onFull && <FullOffer onFull={onFull} />}
        {(me.killer || taken.length > 0) && (
          <div className="over-taken">
            {me.killer && <span>Te eliminó: <b>{enemyName(me.killer.kind)}</b> <small>(un golpe de {number(Math.max(1, me.killer.damage))})</small></span>}
            {taken.length > 0 && (
              <span>
                Daño recibido: <b>{number(taken.reduce((sum, [, v]) => sum + v, 0))}</b> <small>({taken.map(([kind, v]) => `${enemyName(kind)} ${number(v)}`).join(' · ')})</small>
              </span>
            )}
          </div>
        )}

        </>)}
        {on('armas') && (<>
        <h3 className="over-section">{group ? 'Tus armas' : 'Armas'}</h3>
        <ul className="over-weapons">
          {weapons.map((w) => (
            <li key={w.id}>
              <img src={WEAPONS[w.id].icon} alt="" draggable={false} />
              <span className="over-weapon-name">{WEAPONS[w.id].name} <small>Nv. {w.level}</small></span>
              <span className="over-weapon-bar"><i style={{ width: `${(w.damage / weaponTotal) * 100}%` }} /></span>
              <b>{number(w.damage)} <small>{Math.round((w.damage / weaponTotal) * 100)} %</small></b>
            </li>
          ))}
        </ul>

        {me.passives.length > 0 && (
          <>
            <h3 className="over-section">{group ? 'Tus pasivas' : 'Pasivas'}</h3>
            <ul className="over-passives">
              {me.passives.map((p) => (
                <li key={p.id} title={describeUpgrade(p.id)}>
                  <img src={PASSIVES[p.id].icon} alt="" draggable={false} />
                  <span>{PASSIVES[p.id].name} <small>Nv. {p.level}</small></span>
                </li>
              ))}
            </ul>
          </>
        )}

        </>)}
        {on('resumen') && previous && (
          <div className="over-versus">
            <div className="st-choices over-versus-pick" role="radiogroup" aria-label="Con qué partida comparar">
              {([['last', 'Comparar con última partida'], ['best', 'Comparar con mejor partida']] as const).map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={versus === id} className={`st-choice${versus === id ? ' on' : ''}`} onClick={() => compare(id)}>{label}</button>
              ))}
            </div>
            <ul>
              {([
                ['Tiempo', time, previous[versus].time, formatTime],
                ['Nivel', me.level, previous[versus].level, number],
                ['Enemigos', me.kills, previous[versus].kills, number],
                ['Daño', me.damage, previous[versus].damage, number],
              ] as [string, number, number, (v: number) => string][]).map(([label, now, before, show]) => {
                const diff = Math.floor(now) - Math.floor(before)
                return (
                  <li key={label} className={diff > 0 ? 'up' : diff < 0 ? 'down' : ''}>
                    <span>{label}</span>
                    <b>{show(now)}</b>
                    <em>{diff === 0 ? 'Igual' : `${diff > 0 ? '▲ +' : '▼ −'}${show(Math.abs(diff))}`}</em>
                    <small>antes {show(before)}</small>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {on('misiones') && (<>
        {achievements.length > 0 && (
          <div className="over-achievements">
            <div className="over-achievements-head">
              <h3 className="over-section">Logros ganados</h3>
              {toClaim.length > 0 && (
                <button type="button" className="btn over-claim" onClick={(e) => claim(e.currentTarget)}>
                  Cobrar <img src="/game/icons/moneda.png" alt="" draggable={false} />{rewardSum(toClaim)}
                </button>
              )}
              {claimed > 0 && <span className="over-badge gold">+{claimed} monedas cobradas</span>}
            </div>
            <ul>
              {achievements.map((a) => (
                <li key={a.id}>
                  <img src={achievementIcon(a)} alt="" draggable={false} />
                  <span><b>{a.name}</b> <small>{a.description}{mapOpenedBy(a.id) && <> <b className="opens-map">Abre el mapa {mapOpenedBy(a.id)!.name}.</b></>}</small></span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Missions progress={readProgress(accountId)} just={missions.map((m) => m.id)} demo={!!onFull} />
        </>)}

        {on('armas') && group && (
          <>
            <h3 className="over-section">Daño del grupo</h3>
            <DamageChart players={players} history={history} />
            <ul className="over-team">
              {[...players].sort((a, b) => b.damage - a.damage).map((p) => (
                <li key={p.id} className={p.id === me.id ? 'me' : ''}>
                  <span className="over-team-portrait" style={{ borderColor: swatchOf(p.color) }}>
                    <Portrait character={p.character} color={p.color} size="mini" />
                  </span>
                  <span className="over-team-name"><i style={{ backgroundColor: lineColor(p.color) }} /><PlayerLink target={{ id: p.id, name: p.name }}>{p.name}</PlayerLink></span>
                  <span>Nv. {p.level}</span>
                  <span>{number(p.kills)} enemigos</span>
                  <b>{number(p.damage)} <small>{Math.round((p.damage / teamDamage) * 100)} %</small></b>
                </li>
              ))}
            </ul>
          </>
        )}

        {net && (net.closed ?? net.againProblem) && <p className="room-note over-net-note">{net.closed ?? net.againProblem}</p>}
        {net && !net.host && !net.closed && <p className="muted over-net-note" role="status">Esperando a que el anfitrión elija si repiten o vuelven a la sala…</p>}
        <div className="over-actions">
          <button type="button" className="btn" onClick={onRanking}>Ranking</button>
          <button type="button" className="btn" onClick={onShare}>Compartir</button>
          {onMap && !net && <button type="button" className="btn" onClick={onMap}>Otro mapa</button>}
          {net?.host && (
            <>
              <button type="button" className="btn" disabled={!!net.closed} onClick={net.onLobby}>Volver a sala</button>
              <button type="button" className="btn primary over-again" autoFocus disabled={!!(net.closed ?? net.againProblem)} onClick={net.onAgain}>Volver a intentar</button>
            </>
          )}
          <button type="button" className={`btn over-exit${net || onRetry ? ' danger' : ' primary'}`} autoFocus={!net?.host && !onRetry} onClick={onExit}>Salir</button>
          {onRetry && !net && <button type="button" className="btn primary over-again" autoFocus onClick={onRetry}>Volver a intentar</button>}
        </div>
      </section>
    </div>
  )
}
