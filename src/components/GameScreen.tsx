import { useEffect, useRef, useState } from 'react'
import { addMark, addSay, BOSS, SAYINGS, type SayKind, maxHealth, choosing, createGame, eraserWait, GEM_PICKUP, devAdvance, devApply, type DevAction, removePlayer, resizeGame, step, walk, xpForNext, type Game, type PlayerSeed } from '../game/engine'
import { hudOf, keyLabel, setHud, MAP_ZOOMS, mouseCode, QUALITIES, type KeyBinds, type MoveId } from '../lib/settings'
import { getSettings, isCalm, updateSettings, useSettings } from '../lib/settingsStore'
import type { HudLayout, HudLook, HudLooks, HudPart, PhoneView } from '../lib/settings'
import HudEditor from './HudEditor'
import { bigMapToWorld, createSprites, draw, drawBigMap, drawMinimap, minimapToWorld, WALK_FPS } from '../game/render'
import { addCoins, discoverEnemies, discoverWeapons, masteryOf, onProgress, openMaps, readProgress, shopMax, shopPassives, spendBanish, spendReroll } from '../lib/progress'
import { COLORS } from '../lib/color'
import { playMusic, playSound, setMusicMood, preloadSounds, type SoundId } from '../lib/audio'
import { CHARACTERS, FRAME_HEIGHT, FRAME_WIDTH, loadPlayerSheet, PREVIEW_WIDTH, WALK_FRAMES } from '../game/sprite'
import type { WeaponId } from '../game/weapons'
import { MASTERY_IDS, BASE_WEAPONS, MAX_PASSIVES, MAX_WEAPONS, MAXED_LEVEL, applyChoice, banishChoice, canBanish, changesOf, EVOLUTIONS, evolutionStep, evolvesWith, PASSIVES, relatedTo, rerollChoices, WEAPONS, type Choice, type PassiveId } from '../game/upgrades'
import type { SnapshotDone, SnapshotJob } from '../game/snapshotWorker'
import { applySnapshot, decodeSnapshot, encodeRaw, encodeSnapshot, makeSnapshot, Smoother, type GuestMessage, type HostMessage, type Snapshot } from '../game/netsync'
import type { NetSession } from './RoomModal'
import GameSlots, { slotsOf, type Slots } from './GameSlots'
import DevMenu from './DevMenu'
import MerchantModal from './MerchantModal'
import PauseModal from './PauseModal'
import { drain, newDrain } from '../lib/drain'
import AchievementToasts, { type Toast } from './AchievementToasts'
import EvolutionCeremony from './EvolutionCeremony'
import BossBar, { type BossState } from './BossBar'
import type { Daily } from '../../shared/daily'
import { seeded } from '../../shared/daily'
import { buzz } from '../lib/buzz'
import type { MissionDef } from '../../shared/missions'
import { actionLabel, pad, padAim, padInUse, rumble, usePad } from '../lib/gamepad'
import { isSmall, pushStick, releaseStick, stick, touchInUse, usePhoneView, useSmall, useTouch } from '../lib/touch'
import TouchControls from './TouchControls'
import GuideModal from './GuideModal'
import BoardRecipes from './BoardRecipes'
import { buyFromMerchant, canTalk, groupCoins, hasStall, leaveMerchant, openStall, shopperOf, talkMerchant } from '../game/merchant'
import { onRunOp, setRunSource } from '../lib/admin'
import { statsOf } from '../game/characters'
import { playerStats } from '../game/stats'
import PartyFrames, { partyKey, partyOf, type PartyMember } from './PartyFrames'
import MapSelectModal from './MapSelectModal'
import ShareModal from './ShareModal'
import type { ShareData } from '../lib/shareCard'
import GameOver, { type PlayerSummary, type RecordInfo } from './GameOver'
import { ACHIEVEMENTS, checkAchievements, runOf, type Achievement } from '../lib/achievements'
import { clearRoomRuns, clearRun, holdRun, saveRun } from '../lib/runSave'
import { liveMissions } from '../lib/missions'
import { useWake } from '../lib/wake'
import { inApp, showPresence } from '../lib/desktop'
import { clearLive, restoreLive, saveLive, type LiveRun } from '../lib/runLive'
import RankingModal from './RankingModal'
import { fetchRanking, readBest, storeBest, submitRun } from '../lib/ranking'
import type { RunRecord } from '../../shared/profile'
import { mapOpenedBy, ROOM_MAPS, ROOM_MAX_PLAYERS, startProblem, type RoomState } from '../../shared/room'
import { BOSS_ORDER, MAP_RULES, MAPS, WAVE_NAMES, type BossKind, type MapId } from '../game/maps'

/** A cuánto del clic tiene que estar la Criatura para que sea un clic en ella */
const MERCHANT_CLICK = 48

/** Última partida de la que cada invitado recibió fotos, por conexión (ver `run` en `Snapshot`) */
const lastRuns = new WeakMap<object, string>()

const isMapId = (id: string | undefined): id is MapId => !!id && id in MAPS
import { RANKING_MIN_TIME, type RankingMode } from '../../shared/ranking'

import { ENEMY_INFO, isBoss, WAVE_INTERVAL, waveKind, waveSide, type Player } from '../game/engine'

interface Props {
  accountId: string
  name: string
  character: string
  color: string
  /** Partida en red (si no, se juega solo) */
  net?: NetSession
  /** Mapa elegido para jugar solo (en red lo decide la votación) */
  soloMap: MapId
  /** Es el desafío del día: suerte fija, sin nada de la Tienda y con su propio ranking */
  daily?: Daily
  /** Seguir esta partida guardada (jugando solo) en lugar de empezar una */
  resume?: LiveRun
  /** Tiene el juego completo (al elegir otro mapa) */
  full: boolean
  /** Está en la demo: abre la ventana de la versión completa */
  onFull?: () => void
  /** El desarrollador (Misunder): solo él tiene las teclas 0 (menú de desarrollo) y 9 (adelantar un minuto) */
  dev?: boolean
  /** Hay un menú abierto encima (Configuración y lo que se abre desde ahí): solo, la partida espera; en red, según la pausa compartida */
  menuOpen: boolean
  /** Esc: abre Configuración (Esc otra vez la cierra, desde la ventana) */
  onSettings: () => void
  onExit: () => void
  /** Jugando solo: otra partida igual (mismo mapa y personaje) */
  /** Otra partida solo; con `map`, en ese mapa */
  onRetry?: (map?: MapId) => void
  /** En red: la sala mandó otra partida (mismo mapa y personajes) o volver a la sala */
  onNetStart?: (map: string, state: RoomState) => void
  onNetLobby?: (state: RoomState) => void
  /** Move anything abierto: el HUD se puede mover y agrandar (la partida espera, `menuOpen` también es true) */
  editingHud: boolean
  onEditHudDone: () => void
}

/** Las flechas mueven siempre, además de los atajos de Configuración, salvo que una esté asignada a otra dirección. */
const ARROWS: Record<MoveId, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

/** Teclas que mueven hacia cada dirección con los atajos actuales. */
function moveKeys(binds: KeyBinds): Record<MoveId, string[]> {
  const bound = new Set(Object.values(binds))
  const out = {} as Record<MoveId, string[]>
  for (const a of Object.keys(ARROWS) as MoveId[]) {
    out[a] = [binds[a]]
    if (!bound.has(ARROWS[a])) out[a].push(ARROWS[a])
  }
  return out
}
const MAX_DT = 0.05
/**
 * Cuánto mundo ve cada jugador, en píxeles del mapa: lo de una pantalla Full HD. En pantallas más grandes o más chicas la
 * imagen se agranda o se achica (`zoomFor`), así nadie ve más que otro.
 */
const VIEW_AREA = 1920 * 1080
/** Escala de la pantalla al mundo: la misma superficie de mapa para todos, redondeada para no rehacer dibujos por nada */
const zoomFor = (width: number, height: number) => Math.max(isSmall() ? SMALL_ZOOM : 0, Math.round(Math.sqrt(Math.max(1, width * height) / VIEW_AREA) * 100) / 100)
/** En el celular no se achica más que esto: si no, los personajes quedan demasiado chicos (se ve un poco menos de mapa) */
const SMALL_ZOOM = 0.5
/** Números de daño más grandes en el celular */
const SMALL_NUMBERS = 1.35
/** Minimapa en el celular, sobre el de fábrica */
const SMALL_MINIMAP = 0.66
/** Diámetro base del minimapa redondo (la escala de Interfaz → Minimapa lo agranda o achica) */
const MINIMAP_SIZE = 140
/** El minimapa se redibuja cada tantos cuadros: alcanza y ahorra */
const MINIMAP_EVERY = 3
const MINIMAP_KEY = 'ds-minimap'
/** Cuadros de la animación de caminar por cada paso: el ciclo de 10 cuadros tiene 2 pasos */
const STEP_FRAMES = WALK_FRAMES / 2
/** El DPS del tablero es el promedio de los últimos tantos segundos */
const DPS_WINDOW = 10
/** Gráfico de daño del final de partida: una muestra del daño acumulado cada tantos segundos de partida */
const HISTORY_STEP = 5

const summaryOf = (p: Player): PlayerSummary => ({
  id: p.id,
  name: p.name,
  character: p.character,
  color: p.color,
  level: p.level,
  kills: p.kills,
  killsByKind: { ...p.killsByKind },
  damage: p.damageDone,
  weapons: p.weapons.map((w) => ({ id: w.id, level: w.level, damage: p.weaponDamage[w.id] ?? 0 })),
  passives: p.passives.map((x) => ({ id: x.id, level: x.level })),
  killer: p.down || p.health <= 0 ? p.lastHit : null,
  taken: { ...p.takenByKind },
  relics: { ...p.relics },
})

/** Mejoras en dos columnas: con más de cuatro o, en pantallas bajas, con cuatro (en una no entran) */
const twoColumns = (count: number): boolean => count > 4 || (count === 4 && window.innerHeight < 860)

/** Contra qué se compara el final: la última partida de ese mapa y modo, y la mejor (o, si es de antes de que se anotara, la mejor de las últimas) */
function previousRuns(accountId: string, map: string, mode: 'solo' | 'grupo'): { last: RunRecord; best: RunRecord } | null {
  const { bestRuns, history } = readProgress(accountId)
  const played = history.filter((r) => r.map === map && r.mode === mode && !r.quit)
  const best = bestRuns[`${map}:${mode}`] ?? [...played].sort((a, b) => b.time - a.time)[0]
  return best ? { last: played[0] ?? best, best } : null
}

/** Lo que muestra el final de partida */
interface Finish {
  previous: { last: RunRecord; best: RunRecord } | null
  /** Misiones del día que se cumplieron en esta */
  missions: MissionDef[]
  time: number
  me: PlayerSummary
  players: PlayerSummary[]
  history: { times: number[]; series: Record<string, number[]> }
  /** Logros ganados en esta partida */
  achievements: Achievement[]
  /** Monedas que se sumaron a la cuenta */
  coins: number
}
/** En red: el anfitrión manda 45 fotos de la partida por segundo y cada invitado avisa su posición 60 veces por segundo */
const SNAPSHOT_EVERY = 1000 / 45
const INPUT_EVERY = 1000 / 60
/** En red, con la pestaña oculta el navegador casi no dibuja: un reloj aparte sigue moviendo la partida a este ritmo */
const BACKGROUND_EVERY = 1000 / 60
/** Invitado: cada cuánto mide la demora, y las gemas que juntó (cuánto se las recuerda y a qué distancia se las reconoce) */
const PING_EVERY = 1000
const TAKEN_MEMORY = 1500
const TAKEN_RADIUS = 60
/** Las gemas se juntan apenas tocan al jugador, con este margen (en la pantalla del invitado) */
const GEM_SLACK = 4

function readMinimap(): boolean {
  try {
    return localStorage.getItem(MINIMAP_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Al perder: cuánto tarda en salir el resumen (ms) y a qué velocidad se mueve lo que queda en pantalla */
const REVEAL_TIME = 1400
const SLOW_MOTION = 0.2
/** Freno por un golpe fuerte al jefe: qué parte de su vida tiene que sacar de una vez, cuánto dura y cada cuánto puede pasar (ms) */
const HIT_STOP = { share: 0.025, time: 45, every: 1200 }

/**
 * Temblor de la cámara: dura `time` ms y se apaga solo. Con un golpe recibido, según qué parte de la vida se llevó
 * (desde `from`); con un golpe fuerte al jefe, siempre igual. En píxeles del mapa.
 */
const SHAKE = { time: 260, from: 0.07, perLife: 45, max: 10, boss: 4 }
/** Calidad que baja sola: menos de estos cuadros por segundo durante tantas mediciones seguidas (de medio segundo) */
const AUTO_QUALITY = { fps: 45, checks: 12 }

/** Cuántos segundos antes se avisa por dónde viene la oleada */
const WAVE_WARNING = 5

/** Cada cuánto se anota la partida en curso (ms), ver lib/runSave.ts */
const RUN_SAVE_EVERY = 5000

/** Para ver en Mover la interfaz cómo quedan los casilleros llenos: ocho armas, una más del suelo y ocho pasivas */
const FULL_SLOTS: Slots = {
  weapons: BASE_WEAPONS.slice(0, MAX_WEAPONS + 1).map((id) => ({ id, level: 5 })),
  passives: (Object.keys(PASSIVES) as PassiveId[]).slice(0, MAX_PASSIVES).map((id) => ({ id, level: 3 })),
}

const GUIDE_KEY = 'ds-guide'
/** ¿Es la primera partida de la cuenta en la que nunca vio cómo se juega? */
function firstRun(accountId: string): boolean {
  try {
    return !localStorage.getItem(`${GUIDE_KEY}:${accountId}`) && readProgress(accountId).weapons.length === 0
  } catch {
    return false
  }
}

/** Retrato del personaje propio en el tablero: el cuadro quieto de su hoja, con su color */
function BoardPortrait({ character, color }: { character: string; color: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    loadPlayerSheet(character, color)
      .then((sheet) => {
        const ctx = canvas.current?.getContext('2d')
        if (!ctx || cancelled) return
        ctx.clearRect(0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(sheet, 0, 0, FRAME_WIDTH, FRAME_HEIGHT, 0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [character, color])
  return <canvas ref={canvas} className="game-board-portrait" width={PREVIEW_WIDTH} height={FRAME_HEIGHT} aria-hidden="true" />
}

/** Fila del tablero */
interface BoardRow {
  id: string
  name: string
  character: string
  kills: number
  dps: number
  down: boolean
  /** Demora con el anfitrión, en ms (null: el anfitrión, jugando solo o sin medir todavía) */
  ping: number | null
  /** Es el anfitrión (su ping no se mide: es contra él) */
  host: boolean
}

/** Fracción de la vida desde la que se ve el aviso de poca vida */
const LOW_HEALTH = 0.3
/** Cada cuánto late (lo mismo que dura la animación del borde rojo) */
const HEARTBEAT_MS = 1100

/** Variables de CSS con el aspecto elegido en Move anything para una parte del HUD (las usa styles.css) */
function lookVars(look: HudLook | undefined): React.CSSProperties | undefined {
  if (!look) return undefined
  const vars: Record<string, string> = {}
  if (look.bg !== undefined || look.bgAlpha !== undefined) {
    const hex = look.bg ?? '#0c0908'
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    vars['--hud-bg'] = `rgba(${r}, ${g}, ${b}, ${look.bgAlpha ?? 0.8})`
  }
  if (look.border !== undefined || look.borderWidth !== undefined) vars['--hud-border'] = `${look.borderWidth ?? 1}px solid ${look.border ?? '#6b5536'}`
  if (look.radius !== undefined) vars['--hud-radius'] = `${look.radius}px`
  if (look.pad !== undefined) vars['--hud-pad'] = `${look.pad}px`
  if (look.width !== undefined) vars['--bar-width'] = `${look.width * 100}vw`
  if (look.height !== undefined) vars['--bar-height'] = `${look.height}px`
  if (look.alpha !== undefined) vars.opacity = String(look.alpha)
  return vars as React.CSSProperties
}

export default function GameScreen({ accountId, character, color, name: givenName, net, soloMap, daily, resume, full, onFull, dev = false, menuOpen, onSettings, onExit, onRetry, onNetStart, onNetLobby, editingHud, onEditHudDone }: Props) {
  const fieldRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const xpRef = useRef<HTMLDivElement>(null)
  const xpTextRef = useRef<HTMLSpanElement>(null)
  const timerRef = useRef<HTMLDivElement>(null)
  const identityRef = useRef<HTMLDivElement>(null)
  const fpsRef = useRef<HTMLDivElement>(null)
  const levelRef = useRef<HTMLSpanElement>(null)
  const minimapRef = useRef<HTMLCanvasElement>(null)
  const settings = useSettings()
  const { showFps } = settings.video
  // El nombre queda fijo: si cambiara en plena partida (al llegar la lista de miembros), empezaría de nuevo
  const [name] = useState(givenName)
  // Al pasar del teclado al joystick (o al revés) cambian los carteles de las teclas
  usePad()
  const touch = useTouch()
  const small = useSmall()
  /** Celular, en red: el próximo toque en el campo (o el mapa) marca ese lugar */
  const [marking, setMarking] = useState(false)
  /** El dedo que mueve al personaje: dónde se apoyó y dónde está ahora */
  const fingerRef = useRef<{ id: number; x: number; y: number; atX: number; atY: number; stick: boolean; moved: boolean } | null>(null)
  const stickRef = useRef<HTMLDivElement>(null)
  const [minimap, setMinimap] = useState(readMinimap)
  /** Velocidad de la partida (x1, x2 o x3); en red la maneja el anfitrión y los demás la ven */
  const [speed, setSpeed] = useState(1)
  const liftRef = useRef<() => void>(() => undefined)
  const speedRef = useRef<(next: number) => void>(() => undefined)
  const minimapOnRef = useRef(minimap)
  /** Interfaz oculta para sacar capturas (dura esta partida) */
  const [hudOff, setHudOff] = useState(false)
  const hudOffRef = useRef(false)
  // Números de daño y aviso de poca vida (Configuración → Jugabilidad): el bucle los lee en cada cuadro
  const otherRef = useRef(settings.other)
  otherRef.current = settings.other
  const lowRef = useRef<HTMLDivElement>(null)
  /** Jefe a la vista (barra de arriba); su vida se mueve por fuera de React */
  const [boss, setBoss] = useState<BossState | null>(null)
  /** Arma que acaba de evolucionar (presentación) y logros recién ganados */
  const [evo, setEvo] = useState<WeaponId | null>(null)
  const evoRef = useRef<WeaponId | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  /** Los últimos segundos antes de una oleada: por qué borde viene */
  const [warning, setWarning] = useState<number | null>(null)
  /** Al terminar: la pantalla se apaga (dying) y un momento después sale el resumen (reveal) */
  const [dying, setDying] = useState(false)
  const [reveal, setReveal] = useState(false)
  const bossFillRef = useRef<HTMLSpanElement>(null)
  /** Anuncio grande: llegó un jefe u otra oleada */
  const [banner, setBanner] = useState<{ id: number; title: string; kind: 'boss' | 'wave' } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** Aviso fijo arriba en red: pausa compartida, alguien eligiendo mejora */
  const [netNote, setNetNote] = useState<string | null>(null)
  const gameRef = useRef<Game | null>(null)
  /** Escala de la pantalla al mundo, para pasar el puntero a coordenadas del mapa */
  const zoomRef = useRef(1)
  /** Menú de pausa abierto */
  const pausedRef = useRef(false)
  const [paused, setPaused] = useState(false)
  /** Cómo se juega: sola en la primera partida de la cuenta (jugando solo); después, desde la pausa */
  const [guide, setGuide] = useState<'first' | 'again' | null>(() => (!net && firstRun(accountId) ? 'first' : null))
  const guideRef = useRef(guide)
  guideRef.current = guide
  const [over, setOver] = useState<string | false>(false)
  useWake(over === false)
  // Lo que se ve en Discord jugando desde la aplicación de Windows
  useEffect(() => {
    if (!inApp) return
    const since = Date.now()
    const show = () => {
      const game = gameRef.current
      if (!game) return
      const me = game.player
      const place = ROOM_MAPS.find((m) => m.id === mapId)?.name ?? ''
      showPresence({
        details: daily ? `Desafío del día · ${place}` : place,
        state: `${CHARACTERS.find((c) => c.id === me.character)?.name ?? ''} · nivel ${me.level}`,
        since,
        party: net ? { size: game.players.length, max: ROOM_MAX_PLAYERS } : undefined,
      })
    }
    const timer = window.setInterval(show, 4000)
    show()
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /** Salir a mitad de partida: la termina y muestra el resumen (lo arma el bucle) */
  const quitRef = useRef<() => void>(() => undefined)
  const [quit, setQuit] = useState(false)
  // En red, al terminar: si se puede jugar otra (siguen al menos dos) y si la sala se cerró
  const [againProblem, setAgainProblem] = useState<string | null>(null)
  // En red, cortes: el anfitrión ve a quiénes espera (con el código para que vuelvan); el invitado, si perdió al anfitrión
  const [away, setAway] = useState<{ id: string; name: string }[]>([])
  const [lostHost, setLostHost] = useState(false)
  const kickRef = useRef<() => void>(() => undefined)
  const [roomClosed, setRoomClosed] = useState<string | null>(null)
  const netStartRef = useRef(onNetStart)
  netStartRef.current = onNetStart
  const netLobbyRef = useRef(onNetLobby)
  netLobbyRef.current = onNetLobby
  // Final de partida: estadísticas, récord y ranking
  const [finish, setFinish] = useState<Finish | null>(null)
  /** Desde el resumen: elegir otro mapa, o la imagen para compartir */
  const [mapOpen, setMapOpen] = useState(false)
  const [sharing, setSharing] = useState<ShareData | null>(null)
  const [record, setRecord] = useState<RecordInfo>({ status: 'none', previousBest: null, newBest: false, mapBest: null, position: null, loading: false })
  const [rankingOpen, setRankingOpen] = useState(false)
  // Se usaron las teclas de desarrollo: se avisa que la partida no cuenta
  const [devMode, setDevMode] = useState(false)
  /** Menú de desarrollo (tecla 0): ponerse armas y pasivas, cambiar el nivel y el minuto */
  const [devOpen, setDevOpen] = useState(false)
  const devOpenRef = useRef(false)
  devOpenRef.current = devOpen
  /** Aplica un cambio del menú de desarrollo (solo o anfitrión, acá; el invitado se lo pide al anfitrión) */
  const devRef = useRef<(action: DevAction) => void>(() => undefined)
  const mapId: MapId = isMapId(net?.map) ? net.map : soloMap
  const mode: RankingMode = net ? 'grupo' : 'solo'
  /** Ranking y récord en los que se anota */
  const rankKey = daily?.board ?? mapId
  const [choices, setChoices] = useState<Choice[] | null>(null)
  /** Tienda de la Criatura abierta en esta pantalla: cambia con cada compra (null: cerrada) */
  const [merchantKey, setMerchantKey] = useState<string | null>(null)
  const merchantRef = useRef<(k: 'hablar' | 'tienda' | 'comprar' | 'cerrar', id?: PassiveId) => void>(() => undefined)
  /** Se hizo clic en la Criatura: se camina hasta ella y, al llegar, se le habla */
  const talkRef = useRef(false)
  /** Opción marcada al elegir mejora (W/S o flechas la mueven; espacio o Enter la eligen) */
  const [selected, setSelected] = useState(0)
  const selectedRef = useRef(0)
  selectedRef.current = selected
  const choiceListRef = useRef<HTMLDivElement>(null)
  // El foco sigue a la marca (así no quedan dos opciones resaltadas)
  useEffect(() => {
    choiceListRef.current?.querySelectorAll<HTMLButtonElement>('.game-choice')[selected]?.focus({ preventScroll: true })
  }, [selected, choices])
  const [slots, setSlots] = useState<Slots>({ weapons: [], passives: [] })
  // Marcos del grupo (solo en red)
  const [party, setParty] = useState<PartyMember[]>([])
  const menuRef = useRef(menuOpen)
  menuRef.current = menuOpen
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings
  // Tablero (mientras se mantiene Tab): mapa grande, muertes y DPS de cada jugador
  const [board, setBoard] = useState(false)
  const boardRef = useRef(false)
  boardRef.current = board
  // Jugadores (mientras se mantiene Tab): nombre, DPS actual y ping de cada uno
  const [roster, setRoster] = useState(false)
  const rosterRef = useRef(false)
  rosterRef.current = roster
  /** Marcar en el mapa donde está el puntero (lo arma el bucle, que sabe el zoom y quién manda) */
  const markRef = useRef<(clientX: number, clientY: number, field?: boolean) => void>(() => undefined)
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  const [boardRows, setBoardRows] = useState<BoardRow[]>([])
  const [myStats, setMyStats] = useState<[string, string][]>([])
  /** Personaje y color propios (en red pueden no ser los del menú): para su retrato en el tablero */
  const [myLook, setMyLook] = useState<{ character: string; color: string } | null>(null)
  const bigMapRef = useRef<HTMLCanvasElement>(null)
  /** En red, el invitado avisa cuando abre o cierra un menú (para la pausa compartida) */
  const sendMenuRef = useRef<(open: boolean) => void>(() => undefined)
  /** Elegir mejora (lo arma el bucle: solo o anfitrión la aplica; el invitado se la pide al anfitrión) */
  const pickRef = useRef<(index: number) => void>(() => undefined)
  /** Gastar un reroll en las mejoras que se ofrecen ahora */
  const rerollRef = useRef<() => void>(() => undefined)
  /** Descartar la mejora de esa posición: no vuelve a salir en la partida */
  const banishRef = useRef<(index: number) => void>(() => undefined)
  /** Descartes comprados sin usar */
  const [banishes, setBanishes] = useState(() => (daily ? 0 : readProgress(accountId).banishes))
  /** Rerolls comprados sin usar */
  const [rerolls, setRerolls] = useState(() => (daily ? 0 : readProgress(accountId).rerolls))
  /** Armas conocidas (Desbloqueados): las recetas de evolución se muestran solo de las evoluciones ya conocidas */
  const [known, setKnown] = useState<string[]>(() => readProgress(accountId).weapons)
  useEffect(
    () =>
      onProgress(() => {
        const progress = readProgress(accountId)
        if (!daily) {
          setRerolls(progress.rerolls)
          setBanishes(progress.banishes)
        }
        setKnown(progress.weapons)
      }),
    [accountId],
  )

  // Todo el juego vive en este efecto: el bucle corre fuera de React y dibuja directo en el canvas.
  // React solo se entera cuando cambia algo de la interfaz (pausa, fin de la partida).
  useEffect(() => {
    const field = fieldRef.current
    const canvas = canvasRef.current
    const xpFill = xpRef.current
    const xpText = xpTextRef.current
    const identity = identityRef.current
    const timerLabel = timerRef.current?.querySelector<HTMLElement>('.game-timer-time')
    const nextLabel = timerRef.current?.querySelector<HTMLElement>('.game-timer-next')
    const coinLabel = timerRef.current?.querySelector<HTMLElement>('.game-timer-coins b')
    let shownCoins = -1
    if (!field || !canvas || !xpFill || !xpText || !identity || !timerLabel) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    const isHost = !net || net.mesh.isHost
    const isGuest = !isHost
    const sharedPause = net?.state.sharedPause ?? false
    const keys = new Set<string>()
    // Calidad media y baja: se dibuja a un píxel de pantalla por píxel CSS, aunque la pantalla sea de alta densidad
    const screenDpr = () => (getSettings().video.quality === 'alta' ? Math.min(window.devicePixelRatio || 1, isSmall() ? 2 : Infinity) : 1)
    let dpr = screenDpr()
    let dirty = true
    /** Escala de la pantalla al mundo (ver `zoomFor`) */
    let zoom = 1
    let sprites = createSprites(dpr, mapId)
    let disposed = false
    const seeds: PlayerSeed[] = net
      ? net.state.players.map((p) => ({ id: p.id, name: p.name, character: p.character ?? CHARACTERS[0].id, color: p.color, ...(p.id === accountId ? { shop: shopPassives(accountId), mastery: masteryOf(accountId, p.character ?? CHARACTERS[0].id) } : {}) }))
      : [{ id: accountId, name, character, color, shop: daily ? [] : shopPassives(accountId), mastery: daily ? {} : masteryOf(accountId, character) }]
    /** Las monedas de la partida ya se sumaron a la cuenta */
    let coinsSaved = false
    /** Con qué nombre se anota mientras dura (ver lib/runSave.ts) */
    const runKey = resume?.key ?? crypto.randomUUID()
    const freeRun = holdRun(runKey)
    /** Ya corrió algún paso en esta pantalla (si no, al desmontarse no hay nada que cobrar) */
    let started = false
    let nextRumble = 0
    let wasDown = false
    // Volvió a una partida en red que se le había cortado: lo anotado de antes ya viene en las cifras de la partida
    if (net) clearRoomRuns(net.state.code)
    /** Suma a la cuenta las monedas que juntó todo el grupo (sin las de partidas de prueba); devuelve cuántas */
    const saveCoins = (): number => {
      if (coinsSaved || game.dev) return 0
      coinsSaved = true
      const total = groupCoins(game)
      addCoins(accountId, total)
      clearRun(runKey)
      clearLive(runKey)
      return total
    }
    /** Anota la partida por si la pestaña se cierra sin terminarla */
    const keepRun = (closed = false) => {
      if (coinsSaved || game.over || game.dev || game.clock < 1) return
      saveRun(runKey, { account: accountId, closed, coins: groupCoins(game), run: { ...runOf(game.player, game.clock, !!net, mapId, true), daily: !!daily }, room: isGuest ? net!.state.code : undefined })
      if (!net) saveLive({ account: accountId, key: runKey, character, color, map: mapId, ...(luck ? { day: daily!.day, luck: luck.state() } : {}), history, achievements: runAchievements.map((a) => a.id) }, game)
    }
    const runTimer = window.setInterval(() => keepRun(), RUN_SAVE_EVERY)
    const onPageHide = () => keepRun(true)
    // Si el navegador la trae de vuelta tal como estaba, sigue siendo esta partida
    const onPageShow = () => keepRun()
    /** Cerrar o recargar en plena partida: el navegador pregunta antes */
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (game.over || game.clock < 5) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('beforeunload', onBeforeUnload)
    // Hojas de cada personaje con su color (la propia y las de los compañeros)
    for (const seed of seeds) {
      loadPlayerSheet(seed.character, seed.color).then((sheet) => {
        if (disposed) return
        if (seed.id === accountId) sprites.player = sheet
        else sprites.others[seed.id] = sheet
        dirty = true
      })
    }
    let shownXp = ''
    let shownLevel = 0
    let xpLevel = 0
    let shownSlots = ''
    let shownParty = ''
    let shownDev = false
    let shownSeen = 0
    let shownWeaponIds = ''
    let shownMaxed = 0
    let shownNote: string | null = null
    let shownChoices: Choice[] | null = null
    /** Qué se está eligiendo: las opciones y lo que ya tiene el jugador (cambia con cada elección, así dos ofertas iguales seguidas no se confunden) */
    const choiceKey = (p: Player): string | null =>
      p.choices && `${p.choices.map((c) => `${c.id}:${c.level}`).join()}|${p.weapons.map((w) => `${w.id}:${w.level}`).join()}|${p.passives.map((x) => `${x.id}:${x.level}`).join()}`
    let shownKey: string | null = null
    let shownMerchant: string | null = null
    /** Invitado: lo que acaba de elegir. Hasta que el anfitrión lo aplique, las fotos que llegan todavía traen esas opciones y no se vuelven a mostrar */
    let pickedKey: string | null = null
    /** Avisa los colores que se acaban de desbloquear con sus tareas */
    const announceColors = (ids: string[]) => {
      if (!ids.length) return
      const labels = ids.map((id) => COLORS.find((c) => c.id === id)?.label ?? id)
      setNotice(`Nuevo color de ${CHARACTERS.find((c) => c.id === game.player.character)?.name ?? ''}: ${labels.join(', ')}`)
      playSound('logro')
    }
    let lastStep = -1
    preloadSounds()
    playMusic(MAP_RULES[mapId].song)
    let shownSeconds = -1
    let shownX = NaN
    let shownY = NaN

    const rect = field.getBoundingClientRect()
    const startWidth = rect.width || window.innerWidth
    const startHeight = rect.height || window.innerHeight
    const startZoom = zoomFor(startWidth, startHeight)
    const luck = daily ? seeded(resume?.luck ?? daily.seed) : null
    const game = createGame(seeds, startWidth / startZoom, startHeight / startZoom, luck ?? Math.random, accountId, mapId)
    const resumed = !!resume && !net && restoreLive(game, resume)
    gameRef.current = game
    // En red, el anfitrión no mueve a los invitados: cada uno se mueve en su navegador y avisa dónde está
    if (net && isHost) for (const p of game.players) p.remote = p.id !== accountId

    const fit = () => {
      const r = field.getBoundingClientRect()
      dpr = screenDpr()
      zoom = zoomFor(r.width, r.height)
      zoomRef.current = zoom
      // El nombre sigue a la cabeza del personaje, que se agranda con la pantalla
      identity.style.setProperty('--zoom', String(zoom))
      shownX = NaN
      // Los dibujos se hacen a la escala final (píxeles del dispositivo por píxel del mapa)
      const scale = dpr * zoom
      if (sprites.dpr !== scale) sprites = { ...createSprites(scale, mapId), player: sprites.player, others: sprites.others }
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round(r.height * dpr))
      resizeGame(game, game.player, r.width / zoom, r.height / zoom)
      dirty = true
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)

    // ---------- Red ----------
    /** Anfitrión: quiénes tienen un menú abierto (para la pausa compartida), por id */
    const menus = new Set<string>()
    /** Anfitrión: sonidos juntados para cada invitado entre una foto y la siguiente */
    const guestSounds = new Map<string, SoundId[]>()
    /** Anfitrión: el último aviso de posición de cada invitado (los viejos, desordenados, se descartan) */
    const lastIn = new Map<string, number>()
    let snapshotNumber = 0
    /** Anfitrión: el nombre de esta partida. Invitado: el de la anterior con esta misma conexión (sus fotos ya no valen) */
    const run = crypto.randomUUID().slice(0, 8)
    const oldRun = net ? lastRuns.get(net.mesh) : undefined
    /** Invitado: la última foto, si la partida está quieta y el suavizado entre fotos */
    let lastSnap = -1
    let netPaused = false
    let netPausedBy: string[] = []
    /** Anfitrión: a quiénes se les cortó la conexión (la partida los espera), id → nombre */
    const waitingFor = new Map<string, string>()
    const showAway = () => setAway([...waitingFor].map(([id, name]) => ({ id, name })))
    /** Invitado: a quiénes espera la partida (de la foto) y si se cortó la conexión con el anfitrión */
    let netWaiting: string[] = []
    let hostLost = false
    let inputNumber = 0
    let lastInputAt = 0
    /** Invitado: demora de ida y vuelta con el anfitrión (segundos), cuándo se midió por última vez y gemas recién juntadas */
    let rtt: number | null = null
    /** Anfitrión: demora con cada invitado (segundos) */
    const guestRtt = new Map<string, number>()
    /** Invitado: la demora de cada uno con el anfitrión (ms), como la manda el anfitrión */
    let lag: Record<string, number> = {}
    /** Logros ganados en esta partida (se muestran al final) */
    /** Misiones ya cumplidas (null hasta la primera revisión: las de antes no se avisan) */
    let metMissions: Set<string> | null = null
    const runAchievements: Achievement[] = resumed ? ACHIEVEMENTS.filter((a) => resume.achievements.includes(a.id)) : []
    /** La partida terminó porque se fue el anfitrión: no cuenta para el récord */
    let interrupted = false
    /** La cortó este jugador desde el menú de pausa */
    let quitting = false
    // Daño acumulado de cada jugador cada HISTORY_STEP segundos (para el gráfico del final)
    const history = resumed ? resume.history : { times: [0] as number[], series: {} as Record<string, number[]> }
    let historyStep = Math.floor(game.clock / HISTORY_STEP)
    const sampleHistory = (clock: number) => {
      history.times.push(Math.round(clock))
      for (const p of game.players) {
        // Quien no tenía muestras (no debería pasar) arranca en 0 en las anteriores
        const list = (history.series[p.id] ??= history.times.slice(0, -1).map(() => 0))
        list.push(Math.round(p.damageDone))
      }
    }
    let lastPing = 0
    const taken: { x: number; y: number; at: number }[] = []
    const smoother = new Smoother()
    if (net) {
      const hostName = net.state.players.find((p) => p.id === net.state.hostId)?.name ?? 'El anfitrión'
      const hostLeft = (reason?: string) => {
        if (disposed || game.over) return
        interrupted = true
        game.over = true
        hostLost = false
        setLostHost(false)
        setOver(!reason || reason === 'El anfitrión cerró la sala.' ? `${hostName} salió de la partida.` : reason)
      }
      // En plena partida, si se corta la conexión con la sala, se reintenta sola
      net.link.keepAlive = true
      net.mesh.handlers = {
        onChange: () => {
          if (disposed) return
          // Volvió la conexión directa: el invitado sigue; el anfitrión deja de esperar a quien volvió
          if (isGuest) {
            if (hostLost && net.mesh.isOpen(net.mesh.hostId)) {
              hostLost = false
              setLostHost(false)
            }
            return
          }
          let back: string | null = null
          for (const [id, name] of waitingFor) {
            if (!net.mesh.isOpen(id)) continue
            waitingFor.delete(id)
            lastIn.delete(id)
            menus.delete(id)
            back = name
          }
          if (back) {
            showAway()
            setNotice(`${back} volvió a la partida.`)
          }
        },
        onMessage: (from, data) => {
          if (isGuest) {
            if (!(data instanceof ArrayBuffer) && (data as HostMessage)?.t === 'ping') {
              net.mesh.send(from, { t: 'pong', c: (data as HostMessage).c } satisfies GuestMessage)
              return
            }
            if (!(data instanceof ArrayBuffer) && (data as HostMessage)?.t === 'pong') {
              const sample = (performance.now() - (data as HostMessage).c) / 1000
              rtt = rtt === null ? sample : rtt * 0.8 + sample * 0.2
              smoother.setRtt(rtt)
              return
            }
            const snap = data instanceof ArrayBuffer ? decodeSnapshot(data) : (data as Snapshot)
            if (snap?.t !== 's' || snap.n <= lastSnap || (snap.run && snap.run === oldRun)) return
            if (snap.run) lastRuns.set(net.mesh, snap.run)
            lastSnap = snap.n
            const wasOver = game.over
            const hostMe = applySnapshot(game, snap, accountId)
            if (snap.lag) lag = snap.lag
            // Las gemas que este jugador ya juntó en su pantalla no vuelven a aparecer mientras el anfitrión se entera
            const t = performance.now()
            while (taken.length && t - taken[0].at > TAKEN_MEMORY) taken.shift()
            if (taken.length) game.gems = game.gems.filter((g) => !taken.some((k) => Math.hypot(g.x - k.x, g.y - k.y) < TAKEN_RADIUS))
            smoother.onSnapshot(game, t, hostMe)
            netPaused = snap.paused
            netPausedBy = snap.pausedBy
            netWaiting = snap.waiting ?? []
            // El sonido de la gema ya sonó al juntarla en esta pantalla
            for (const id of snap.sounds) if (id !== 'gema') playSound(id)
            dirty = true
            if (snap.over && !wasOver) setOver('')
            return
          }
          const msg = data as GuestMessage
          const p = game.players.find((q) => q.id === from)
          if (!p) return
          if (msg.t === 'in') {
            if (msg.n <= (lastIn.get(from) ?? -1)) return
            lastIn.set(from, msg.n)
            if (!p.down && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
              p.x = msg.x
              p.y = msg.y
              p.moving = !!msg.moving
              p.facing = msg.facing === -1 ? -1 : 1
              p.dirX = msg.dirX
              p.dirY = msg.dirY
            } else p.moving = false
            if (msg.w > 0 && msg.h > 0 && (msg.w !== p.view.width || msg.h !== p.view.height)) resizeGame(game, p, Math.min(msg.w, 4000), Math.min(msg.h, 4000))
          } else if (msg.t === 'pick') {
            applyChoice(game, p, msg.i)
          } else if (msg.t === 'reroll') {
            rerollChoices(game, p)
          } else if (msg.t === 'banish') {
            banishChoice(game, p, msg.i)
          } else if (msg.t === 'say') {
            addSay(game, from, msg.k)
          } else if (msg.t === 'criatura') {
            if (msg.k === 'hablar') talkMerchant(game, p)
            else if (msg.k === 'tienda') openStall(game, p)
            else if (msg.k === 'cerrar') leaveMerchant(game, from)
            else if (msg.id) buyFromMerchant(game, p, msg.id)
          } else if (msg.t === 'dev') {
            devApply(game, p, msg.a)
          } else if (msg.t === 'shop') {
            if (game.clock > 10 || !Array.isArray(msg.passives)) return
            // Si todavía tiene la vida llena, la comprada en la tienda también arranca llena
            const full = p.health >= maxHealth(p) - 0.01
            p.shop = msg.passives
              .filter((x) => x && x.id in PASSIVES && Number.isFinite(x.level))
              .map((x) => ({ id: x.id as PassiveId, level: Math.max(0, Math.min(shopMax(x.id as PassiveId), Math.floor(x.level))) }))
              .filter((x) => x.level > 0)
            p.mastery = Object.fromEntries(MASTERY_IDS.map((id) => [id, Math.max(0, Math.min(1_000_000, Math.floor(Number(msg.mastery?.[id]) || 0)))]))
            if (full) p.health = maxHealth(p)
          } else if (msg.t === 'menu') {
            if (msg.open) menus.add(from)
            else menus.delete(from)
          } else if (msg.t === 'mark') {
            if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) addMark(game, from, msg.x, msg.y)
          } else if (msg.t === 'ping') {
            net.mesh.send(from, { t: 'pong', c: msg.c } satisfies HostMessage)
          } else if (msg.t === 'pong') {
            const sample = (performance.now() - msg.c) / 1000
            const before = guestRtt.get(from)
            guestRtt.set(from, before === undefined ? sample : before * 0.8 + sample * 0.2)
          }
        },
        onClose: (id) => {
          if (disposed) return
          // Se cortó: se espera a que vuelva (el anfitrión vuelve a llamar; si salió a propósito, avisa la sala)
          if (isGuest) {
            if (id === net.mesh.hostId && !game.over) {
              hostLost = true
              setLostHost(true)
            }
            return
          }
          const gone = game.players.find((p) => p.id === id)
          if (!gone) return
          menus.delete(id)
          if (game.over) {
            removePlayer(game, id)
            return
          }
          waitingFor.set(id, gone.name)
          showAway()
          dirty = true
        },
      }
      /** Anfitrión: sacar de la partida a uno que se fue (o al que no se espera más) */
      const dropPlayer = (id: string) => {
        const gone = game.players.find((p) => p.id === id)
        if (!gone || gone === game.player) return
        removePlayer(game, id)
        waitingFor.delete(id)
        menus.delete(id)
        guestSounds.delete(id)
        lastIn.delete(id)
        showAway()
        dirty = true
        return gone
      }
      kickRef.current = () => {
        for (const id of [...waitingFor.keys()]) {
          dropPlayer(id)
          net.link.send({ t: 'kick', id })
        }
      }
      // Si la sala se cierra (se fue el anfitrión), también se termina
      net.link.handlers = {
        ...net.link.handlers,
        onClosed: (reason) => {
          setRoomClosed(reason)
          if (isGuest) hostLeft(reason)
        },
        onState: (state) => {
          setAgainProblem(startProblem(state))
          // Los de la partida que volvieron a la sala (se les cortó): el anfitrión los llama de nuevo
          // (con la partida terminada, a todos: quedan listos para la próxima)
          if (isHost) net.mesh.reconnect(state.players.map((p) => p.id).filter((id) => game.over || game.players.some((q) => q.id === id)))
        },
        onLeft: (id) => {
          if (isGuest || disposed) return
          const gone = dropPlayer(id)
          if (gone) setNotice(`${gone.name} salió de la partida.`)
        },
        onStart: (map, state) => !disposed && netStartRef.current?.(map, state),
        onLobby: (state) => !disposed && netLobbyRef.current?.(state),
      }
      sendMenuRef.current = (open) => net.mesh.broadcast({ t: 'menu', open } satisfies GuestMessage)
    }

    /** Esc o perder el foco: se abre el menú de pausa (solo, la partida espera; en red, según la pausa compartida) */
    const openPause = () => {
      keys.clear()
      game.player.target = null
      if (game.over || menuRef.current || pausedRef.current || guideRef.current) return
      playSound('pausa')
      pausedRef.current = true
      setPaused(true)
    }
    quitRef.current = () => {
      if (game.over) return
      interrupted = true
      quitting = true
      game.over = true
      setQuit(true)
      // En red se avisa ya: los demás no esperan a que cierre el resumen
      net?.mesh.close()
      net?.link.close()
      pausedRef.current = false
      setPaused(false)
    }

    /** Acerca (o aleja) el minimapa un paso; `loop`: después del último vuelve al primero */
    const zoomMap = (by: number, loop = false) => {
      if (!minimapOnRef.current) return
      const at = MAP_ZOOMS.findIndex((z) => z.id === getSettings().other.mapZoom)
      const next = MAP_ZOOMS[loop ? (at + by + MAP_ZOOMS.length) % MAP_ZOOMS.length : Math.max(0, Math.min(MAP_ZOOMS.length - 1, at + by))]
      updateSettings((s) => void (s.other.mapZoom = next.id))
    }
    // La rueda sobre el minimapa (que no atrapa clics: se mira dónde está el puntero)
    const onWheel = (event: WheelEvent) => {
      const box = minimapOnRef.current && !menuRef.current && !pausedRef.current ? minimapRef.current?.getBoundingClientRect() : null
      if (!box || event.target !== canvas || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return
      zoomMap(event.deltaY < 0 ? 1 : -1)
    }
    field.addEventListener('wheel', onWheel, { passive: true })

    const onKeyDown = (event: KeyboardEvent) => {
      // Presentación de una evolución (jugando solo): cualquier tecla la saltea
      if (!net && evoRef.current && !pausedRef.current && !menuRef.current) {
        event.preventDefault()
        if (event.repeat) return
        evoRef.current = null
        setEvo(null)
        return
      }
      // Eligiendo mejora: el juego está quieto; las teclas 1, 2 y 3 eligen la opción de esa posición, arriba/abajo (W/S o
      // flechas) mueven la marca (en dos columnas, izquierda/derecha también) y espacio o Enter eligen la marcada
      if (shownChoices) {
        const count = shownChoices.length
        const index = Number(event.key) - 1
        if (Number.isInteger(index) && index >= 0 && index < count) pickChoice(index)
        // Volver a sortear
        if (event.code === getSettings().keys.reroll && !event.repeat) rerollRef.current()
        if (event.code === getSettings().keys.banish && !event.repeat) banishRef.current(Math.min(selectedRef.current, count - 1))
        const move = moveKeys(getSettings().keys)
        const columns = twoColumns(count) ? 2 : 1
        const shift = move.up.includes(event.code) ? -columns : move.down.includes(event.code) ? columns : columns > 1 && move.left.includes(event.code) ? -1 : columns > 1 && move.right.includes(event.code) ? 1 : 0
        // Sin repetición: una tecla que ya venía apretada (caminando) no hace correr la marca
        if (shift && !event.repeat) setSelected((current) => Math.min(count - 1, Math.max(0, current + shift)))
        const binds = getSettings().keys
        if ((event.code === binds.pick || event.code === 'Enter' || event.code === 'NumpadEnter') && !event.repeat) pickChoice(Math.min(selectedRef.current, count - 1))
        if (event.code !== binds.players) {
          event.preventDefault()
          return
        }
      }
      // Comprándole a la Criatura: Esc se despide; las demás teclas no mueven al personaje
      if (shopperOf(game) === accountId && !menuRef.current && !pausedRef.current && event.code !== getSettings().keys.players) {
        if (event.code === 'Escape' && !event.repeat) {
          event.preventDefault()
          merchantRef.current('cerrar')
        }
        return
      }
      if (event.code === 'Escape') {
        event.preventDefault()
        // Con el mapa abierto, Esc solo lo cierra; con el menú de pausa, sigue la partida
        if (boardRef.current) setBoard(false)
        else if (pausedRef.current && !menuRef.current) {
          if (event.repeat) return
          pausedRef.current = false
          setPaused(false)
        } else openPause()
        return
      }
      // En el menú de pausa el teclado es de los botones
      if (pausedRef.current || guideRef.current) return
      // Movimiento (atajos de Configuración); va antes que las demás teclas para que una tecla asignada no haga otra cosa
      if (Object.values(moveKeys(getSettings().keys)).some((list) => list.includes(event.code))) {
        event.preventDefault()
        keys.add(event.code)
        game.player.target = null
        return
      }
      // Hablarle a la Criatura, si está cerca; jugando con ella, abrir la tienda propia
      if (event.code === getSettings().keys.talk && !event.repeat && (canTalk(game, game.player) || hasStall(game.player))) {
        event.preventDefault()
        merchantRef.current(canTalk(game, game.player) ? 'hablar' : 'tienda')
        return
      }
      if (event.code === getSettings().keys.minimap) {
        event.preventDefault()
        if (event.repeat) return
        minimapOnRef.current = !minimapOnRef.current
        setMinimap(minimapOnRef.current)
        try {
          localStorage.setItem(MINIMAP_KEY, minimapOnRef.current ? 'on' : 'off')
        } catch {
          /* sin almacenamiento: dura esta partida */
        }
        return
      }
      if (event.code === getSettings().keys.mapZoom) {
        event.preventDefault()
        if (!event.repeat) zoomMap(1, true)
        return
      }
      // Velocidad: ×1, ×2, ×3 y vuelta a empezar (en red, solo el anfitrión)
      if (event.code === getSettings().keys.speed) {
        event.preventDefault()
        if (event.repeat || game.over) return
        if (isGuest) setNotice('La velocidad la cambia el anfitrión')
        else speedRef.current(game.speed >= 3 ? game.speed : game.speed + 1)
        return
      }
      if (event.code === getSettings().keys.hideHud) {
        event.preventDefault()
        if (event.repeat) return
        hudOffRef.current = !hudOffRef.current
        setHudOff(hudOffRef.current)
        setNotice(hudOffRef.current ? `Interfaz oculta. ${keyLabel(event.code)} la muestra de nuevo` : null)
        return
      }
      // Partida (atajos de Configuración): mapa y estadísticas (abre y cierra), jugadores (mientras se mantiene) y marcar
      if (gameAction(getSettings().keys, event.code, true, event.repeat)) {
        event.preventDefault()
        return
      }
      // Desarrollo (solo el desarrollador): 0 abre o cierra el menú de desarrollo (también en red); 9, jugando solo, adelanta la partida 1 minuto
      if (dev && event.key === '0' && !event.repeat) {
        event.preventDefault()
        if (pausedRef.current || game.over || menuRef.current) return
        keys.clear()
        setDevOpen((open) => !open)
        return
      }
      if (dev && !net && event.key === '9') {
        event.preventDefault()
        if (pausedRef.current || game.over || devOpenRef.current) return
        devAdvance(game, 60)
        dirty = true
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code)
      gameAction(getSettings().keys, event.code, false, false)
      // La tecla de elegir ya eligió al apretarse: que al soltarla no "haga clic" en el botón que quedó con el foco
      if (shownChoices && event.code === getSettings().keys.pick) event.preventDefault()
    }
    /**
     * Acciones de partida con su tecla o botón del mouse (`code`), al apretar (`down`) o soltar. true si era una de ellas.
     * Mapa y estadísticas abre y cierra; Jugadores se ve mientras se mantiene; Marcar pone un signo en el mapa (en red).
     */
    const gameAction = (binds: KeyBinds, code: string, down: boolean, repeat: boolean): boolean => {
      if (code === binds.board) {
        if (down && !repeat) setBoard((open) => !open)
        return true
      }
      if (code === binds.players) {
        setRoster(down)
        return true
      }
      if (code === binds.mark) {
        if (!down || repeat) return true
        if (padInUse()) {
          // Con el joystick: donde está el jugador o, con la otra palanca, hacia donde apunta (hasta casi el borde de la pantalla)
          const { x, y, view } = game.player
          const area = field.getBoundingClientRect()
          markRef.current(area.left + (x - view.x + padAim.x * view.width * 0.42) * zoom, area.top + (y - view.y + padAim.y * view.height * 0.42) * zoom, true)
        } else if (pointerRef.current) markRef.current(pointerRef.current.x, pointerRef.current.y)
        return true
      }
      const said: SayKind | null = code === binds.msgHelp ? 'ayuda' : code === binds.msgCome ? 'veni' : code === binds.msgCare ? 'cuidado' : null
      if (said && net) {
        if (down && !repeat && !game.over) {
          if (isHost) addSay(game, accountId, said)
          else net.mesh.broadcast({ t: 'say', k: said } satisfies GuestMessage)
        }
        return true
      }
      return false
    }
    // Alt: en red se mantiene apretado para marcar con la cruz (Alt + clic marca, como la rueda). Al soltarlo el navegador
    // no abre su menú. Si se suelta con la ventana sin foco, lo corrige el próximo movimiento del mouse
    const setMarking = (on: boolean) => field.classList.toggle('marking', on && !!net)
    const onAlt = (event: KeyboardEvent) => {
      if (event.key !== 'Alt') return
      event.preventDefault()
      setMarking(event.type === 'keydown')
    }
    // Botones del mouse asignados (la rueda marca, de fábrica); solo sobre el campo, y sin el desplazamiento de la rueda
    const onMouseDown = (event: MouseEvent) => {
      if (!field.contains(event.target as Node)) return
      if (event.button === 0) {
        if (event.altKey && net) {
          event.preventDefault()
          markRef.current(event.clientX, event.clientY)
        }
        return
      }
      pointerRef.current = { x: event.clientX, y: event.clientY }
      if (gameAction(getSettings().keys, mouseCode(event.button), true, false)) event.preventDefault()
    }
    const onMouseUp = (event: MouseEvent) => {
      if (event.button !== 0) gameAction(getSettings().keys, mouseCode(event.button), false, false)
    }
    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY }
      if (event.altKey !== field.classList.contains('marking')) setMarking(event.altKey)
    }
    // `field`: siempre es un lugar del campo, aunque caiga debajo del minimapa (joystick)
    markRef.current = (clientX, clientY, onField = false) => {
      if (!net || game.over || menuRef.current) return
      const area = field.getBoundingClientRect()
      const view = game.player.view
      let x = (clientX - area.left) / zoom + view.x
      let y = (clientY - area.top) / zoom + view.y
      // Sobre el minimapa: el lugar del mapa que se ve ahí
      const inside = (box: DOMRect | null | undefined): box is DOMRect => !!box && clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom
      const mini = minimapRef.current
      const box = mini && minimapOnRef.current ? mini.getBoundingClientRect() : null
      // Sobre el mapa grande (M o Tab): el lugar del mundo que se ve ahí
      const big = boardRef.current || rosterRef.current ? bigMapRef.current?.getBoundingClientRect() : null
      if (onField) {
        x = Math.max(0, Math.min(game.worldWidth, x))
        y = Math.max(0, Math.min(game.worldHeight, y))
      } else if (inside(box)) {
        const spot = minimapToWorld(game, box.width, clientX - box.left, clientY - box.top, otherRef.current.mapZoom / 100)
        x = spot.x
        y = spot.y
      } else if (inside(big)) {
        const spot = bigMapToWorld(game, big.width, big.height, clientX - big.left, clientY - big.top)
        if (spot.x < 0 || spot.y < 0 || spot.x > game.worldWidth || spot.y > game.worldHeight) return
        x = spot.x
        y = spot.y
      }
      playSound('boton-clic')
      if (isHost) {
        addMark(game, game.player.id, x, y)
        dirty = true
      } else net.mesh.broadcast({ t: 'mark', x: Math.round(x), y: Math.round(y) } satisfies GuestMessage)
    }
    // Al perder el foco se sueltan las teclas (si no, el personaje sigue caminando) y se abre la pausa (Configuración → Jugabilidad)
    const onBlur = () => {
      liftRef.current()
      setMarking(false)
      setBoard(false)
      setRoster(false)
      // En red la partida sigue (otros juegan): solo se sueltan las teclas. Jugando solo, se pausa
      if (net || !getSettings().other.autoPause) keys.clear()
      else openPause()
    }
    const onVisibility = () => {
      if (document.hidden) {
        onBlur()
        // En el celular el sistema puede cerrar el juego sin avisar: se guarda ahora
        keepRun()
      }
    }
    window.addEventListener('keydown', onAlt)
    window.addEventListener('keyup', onAlt)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('pointermove', onPointerMove)
    const noAuto = (event: MouseEvent) => event.button === 1 && field.contains(event.target as Node) && event.preventDefault()
    window.addEventListener('auxclick', noAuto)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)

    /** Elegir mejora: el anfitrión (o solo) la aplica; el invitado se la pide al anfitrión */
    const pickChoice = (index: number) => {
      if (!shownChoices) return
      if (isGuest) {
        net!.mesh.broadcast({ t: 'pick', i: index } satisfies GuestMessage)
        pickedKey = choiceKey(game.player)
        game.player.choices = null
      } else applyChoice(game, game.player, index)
      dirty = true
    }
    pickRef.current = pickChoice
    /** Lo último que descartó el invitado: hasta que el anfitrión conteste no puede descartar otra */
    let banishedKey: string | null = null
    banishRef.current = (index) => {
      const key = choiceKey(game.player)
      if (!shownChoices || !key || key === banishedKey || daily || !canBanish(game.player, shownChoices[index]) || !spendBanish(accountId)) return
      playSound('descartar')
      if (isGuest) {
        banishedKey = key
        net!.mesh.broadcast({ t: 'banish', i: index } satisfies GuestMessage)
      } else banishChoice(game, game.player, index)
      dirty = true
    }

    /** Hablar, comprar o cerrar con la Criatura: el anfitrión (o solo) lo aplica; el invitado se lo pide al anfitrión */
    merchantRef.current = (k, id) => {
      if (game.over) return
      if (isGuest) net!.mesh.broadcast({ t: 'criatura', k, ...(id ? { id } : {}) } satisfies GuestMessage)
      else if (k === 'hablar') talkMerchant(game, game.player)
      else if (k === 'tienda') openStall(game, game.player)
      else if (k === 'cerrar') leaveMerchant(game, accountId)
      else if (id) buyFromMerchant(game, game.player, id)
      dirty = true
    }

    /** Reroll: gasta uno de la cuenta y vuelve a sortear (el invitado se lo pide al anfitrión) */
    let rerolledKey: string | null = null
    devRef.current = (action) => {
      if (game.over) return
      if (isGuest) net!.mesh.broadcast({ t: 'dev', a: action } satisfies GuestMessage)
      else devApply(game, game.player, action)
      dirty = true
    }
    // El desarrollador puede ver y tocar esta partida desde su panel de usuarios
    setRunSource(() =>
      game.over
        ? null
        : {
            map: mapId,
            clock: Math.floor(game.clock),
            level: game.player.level,
            weapons: game.player.weapons.map((w) => ({ id: w.id, level: w.level })),
            passives: game.player.passives.map((x) => ({ id: x.id, level: x.level })),
            net: !!net,
          },
    )
    const offRunOp = onRunOp((op) => devRef.current(op as DevAction))
    rerollRef.current = () => {
      const key = choiceKey(game.player)
      if (!shownChoices || !key || key === rerolledKey || daily || !spendReroll(accountId)) return
      playSound('cambiar')
      if (isGuest) {
        rerolledKey = key
        net!.mesh.broadcast({ t: 'reroll' } satisfies GuestMessage)
      } else rerollChoices(game, game.player)
      dirty = true
    }
    // El invitado le cuenta al anfitrión qué compró en la tienda (unas veces al empezar, por si el primer aviso se pierde)
    const shopTimers = isGuest
      ? [0, 1000, 2500, 5000].map((ms) => window.setTimeout(() => net!.mesh.broadcast({ t: 'shop', passives: shopPassives(accountId), mastery: masteryOf(accountId, game.player.character) } satisfies GuestMessage), ms))
      : []

    let frame = 0
    let last = performance.now()
    // Cuadros dibujados desde la última vez que se actualizó el contador
    let fpsFrames = 0
    let fpsSince = last
    // Con límite de cuadros: cuándo toca el próximo
    let due = last
    let lastSnapshot = 0
    // Las fotos para los invitados se comprimen en un hilo aparte (si el navegador no lo deja, acá mismo)
    const packing = new Set<string>()
    let packer: Worker | null = null
    if (isHost && net) {
      try {
        packer = new Worker(new URL('../game/snapshotWorker.ts', import.meta.url), { type: 'module' })
        packer.onmessage = (event: MessageEvent<SnapshotDone>) => {
          const { to, packed } = event.data
          packing.delete(to)
          if (!disposed && game.players.some((q) => q.id === to)) net.mesh.send(to, packed, true)
        }
        packer.onerror = () => {
          packer?.terminate()
          packer = null
          packing.clear()
        }
      } catch {
        packer = null
      }
    }
    let dpsSecond = -1
    let isCalmNow = isCalm()
    let shownSpeed = 1
    let partyAt = 0
    let bossAt = 0
    let shownBoss = ''
    let shownWarning: number | null = null
    let shownWave = Math.floor(game.clock / WAVE_INTERVAL)
    let bannerId = 0
    // Golpe fuerte al jefe: el juego se frena un instante (solo, y no en calidad baja)
    let bosses: Game['enemies'] = []
    let bossHp = 0
    let bossDrain = newDrain(1, 0)
    let bossDrainOf = ''
    let freezeUntil = 0
    let nextFreeze = 0
    /** Al morir jugando solo, lo que queda en pantalla se mueve en cámara lenta hasta esta hora */
    let slowUntil = 0
    let revealTimer = 0
    let shakeUntil = 0
    let shakeSize = 0
    const shake = (size: number, now: number) => {
      const { quality } = getSettings().video
      if (!otherRef.current.shake || quality === 'baja' || isCalm()) return
      if (now < shakeUntil && size < shakeSize) return
      shakeSize = Math.min(SHAKE.max, size)
      shakeUntil = now + SHAKE.time
    }
    let healthBefore = game.player.health
    /** Mediciones seguidas con pocos cuadros (para bajar la calidad sola) */
    let slowChecks = 0
    /** Mensajes rápidos ya avisados */
    let heardSays = new Set<string>()
    let heardMarks = new Set<string>()
    let shownNext = ''
    /** Espera completa de cada arma (la de su último ataque), para el reloj de su casillero */
    const waits = new Map<string, { last: number; total: number }>()
    setSpeed(1)
    /** Daño hecho por cada jugador al empezar cada uno de los últimos segundos (para el DPS) */
    const dpsSamples = new Map<string, number[]>()
    /** `background`: lo llama el reloj aparte con la pestaña oculta (se simula y se manda, pero no se dibuja) */
    // Medición de rendimiento, solo en desarrollo: milisegundos de simulación y de dibujo (ver window.__dsPerf)
    const perf = import.meta.env.DEV ? { step: 0, draw: 0, frames: 0, worst: 0, game } : null
    if (perf) (window as unknown as { __dsPerf: typeof perf }).__dsPerf = perf
    const tick = (now: number, background = false) => {
      const frameStart = performance.now()
      const cap = getSettings().video.fpsCap
      if (cap && !background) {
        // El margen evita saltear un cuadro que llega apenas antes de tiempo
        if (now < due - 1) {
          frame = requestAnimationFrame(tick)
          return
        }
        due = Math.max(due + 1000 / cap, now)
      }
      fpsFrames++
      started = true
      if (now - fpsSince >= 500) {
        if (fpsRef.current) {
          // Métricas en partida: cuadros por segundo y, en red, la demora (el anfitrión ve la del invitado más lejano)
          const ping = isGuest ? rtt : guestRtt.size ? Math.max(...guestRtt.values()) : null
          fpsRef.current.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsSince))} FPS` + (net ? ` · ${ping === null ? '…' : Math.round(ping * 1000)} ms` : '')
        }
        const { autoQuality, quality, fpsCap } = getSettings().video
        const fpsNow = (fpsFrames * 1000) / (now - fpsSince)
        const lazy = !autoQuality || quality === 'baja' || background || !document.hasFocus() || game.over || now - fpsSince > 2000
        slowChecks = lazy || fpsNow >= Math.min(AUTO_QUALITY.fps, (fpsCap || 999) * 0.75) ? 0 : slowChecks + 1
        if (slowChecks >= AUTO_QUALITY.checks) {
          slowChecks = 0
          const next = quality === 'alta' ? 'media' : 'baja'
          updateSettings((s) => void (s.video.quality = next))
          setNotice(`El juego iba lento: la calidad pasó a ${QUALITIES.find((q) => q.id === next)?.label}`)
        }
        fpsFrames = 0
        fpsSince = now
      }
      const dt = Math.min((now - last) / 1000, MAX_DT)
      last = now
      if (screenDpr() !== dpr) fit()
      // (una consulta por medición alcanza: preguntarle al sistema en cada cuadro es caro)
      if (fpsFrames <= 1) isCalmNow = isCalm()

      const me = game.player
      // Lo que pide este jugador: teclado (si no hay un menú encima) o el último clic
      const blocked = (!net && !!evoRef.current) || menuRef.current || pausedRef.current || devOpenRef.current || !!guideRef.current
      const move = moveKeys(getSettings().keys)
      const held = (a: MoveId) => (blocked ? 0 : Number(move[a].some((code) => keys.has(code))))
      me.input.dx = held('right') - held('left') || (blocked ? 0 : pad.dx || stick.dx)
      me.input.dy = held('down') - held('up') || (blocked ? 0 : pad.dy || stick.dy)
      if (pad.dx || pad.dy || stick.dx || stick.dy) me.target = null
      // Seguir el dedo: la cámara se mueve, así que el lugar que señala cambia en cada cuadro
      const finger = fingerRef.current
      if (finger && !finger.stick && finger.moved && !blocked) {
        const area = field.getBoundingClientRect()
        me.target = { x: (finger.atX - area.left) / zoom + me.view.x, y: (finger.atY - area.top) / zoom + me.view.y }
      }
      if (blocked) me.target = null
      if (talkRef.current) {
        if (blocked || !game.merchant || !me.target) talkRef.current = false
        else if (canTalk(game, me)) {
          talkRef.current = false
          me.target = null
          merchantRef.current('hablar')
        } else me.target = { x: game.merchant.x, y: game.merchant.y }
      }

      // Quién frena la partida: solo, cualquier menú; en red, con pausa compartida, el de cualquiera
      const localMenu = (!net && !!evoRef.current) || menuRef.current || pausedRef.current || devOpenRef.current || !!guideRef.current
      let pausedBy: string[] = []
      if (isHost) {
        if (localMenu && net) menus.add(accountId)
        else menus.delete(accountId)
        if (sharedPause) pausedBy = game.players.filter((p) => menus.has(p.id)).map((p) => p.name)
        const stopped = net ? pausedBy.length > 0 || waitingFor.size > 0 : localMenu
        if (now < slowUntil) {
          game.clock += dt * SLOW_MOTION
          dirty = true
        }
        if (!stopped && !game.over && now >= freezeUntil) {
          // Velocidad x2 o x3: más pasos por cuadro, cada uno igual de largo (si alguien tiene que elegir mejora, `step` no
          // avanza). Un solo paso más largo sería más barato, pero las armas pegarían un 7 % menos
          const stepStart = performance.now()
          for (let i = 0; i < game.speed && !game.over; i++) step(game, dt)
          if (perf) perf.step += performance.now() - stepStart
          dirty = true
          if (game.over) keys.clear()
          if (bosses.length && !net) {
            let hp = 0
            let full = 0
            for (const b of bosses) {
              hp += Math.max(0, b.hp)
              full += b.maxHp
            }
            if (bossHp - hp >= full * HIT_STOP.share && now >= nextFreeze && getSettings().video.quality !== 'baja' && !isCalm()) {
              freezeUntil = now + HIT_STOP.time
              shake(SHAKE.boss, now)
              nextFreeze = now + HIT_STOP.every
            }
            bossHp = hp
          }
        }
      } else {
        // Invitado: se mueve acá mismo (sin esperar al anfitrión) y le avisa dónde está en cada cuadro; lo demás se
        // suaviza entre las fotos que llegan
        const running = !netPaused && !game.over && !hostLost
        if (running && !me.down && !choosing(game) && lastSnap >= 0) for (let i = 0; i < game.speed; i++) walk(game, me, dt)
        else me.moving = false
        // Gemas: se juntan en el acto en esta pantalla (la experiencia la suma el anfitrión al enterarse)
        if (running && !me.down) {
          const gems = game.gems
          let kept = 0
          for (let i = 0; i < gems.length; i++) {
            const g = gems[i]
            if (Math.hypot(g.x - me.x, g.y - me.y) <= GEM_PICKUP + GEM_SLACK) {
              taken.push({ x: g.x, y: g.y, at: now })
              playSound('gema')
            } else gems[kept++] = g
          }
          gems.length = kept
        }
        // Demora con el anfitrión: un ping por segundo
        if (now - lastPing > PING_EVERY) {
          lastPing = now
          net!.mesh.broadcast({ t: 'ping', c: now } satisfies GuestMessage)
        }
        // Su posición, 60 veces por segundo (con un monitor más rápido no se manda en cada cuadro)
        if (now - lastInputAt >= INPUT_EVERY - 1) {
          lastInputAt = Math.max(lastInputAt + INPUT_EVERY, now - INPUT_EVERY)
          net!.mesh.broadcast({ t: 'in', n: ++inputNumber, x: me.x, y: me.y, moving: me.moving, facing: me.facing, dirX: me.dirX, dirY: me.dirY, w: me.view.width, h: me.view.height } satisfies GuestMessage, true)
        }
        pausedBy = netPausedBy
        smoother.apply(game, now, netPaused || game.over || hostLost)
        dirty = true
      }

      // Un golpe que se lleva buena parte de la vida hace temblar la cámara
      const lost = (healthBefore - me.health) / maxHealth(me)
      healthBefore = me.health
      if (lost >= SHAKE.from && !game.over) shake(lost * SHAKE.perLife, now)
      // Vibración del joystick: más fuerte cuanta más vida se va, y no en cada golpecito seguido
      if (me.down && !wasDown) {
        rumble(1, 450)
        buzz([90, 60, 180])
      }
      else if (lost > 0.004 && !game.over && now >= nextRumble) {
        rumble(0.25 + lost * 4, 130)
        buzz(Math.round(Math.min(90, 18 + lost * 250)))
        nextRumble = now + 220
      }
      wasDown = me.down
      // La música baja con un menú abierto y crece con un jefe
      setMusicMood(localMenu && (!net || pausedBy.length > 0), !!shownBoss && !game.over)
      // Mensajes de los compañeros: además del globo sobre ellos, un aviso (pueden estar lejos)
      if (game.says.length || heardSays.size) {
        const now2 = new Set(game.says.map((s) => `${s.by}${s.at}`))
        for (const s of game.says) {
          if (s.by === me.id || heardSays.has(`${s.by}${s.at}`)) continue
          setNotice(`${game.players.find((q) => q.id === s.by)?.name ?? ''}: ${SAYINGS[s.kind]}`)
          playSound('frase')
        }
        heardSays = now2
      }
      // Marcas que ponen los compañeros
      if (game.marks.length || heardMarks.size) {
        const seen = new Set(game.marks.map((m) => `${m.by}${m.at}`))
        if (game.marks.some((m) => m.by !== me.id && !heardMarks.has(`${m.by}${m.at}`))) playSound('marca')
        heardMarks = seen
      }

      // Pasos: van con la animación de caminar (un ciclo son 2 pasos), uno cada vez que se completa medio ciclo
      const stepIndex = Math.floor((game.clock * WALK_FPS) / STEP_FRAMES)
      if (me.moving && !game.over && stepIndex !== lastStep) playSound('paso')
      lastStep = me.moving ? stepIndex : -1

      // Sonidos que dejó el motor: cada uno escucha los de la partida y los suyos; el anfitrión junta los de cada invitado
      if (isHost) {
        for (const id of game.sounds) playSound(id)
        for (const id of me.sounds) playSound(id)
        for (const p of game.players) {
          if (p !== me && net) {
            const list = guestSounds.get(p.id) ?? []
            if (list.length < 64) list.push(...game.sounds, ...p.sounds)
            guestSounds.set(p.id, list)
          }
          p.sounds.length = 0
        }
        game.sounds.length = 0
        // Fotos para los invitados
        // Demora con cada invitado: un ping por segundo (para las métricas en partida)
        if (net && now - lastPing > PING_EVERY) {
          lastPing = now
          net.mesh.broadcast({ t: 'ping', c: now } satisfies HostMessage)
        }
        // Fotos para los invitados: al ritmo pedido aunque los cuadros no caigan justo (se recupera el atraso, sin acumularlo)
        if (net && now - lastSnapshot >= SNAPSHOT_EVERY - 1) {
          lastSnapshot = Math.max(lastSnapshot + SNAPSHOT_EVERY, now - SNAPSHOT_EVERY)
          const stopped = pausedBy.length > 0 || waitingFor.size > 0 || choosing(game)
          const waiting = [...waitingFor.values()]
          for (const p of game.players) {
            // Si su conexión está atascada, esta foto se saltea (los sonidos esperan a la próxima)
            // (y también si la anterior todavía se está comprimiendo)
            if (p === me || net.mesh.busy(p.id) || packing.has(p.id)) continue
            const snap = makeSnapshot(game, p, ++snapshotNumber, guestSounds.get(p.id) ?? [], stopped, pausedBy, waiting)
            snap.run = run
            if (guestRtt.size) snap.lag = Object.fromEntries([...guestRtt].map(([id, s]) => [id, Math.round(s * 1000)]))
            if (packer) {
              const raw = encodeRaw(snap)
              packing.add(p.id)
              packer.postMessage({ to: p.id, raw } satisfies SnapshotJob, [raw])
            } else net.mesh.send(p.id, encodeSnapshot(snap), true)
            guestSounds.set(p.id, [])
          }
        }
      }

      if (game.dev && !shownDev) {
        shownDev = true
        clearLive(runKey)
        setDevMode(true)
      }
      // Muestra del daño de cada uno para el gráfico del final
      if (!game.over && Math.floor(game.clock / HISTORY_STEP) > historyStep) {
        historyStep = Math.floor(game.clock / HISTORY_STEP)
        sampleHistory(game.clock)
      }

      if (game.over && !shownOver) {
        shownOver = true
        if (isHost && net) net.link.send({ t: 'over' })
        keys.clear()
        sampleHistory(game.clock)
        const players = game.players.map(summaryOf)
        // Contra qué se compara: hay que mirarlo antes de anotar esta
        const previous = game.dev || daily ? null : previousRuns(accountId, mapId, net ? 'grupo' : 'solo')
        // La partida se suma a las cifras de los logros (y se revisan por última vez)
        let missions: MissionDef[] = []
        if (!game.dev) {
          const gained = checkAchievements(accountId, { ...runOf(me, game.clock, !!net, mapId, interrupted), daily: !!daily }, true)
          missions = gained.missions
          runAchievements.push(...gained.achievements)
          announceColors(gained.colors)
        }
        setFinish({ time: game.clock, me: summaryOf(me), players, history, achievements: [...runAchievements], coins: saveCoins(), previous, missions })
        finishRun(game.clock, game.dev, interrupted, game.players, quitting)
        setOver((current) => current || '')
        // Se terminó peleando: la pantalla se apaga de a poco antes del resumen; si se cortó, sale enseguida
        const natural = !interrupted && !background
        if (natural) setDying(true)
        if (natural) rumble(1, 600)
        if (natural) buzz([120, 70, 260])
        if (natural && !net) slowUntil = now + REVEAL_TIME
        revealTimer = window.setTimeout(() => setReveal(true), natural ? REVEAL_TIME : 0)
      }

      // Mejoras: las de este jugador en pantalla; si las tiene otro, un aviso
      // Las fotos del invitado traen las opciones como una lista nueva cada vez: se comparan por contenido, si no la marca
      // volvía a la primera en cada foto. Lo recién elegido no se vuelve a mostrar mientras el anfitrión no lo aplique.
      let key = choiceKey(me)
      if (key && key === pickedKey) {
        me.choices = null
        key = null
      } else if (key) pickedKey = null
      if (key !== shownKey) {
        shownKey = key
        shownChoices = me.choices
        // Al abrirse y al cerrarse se sueltan las teclas: lo que se apretó o soltó con el menú encima no queda "pegado"
        // (si se sigue apretando algo, la repetición del teclado lo vuelve a tomar)
        keys.clear()
        if (shownChoices) me.target = null
        setChoices(shownChoices)
        if (shownChoices) buzz(35)
        setSelected(0)
      } else if (shownChoices !== me.choices) shownChoices = me.choices
      // Tienda de la Criatura
      const shopper = shopperOf(game)
      const buying = shopper === me.id && !game.over
      const shopKey = buying ? `${me.passives.map((x) => `${x.id}${x.level}`).join()}|${groupCoins(game)}` : null
      if (shopKey !== shownMerchant) {
        if (!shopKey || !shownMerchant) {
          keys.clear()
          me.target = null
        }
        shownMerchant = shopKey
        setMerchantKey(shopKey)
      }
      const buyerName = !buying && shopper ? game.players.find((p) => p.id === shopper)?.name : undefined
      const choosingNames = game.players.filter((p) => p.choices && p !== me).map((p) => p.name)
      const waitingNames = isHost ? [...waitingFor.values()] : netWaiting
      const note = waitingNames.length
        ? `Esperando a ${waitingNames.join(', ')}, que se ${waitingNames.length > 1 ? 'desconectaron' : 'desconectó'}…`
        : pausedBy.length
          ? `Pausa: ${pausedBy.join(', ')}`
          : buyerName ? `${game.stall ? 'En su tienda' : 'Comprándole a la Criatura'}: ${buyerName}` : !me.choices && choosingNames.length ? `Eligiendo mejora: ${choosingNames.join(', ')}` : null
      if (note !== shownNote) {
        shownNote = note
        setNetNote(note)
      }
      // Subió de nivel sin nada para elegir: se avisa la primera vez qué recibe
      if (me.maxedLevels > shownMaxed) {
        if (!shownMaxed) setNotice(`Tenés todo al máximo: cada nivel te da ${MAXED_LEVEL.coins} monedas y ${MAXED_LEVEL.heal * 100} % de vida`)
        shownMaxed = me.maxedLevels
      }
      // Casilleros de armas y pasivas
      const slotKey = me.weapons.map((w) => `${w.id}${w.level}`).join() + '|' + me.passives.map((x) => `${x.id}${x.level}`).join()
      if (slotKey !== shownSlots) {
        shownSlots = slotKey
        setSlots(slotsOf(me))
      }
      // Jefe: su barra arriba y, al llegar, su anuncio; las oleadas de cuervos también se anuncian
      if (now - bossAt >= 80) {
        bossAt = now
        let hp = 0
        let full = 0
        let count = 0
        let kind: BossKind | null = null
        const alive: Game['enemies'] = []
        for (const e of game.enemies) {
          if (!isBoss(e.kind) || e.hp <= 0) continue
          hp += e.hp
          full += e.maxHp
          count++
          alive.push(e)
          // Con varios, el anuncio es del más difícil
          if (!kind || BOSS_ORDER.indexOf(e.kind as BossKind) > BOSS_ORDER.indexOf(kind)) kind = e.kind as BossKind
        }
        const key = kind && !game.over ? `${kind}${count}` : ''
        if (key !== shownBoss) {
          if (key && !shownBoss) setBanner({ id: ++bannerId, title: ENEMY_INFO[kind!].name, kind: 'boss' })
          shownBoss = key
          setBoss(key ? { name: ENEMY_INFO[kind!].name, count } : null)
        }
        if (key && bossFillRef.current) {
          const share = hp / full
          bossFillRef.current.style.transform = `scaleX(${share.toFixed(4)})`
          // Rastro de lo que se le acaba de sacar; con otro jefe en pantalla (o uno menos) empieza de nuevo
          if (bossDrainOf !== key) bossDrain = newDrain(share, game.clock)
          bossDrainOf = key
          const lost = drain(bossDrain, share, game.clock)
          const trail = bossFillRef.current.previousElementSibling as HTMLElement
          trail.style.transform = `scaleX(${(isCalm() || getSettings().video.quality === 'baja' ? share : lost).toFixed(4)})`
        } else if (!key) bossDrainOf = ''
        if (alive.length !== bosses.length) bossHp = hp
        bosses = alive
        // Casilleros: la sombra es lo que falta para el próximo ataque (las armas muy rápidas no la muestran: titilaría)
        for (const el of field.querySelectorAll<HTMLElement>('[data-wait]')) {
          const weapon = me.weapons[Number(el.dataset.wait)]
          if (!weapon) continue
          const wait = waits.get(weapon.id) ?? { last: 0, total: 0 }
          if (weapon.cooldown > wait.last + 0.01) wait.total = weapon.cooldown
          wait.last = weapon.cooldown
          waits.set(weapon.id, wait)
          const left = wait.total >= 0.9 && getSettings().video.quality !== 'baja' ? Math.min(1, Math.max(0, weapon.cooldown / wait.total)) : 0
          el.style.transform = `scaleY(${left.toFixed(3)})`
        }
        const wave = Math.floor(game.clock / WAVE_INTERVAL)
        if (wave !== shownWave) {
          if (wave > 0 && wave === shownWave + 1 && !key && !game.over) setBanner({ id: ++bannerId, title: `Oleada ${wave} · ${WAVE_NAMES[waveKind(mapId, wave)]}`, kind: 'wave' })
          shownWave = wave
        }
        // Últimos segundos: el reloj late y se marca el borde por el que entra
        const soon = !game.over && WAVE_INTERVAL - (game.clock % WAVE_INTERVAL) <= WAVE_WARNING ? (waveSide(game, me)?.edge ?? null) : null
        if (soon !== shownWarning) {
          shownWarning = soon
          setWarning(soon)
        }
      }
      // Marcos del grupo (también jugando solo, con el propio): vida, nivel, caídos y, en red, armas y pasivas de cada uno
      // (hasta 10 veces por segundo: cada cambio vuelve a armar la pantalla y, peleando, la vida cambia en cada cuadro)
      if (now - partyAt >= 100) {
        partyAt = now
        const next = partyOf(game.players, me.id, game.clock)
        const key = partyKey(next)
        if (key !== shownParty) {
          shownParty = key
          setParty(next)
        }
      }
      // Bestiario: cada enemigo nuevo que aparece se guarda en el progreso de la cuenta
      // Desbloqueados: las armas que va teniendo (las evoluciones, al conseguirlas)
      const weaponIds = me.weapons.map((w) => w.id).join()
      if (weaponIds !== shownWeaponIds) {
        const before = shownWeaponIds.split(',')
        const evolved = shownWeaponIds && !game.over ? me.weapons.find((w) => EVOLUTIONS[w.id] && !before.includes(w.id)) : undefined
        if (evolved) {
          evoRef.current = evolved.id
          setEvo(evolved.id)
          playSound('evolucion')
        }
        shownWeaponIds = weaponIds
        discoverWeapons(accountId, me.weapons.map((w) => w.id))
      }
      if (game.seen.size !== shownSeen) {
        shownSeen = game.seen.size
        discoverEnemies(accountId, game.seen)
      }

      // DPS: una muestra por segundo de partida
      const second = Math.floor(game.clock)
      if (second !== dpsSecond) {
        dpsSecond = second
        // Logros: una revisión por segundo de partida (las de prueba no ganan logros)
        if (!game.dev && !game.over) {
          const opened = openMaps(accountId)
          const gained = checkAchievements(accountId, runOf(me, game.clock, !!net, mapId), false)
          if (gained.achievements.length) {
            runAchievements.push(...gained.achievements)
            // Vencer a un jefe puede abrir el mapa que sigue (si no lo tenía ya)
            const maps = gained.achievements.map((a) => mapOpenedBy(a.id)).filter((m) => m !== undefined && !opened.includes(m.id)).map((m) => ({ id: `mapa-${m!.id}`, map: m! }))
            setToasts((list) => [...list, ...gained.achievements, ...maps].slice(-8))
            playSound('logro')
          }
          announceColors(gained.colors)
          // Misiones que se cumplen en plena partida (se pagan al terminar)
          const live = liveMissions(readProgress(accountId), runOf(me, game.clock, !!net, mapId, true))
          const met = [...live.day, ...live.month].filter((m) => m.done).map((m) => m.mission)
          const fresh = metMissions ? met.filter((m) => !metMissions!.has(m.id)) : []
          metMissions = new Set(met.map((m) => m.id))
          if (fresh.length) {
            setToasts((list) => [...list, ...fresh.map((mission) => ({ id: `mision-${mission.id}`, mission }))].slice(-8))
            if (!gained.achievements.length) playSound('mision')
          }
        }
        for (const p of game.players) {
          const list = dpsSamples.get(p.id) ?? []
          list.push(p.damageDone)
          if (list.length > DPS_WINDOW + 1) list.shift()
          dpsSamples.set(p.id, list)
        }
      }

      // Con el tablero abierto se redibuja siempre (aunque la partida esté quieta eligiendo mejora)
      if (boardRef.current) dirty = true
      if (background) return
      // Reloj de espera de las armas lentas (Pentagrama, Profecía sangrienta): la parte oscura es lo que falta
      for (const el of document.querySelectorAll<HTMLElement>('.game-slots [data-cd], .party-frame.me [data-cd]')) {
        const weapon = game.player.weapons[Number(el.dataset.cd)]
        const wait = weapon && eraserWait(game.player, weapon, game.clock)
        if (!wait || wait.left <= 0) {
          if (!el.hidden) el.hidden = true
          continue
        }
        el.hidden = false
        el.style.setProperty('--cd', (wait.left / wait.total).toFixed(4))
        const seconds = String(Math.ceil(wait.left))
        if (el.textContent !== seconds) el.textContent = seconds
      }
      if (dirty) {
        dirty = false
        const drawStart = performance.now()
        const other = otherRef.current
        // Temblor: dos ondas rápidas que se apagan
        const left = now < shakeUntil ? ((shakeUntil - now) / SHAKE.time) * shakeSize : 0
        draw(ctx, game, sprites, {
          numbers: other.damageNumbers,
          numberScale: (other.numberSize / 100) * (isSmall() ? SMALL_NUMBERS : 1),
          quality: getSettings().video.quality,
          attacks: other.attackAlpha / 100,
          calm: isCalmNow,
          colorblind: other.colorblind,
          outline: other.outline,
          shakeX: left * Math.sin(now * 0.09),
          shakeY: left * Math.cos(now * 0.077),
        })
        if (perf) {
          perf.draw += performance.now() - drawStart
          perf.frames++
          perf.worst = Math.max(perf.worst, performance.now() - frameStart)
        }
        const p = game.player
        // Aviso de poca vida: borde rojo que late con menos del 30 %
        const weak = !p.down && !game.over && p.health / maxHealth(p) <= LOW_HEALTH
        const low = otherRef.current.lowHealth && weak
        // El latido va al ritmo del borde
        if (!weak) nextBeat = now
        else if (now >= nextBeat) {
          nextBeat = now + HEARTBEAT_MS
          if (otherRef.current.heartbeat) playSound('latido')
        }
        if (lowRef.current && lowRef.current.classList.contains('on') !== low) lowRef.current.classList.toggle('on', low)
        const screenX = (p.x - p.view.x) * zoom
        const screenY = (p.y - p.view.y) * zoom
        if (screenX !== shownX || screenY !== shownY) {
          shownX = screenX
          shownY = screenY
          identity.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`
          // Contra el borde de arriba del mapa, el personaje queda detrás de la barra del jefe: se la ve a través
          const bar = bossFillRef.current?.closest<HTMLElement>('.boss-bar')
          if (bar) {
            const box = p.view.y <= 0 ? bar.getBoundingClientRect() : null
            const at = box && field.getBoundingClientRect()
            bar.classList.toggle('through', !!box && !!at && screenY - 70 * zoom < box.bottom - at.top && screenY + 40 * zoom > box.top - at.top && Math.abs(screenX - (box.left + box.width / 2 - at.left)) < box.width / 2 + 50)
          }
        }
        if (game.speed !== shownSpeed) {
          shownSpeed = game.speed
          setSpeed(game.speed)
        }
        const seconds = Math.floor(game.clock)
        if (seconds !== shownSeconds && !game.over) {
          shownSeconds = seconds
          timerLabel.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
          const until = (every: number) => {
            const left = every - (seconds % every)
            return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
          }
          const next = `Jefe ${until(BOSS.every)}\nOleada ${until(WAVE_INTERVAL)}`
          if (nextLabel && next !== shownNext) nextLabel.textContent = shownNext = next
        }
        // Monedas juntadas en la partida (todo el grupo: es lo que se suma a la cuenta)
        const coins = groupCoins(game)
        if (coins !== shownCoins && coinLabel) {
          shownCoins = coins
          coinLabel.textContent = coins.toLocaleString('es-AR')
        }
        if (p.level !== shownLevel && levelRef.current) {
          shownLevel = p.level
          levelRef.current.textContent = `Nv. ${p.level}`
          // La barra se llenó: un destello
          if (xpLevel && !isCalmNow) xpFill.parentElement?.animate([{ backgroundColor: '#ffe7a8', boxShadow: '0 0 18px #ffd77a' }, { backgroundColor: '#ffe7a8', boxShadow: '0 0 18px #ffd77a', offset: 0.25 }, {}], 650)
          xpLevel = p.level
        }
        const mini = minimapRef.current
        if (mini && minimapOnRef.current && fpsFrames % MINIMAP_EVERY === 0) {
          const mctx = mini.getContext('2d')
          const size = mini.clientWidth
          if (mctx && size) {
            const real = Math.round(size * dpr)
            if (mini.width !== real) mini.width = mini.height = real
            drawMinimap(mctx, game, size, dpr, mini.classList.contains('square'), otherRef.current.mapZoom / 100)
          }
        }
        const big = bigMapRef.current
        if ((boardRef.current || rosterRef.current) && fpsFrames % MINIMAP_EVERY === 0) {
          const bctx = big?.getContext('2d')
          if (big && bctx && big.clientWidth && big.clientHeight) {
            const w = big.clientWidth
            const h = big.clientHeight
            if (big.width !== Math.round(w * dpr)) big.width = Math.round(w * dpr)
            if (big.height !== Math.round(h * dpr)) big.height = Math.round(h * dpr)
            drawBigMap(bctx, game, w, h, dpr)
          }
          setMyStats(playerStats(game.player, game.players, game.clock))
          setMyLook((look) => (look?.character === game.player.character && look.color === game.player.color ? look : { character: game.player.character, color: game.player.color }))
          const span = Math.min(game.clock, DPS_WINDOW)
          setBoardRows(
            game.players.map((q) => {
              const list = dpsSamples.get(q.id) ?? []
              const from = list.length > DPS_WINDOW ? list[0] : 0
              const ms = isHost ? guestRtt.get(q.id) : q.id === game.player.id ? rtt : undefined
              const ping = ms != null ? Math.round(ms * 1000) : isGuest && lag[q.id] !== undefined ? lag[q.id] : null
              return { id: q.id, name: q.name, character: q.character, kills: q.kills, dps: span > 0 ? (q.damageDone - from) / span : 0, down: q.down, ping, host: isHost ? q.id === game.player.id : Object.keys(lag).length > 0 && lag[q.id] === undefined }
            }),
          )
        }
        const next = xpForNext(p.level)
        const xp = `${Math.floor(p.xp)} / ${next}`
        if (xp !== shownXp) {
          shownXp = xp
          xpFill.style.transform = `scaleX(${Math.min(1, p.xp / next)})`
          xpText.textContent = xp
        }
      }
      frame = requestAnimationFrame((t) => tick(t))
    }
    let shownOver = false
    let nextBeat = 0
    speedRef.current = (next) => {
      if (isGuest || game.over) return
      game.speed = game.speed === next ? 1 : next
      dirty = true
    }
    frame = requestAnimationFrame((now) => tick(now))
    // La partida que se retoma arranca en pausa, para ubicarse
    if (resumed && !game.player.choices) openPause()
    // En red, con la pestaña oculta el navegador deja de llamar a requestAnimationFrame y frena los relojes comunes; un
    // Worker (cuyo reloj no se frena) avisa a ritmo parejo y la partida sigue: el anfitrión simula y manda fotos, el
    // invitado avisa su posición. Con la pestaña a la vista no hace nada (manda requestAnimationFrame).
    let ticker: Worker | null = null
    // Jugando solo hace lo mismo si se apagó la pausa automática
    {
      const source = `setInterval(() => postMessage(0), ${BACKGROUND_EVERY})`
      ticker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })))
      ticker.onmessage = () => {
        // Oculta, o con los cuadros frenados (en segundo plano algunos navegadores bajan requestAnimationFrame a pocos
        // por segundo sin marcarla oculta): si el último cuadro ya se atrasó, lo completa este
        const now = performance.now()
        const idle = document.hidden || now - last > BACKGROUND_EVERY * 1.25
        if (idle && (net || (!getSettings().other.autoPause && (document.hidden || !document.hasFocus())))) tick(now, true)
      }
    }

    return () => {
      disposed = true
      liftRef.current()
      // Salir a mitad de partida: lo jugado igual suma a las cifras de los logros
      freeRun()
      if (started && !game.over && !game.dev && game.clock > 0) checkAchievements(accountId, { ...runOf(game.player, game.clock, !!net, mapId, true), daily: !!daily }, true)
      if (started) {
        saveCoins()
        clearRun(runKey)
        clearLive(runKey)
      }
      window.clearInterval(runTimer)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('beforeunload', onBeforeUnload)
      shopTimers.forEach((t) => window.clearTimeout(t))
      window.clearTimeout(revealTimer)
      speedRef.current = () => undefined
      rerollRef.current = () => undefined
      banishRef.current = () => undefined
      setMusicMood(false, false)
      devRef.current = () => undefined
      setRunSource(null)
      offRunOp()
      cancelAnimationFrame(frame)
      ticker?.terminate()
      packer?.terminate()
      observer.disconnect()
      field.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onAlt)
      window.removeEventListener('keyup', onAlt)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('auxclick', noAuto)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
      sendMenuRef.current = () => undefined
      pickRef.current = () => undefined
      gameRef.current = null
    }
  }, [accountId, character, color, name, net])

  // Al abrir un menú se cierra el tablero; en red, el invitado avisa (cuenta para la pausa compartida)
  useEffect(() => {
    if (menuOpen) setBoard(false)
    sendMenuRef.current(menuOpen || paused || devOpen)
  }, [menuOpen, paused, devOpen])

  // El aviso de color nuevo (o de alguien que se fue) se va solo
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])


  // Move anything: mientras se edita, el HUD usa el borrador; Listo lo guarda en Configuración
  const phoneView = usePhoneView()
  const saved = hudOf(settings, phoneView)
  /** Un borrador por pantalla: girar el celular mientras se edita no pierde lo hecho */
  const [drafts, setDrafts] = useState<Partial<Record<PhoneView | 'pc', { hud: HudLayout; look: HudLooks }>>>({})
  const screenKey = phoneView ?? 'pc'
  const draft = drafts[screenKey] ?? saved
  const changeDraft = (change: Partial<{ hud: HudLayout; look: HudLooks }>) => setDrafts((d) => ({ ...d, [screenKey]: { ...(d[screenKey] ?? saved), ...change } }))
  /** Mover la interfaz: mostrar los casilleros llenos */
  const [fullSlots, setFullSlots] = useState(false)
  useEffect(() => {
    if (editingHud) setDrafts({})
    else setFullSlots(false)
  }, [editingHud])
  const hud = editingHud ? draft.hud : saved.hud
  const looks = editingHud ? draft.look : saved.look
  // El minimapa se agranda con su tamaño real (no estirando el dibujo), así se ve nítido
  const minimapSize = Math.round(MINIMAP_SIZE * (small ? SMALL_MINIMAP : 1) * (hud.minimapa?.scale ?? 1))
  // En Move anything la partida está quieta y el bucle no redibuja el minimapa: se redibuja al cambiar su forma o tamaño
  const minimapSquare = looks.minimapa?.shape === 'cuadrado'
  // Con la partida quieta (pausa, Configuración o eligiendo mejora) los casilleros muestran su info al pasar el mouse
  const inspect = paused || !!choices || (menuOpen && !editingHud)
  useEffect(() => {
    const mini = minimapRef.current
    const game = gameRef.current
    if (!editingHud || !mini || !game) return
    const mctx = mini.getContext('2d')
    const size = mini.clientWidth
    if (!mctx || !size) return
    const dpr = window.devicePixelRatio || 1
    const real = Math.round(size * dpr)
    if (mini.width !== real) mini.width = mini.height = real
    drawMinimap(mctx, game, size, dpr, minimapSquare, settings.other.mapZoom / 100)
  }, [editingHud, minimapSquare, minimapSize, settings.other.mapZoom])
  /** Estilo de una parte movida (su centro en fracción de la pantalla y su escala); sin mover, queda la de fábrica (CSS) */
  const spot = (part: HudPart): React.CSSProperties | undefined => {
    const s = hud[part]
    let look = lookVars(looks[part])
    // Una parte oculta se ve apenas mientras se mueve la interfaz (para poder volver a mostrarla)
    if (looks[part]?.hidden) look = { ...look, ...(editingHud ? { opacity: 0.3 } : { display: 'none' }) }
    const width = looks[part]?.width
    // Más angosta y sin mover, la barra de experiencia queda centrada
    if (part === 'experiencia' && width !== undefined && !s) return { ...look, left: `${(1 - width) * 50}%`, right: `${(1 - width) * 50}%` }
    if (!s) return look
    const style: React.CSSProperties = {
      ...look, left: `${s.x * 100}%`, top: `${s.y * 100}%`, right: 'auto', bottom: 'auto', transform: `translate(-50%, -50%) scale(${s.scale})`, transformOrigin: 'center' }
    // La barra de experiencia es de lado a lado: al moverla conserva el ancho
    if (part === 'experiencia') style.width = `${(width ?? 1) * 100}%`
    if (part === 'minimapa') style.transform = 'translate(-50%, -50%)'
    return style
  }

  /**
   * Récord al terminar: el propio (en este navegador) y el ranking del Worker. Solo o el anfitrión mandan el tiempo; los
   * demás del grupo lo buscan en el ranking un momento después. No cuentan las partidas con teclas de desarrollo, las
   * cortadas (se fue el anfitrión) ni las de invitados (estas sí guardan el récord propio).
   */
  const finishRun = (time: number, dev: boolean, interrupted: boolean, players: Player[], quitting = false) => {
    const none: RecordInfo = { status: 'none', previousBest: null, newBest: false, mapBest: null, position: null, loading: false }
    if (interrupted) return setRecord(quitting && !dev ? { ...none, status: 'quit', previousBest: readBest(accountId, rankKey, mode) } : none)
    if (dev) return setRecord({ ...none, status: 'dev' })
    const previousBest = readBest(accountId, rankKey, mode)
    // Se compara lo que se ve (segundos enteros): con unas décimas más, el tiempo que se muestra es el mismo
    const newBest = previousBest === null || Math.floor(time) > Math.floor(previousBest)
    const tied = previousBest !== null && Math.floor(time) === Math.floor(previousBest)
    if (previousBest === null || time > previousBest) storeBest(accountId, rankKey, mode, time)
    const guest = players.some((p) => p.id.startsWith('guest-'))
    const base = { ...none, previousBest, newBest, tied }
    const bestOf = (entry: { time: number; players: { name: string }[] } | undefined) => (entry ? { time: entry.time, names: entry.players.map((p) => p.name) } : null)
    if (guest) {
      setRecord({ ...base, status: 'guest' })
      fetchRanking(rankKey).then((ranking) => setRecord((r) => ({ ...r, mapBest: bestOf(ranking?.[mode][0]) })))
      return
    }
    if (time < RANKING_MIN_TIME) {
      setRecord({ ...base, status: 'ok', short: true })
      fetchRanking(rankKey).then((ranking) => setRecord((r) => ({ ...r, mapBest: bestOf(ranking?.[mode][0]) })))
      return
    }
    setRecord({ ...base, status: 'ok', loading: true })
    if (!net || net.mesh.isHost) {
      submitRun({ map: rankKey, mode, time, room: net?.link.code, players: players.map((p) => ({ id: p.id, name: p.name, character: p.character, color: p.color })) }).then((result) =>
        setRecord((r) => (result ? { ...r, loading: false, review: result.review, position: result.position, mapBest: bestOf(result.top[0]) } : { ...r, loading: false, status: 'offline' })),
      )
      return
    }
    // Invitado del grupo: el anfitrión ya lo mandó; se busca la fila de esta partida
    window.setTimeout(() => {
      fetchRanking(rankKey).then((ranking) => {
        if (!ranking) return setRecord((r) => ({ ...r, loading: false, status: 'offline' }))
        const names = players.map((p) => p.name).sort().join('|')
        const index = ranking[mode].findIndex((e) => Math.abs(e.time - time) < 1 && e.players.map((p) => p.name).sort().join('|') === names)
        setRecord((r) => ({ ...r, loading: false, position: index >= 0 ? index + 1 : null, mapBest: bestOf(ranking[mode][0]) }))
      })
    }, 2500)
  }

  /** Se levantó el dedo (o la partida lo soltó): la palanca vuelve al centro y desaparece */
  liftRef.current = () => {
    fingerRef.current = null
    releaseStick()
    stickRef.current?.classList.remove('on')
  }
  const drawStick = (x: number, y: number) => {
    const el = stickRef.current
    if (el) (el.firstElementChild as HTMLElement).style.transform = `translate(${x}px, ${y}px)`
  }
  /** Con el dedo: la palanca nace donde se apoya, o el personaje va hacia el dedo (Configuración → Jugabilidad) */
  const touchDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (marking) {
      setMarking(false)
      markRef.current(event.clientX, event.clientY)
      return
    }
    if (fingerRef.current) return
    const { clientX: x, clientY: y } = event
    event.currentTarget.setPointerCapture(event.pointerId)
    const isStick = getSettings().other.touchMove === 'palanca'
    fingerRef.current = { id: event.pointerId, x, y, atX: x, atY: y, stick: isStick, moved: false }
    const el = stickRef.current
    if (!isStick || !el) {
      moveTo(event)
      return
    }
    const area = event.currentTarget.getBoundingClientRect()
    el.style.left = `${x - area.left}px`
    el.style.top = `${y - area.top}px`
    drawStick(0, 0)
    el.classList.add('on')
  }
  const touchMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const f = fingerRef.current
    if (!f || f.id !== event.pointerId) return
    f.atX = event.clientX
    f.atY = event.clientY
    if (Math.hypot(f.atX - f.x, f.atY - f.y) > 9) f.moved = true
    if (!f.stick) return
    const at = pushStick(f.atX - f.x, f.atY - f.y)
    drawStick(at.x, at.y)
  }
  const touchUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const f = fingerRef.current
    if (!f || f.id !== event.pointerId) return
    liftRef.current()
    // Un toque sin arrastrar sobre la Criatura: va a hablarle
    if (f.stick && !f.moved && event.type === 'pointerup') moveTo(event, true)
  }

  /** `onlyTalk`: solo si se tocó a la Criatura */
  const moveTo = (event: React.PointerEvent<HTMLCanvasElement>, onlyTalk = false) => {
    const game = gameRef.current
    if (event.button !== 0) return
    if (!game || game.over || game.player.choices || game.player.down || pausedRef.current || menuRef.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const view = game.player.view
    const zoom = zoomRef.current
    const x = (event.clientX - rect.left) / zoom + view.x
    const y = (event.clientY - rect.top) / zoom + view.y
    const m = game.merchant
    talkRef.current = !!m && m.gone < 0 && !m.shopper && Math.hypot(m.x - x, m.y - y) <= MERCHANT_CLICK * (touchInUse() ? 1.6 : 1)
    if (onlyTalk && !talkRef.current) return
    game.player.target = { x, y }
  }

  return (
    <main ref={fieldRef} className={`game-field${hudOff && !editingHud ? ' no-hud' : ''}`} aria-label="Campo de juego" style={{ '--minimap-size': `${minimapSize}px` } as React.CSSProperties}>
      <canvas ref={canvasRef} className="game-canvas" onPointerDown={(e) => (e.pointerType === 'touch' ? touchDown(e) : moveTo(e))} onPointerMove={touchMove} onPointerUp={touchUp} onPointerCancel={touchUp} />
      <div ref={stickRef} className="touch-stick" aria-hidden="true"><i /></div>
      {touch && !over && !choices && !editingHud && (
        <TouchControls board={board} net={!!net} marking={marking} onMark={() => setMarking(!marking)} />
      )}
      <div ref={lowRef} className="game-low-health" aria-hidden="true" />
      <div className="game-xp" data-hud="experiencia" style={spot('experiencia')} aria-label="Experiencia del jugador">
        <div className="game-xp-track">
          <div ref={xpRef} className="game-xp-fill" style={{ transform: 'scaleX(0)' }} />
        </div>
        <span ref={xpTextRef} className="game-xp-text" />
        <span ref={levelRef} className="game-level" aria-label="Nivel" hidden={looks.experiencia?.text === false}>Nv. 1</span>
      </div>
      {(showFps || editingHud) && <div ref={fpsRef} className="game-fps" data-hud="fps" style={spot('fps')}>FPS</div>}
      {/* De fábrica, el reloj va debajo del minimapa (si el minimapa se oculta, sube) */}
      <canvas
        ref={minimapRef}
        className={`game-minimap${minimap || editingHud ? '' : ' hidden'}${looks.minimapa?.shape === 'cuadrado' ? ' square' : ''}`}
        data-hud="minimapa"
        style={{ width: minimapSize, height: minimapSize, ...spot('minimapa') }}
        aria-label={`Minimapa (${actionLabel('minimap')} para mostrar u ocultar)`}
      />
      <div ref={timerRef} className={`game-timer${warning !== null ? ' soon' : ''}${minimap || editingHud ? '' : ' no-minimap'}`} data-hud="reloj" style={spot('reloj')} aria-label="Tiempo de partida">
        <span className="game-timer-time">0:00</span>
        <span className="game-timer-next" hidden={looks.reloj?.next === false} aria-label="Falta para el próximo jefe y la próxima oleada" />
        <span className="game-timer-coins" hidden={looks.reloj?.coins === false} aria-label="Monedas de la partida">
          <img src="/game/icons/moneda.png" alt="" draggable={false} />
          <b>0</b>
        </span>
        {statsOf(net?.state.players.find((p) => p.id === accountId)?.character ?? character).stall && (
          <button type="button" tabIndex={-1} className="game-stall" onMouseDown={(e) => e.preventDefault()} onClick={() => merchantRef.current('tienda')}>
            Tienda{!touch && ` · ${actionLabel('talk')}`}
          </button>
        )}
        <span className="game-speed" hidden={looks.reloj?.speed === false} role="group" aria-label="Velocidad de la partida">
          {[2, 3].map((n) => (
            <button
              key={n}
              type="button"
              tabIndex={-1}
              className={speed === n ? 'on' : ''}
              aria-pressed={speed === n}
              disabled={!!net && !net.mesh.isHost}
              title={net && !net.mesh.isHost ? 'La velocidad la cambia el anfitrión' : `Velocidad ×${n}${touch ? '' : ` (${actionLabel('speed')})`}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => speedRef.current(n)}
            >
              ×{n}
            </button>
          ))}
        </span>
      </div>
      {(boss || editingHud) && <BossBar boss={boss ?? { name: ENEMY_INFO.sepulturero.name, count: 1 }} fill={bossFillRef} style={spot('jefe')} text={looks.jefe?.text !== false} />}
      {warning !== null && (
        <div className={`wave-warn side-${['left', 'right', 'top', 'bottom'][warning]}`} aria-hidden="true"><i /><i /><i /></div>
      )}
      {banner && (
        <div key={banner.id} className={`game-banner ${banner.kind}${settings.video.quality === 'baja' ? ' low' : ''}`} role="status" onAnimationEnd={(e) => e.target === e.currentTarget && setBanner(null)}>
          <strong>{banner.title}</strong>
        </div>
      )}
      {notice && <div className="game-notice" role="status">{notice}</div>}
      {devMode && <div className="game-dev" role="status">Modo de prueba: esta partida no cuenta para el récord</div>}
      {devOpen && gameRef.current && !over && (
        <DevMenu game={gameRef.current} onAction={(action) => devRef.current(action)} onClose={() => setDevOpen(false)} />
      )}
      {netNote && <div className="game-net-note" role="status">{netNote}</div>}
      {net && away.length > 0 && !over && (
        <div className="game-net-away" role="alert">
          <p>
            Se {away.length > 1 ? 'desconectaron' : 'desconectó'} <strong>{away.map((a) => a.name).join(', ')}</strong>. La partida espera.
          </p>
          <p className="game-net-away-how">Para volver: Multijugador y el código</p>
          <span className="game-net-away-code">{net.link.code}</span>
          <button type="button" className="btn small" onClick={() => kickRef.current()}>
            Seguir sin {away.length > 1 ? 'ellos' : away[0].name}
          </button>
        </div>
      )}
      {net && lostHost && !over && (
        <div className="game-net-away" role="alert">
          <p>Se perdió la conexión con la partida. Reconectando…</p>
          <p className="game-net-away-how">Si no vuelve, recargá la página y entrá a Multijugador con el código</p>
          <span className="game-net-away-code">{net.link.code}</span>
          <button type="button" className="btn small danger" onClick={onExit}>Salir</button>
        </div>
      )}
      {/* Jugando solo, los casilleros van en su barra; en red, dentro del marco de cada uno en el grupo */}
      {!net && <GameSlots {...(fullSlots && editingHud ? FULL_SLOTS : slots)} style={spot('armas')} look={looks.armas} tip={`${(hud.armas?.y ?? 0) > 0.6 ? ' tip-up' : ''}${(hud.armas?.x ?? 0) > 0.6 ? ' tip-left' : ''}`} inspect={inspect} />}
      {party.length > 0 && <PartyFrames party={party} meId={accountId} style={spot('grupo')} look={looks.grupo} showSlots={!!net} inspect={inspect} />}
      {editingHud && (
        <HudEditor
          field={fieldRef.current}
          key={screenKey}
          layout={draft.hud}
          onChange={(hud) => changeDraft({ hud })}
          looks={draft.look}
          onLook={(look) => changeDraft({ look })}
          full={fullSlots}
          onFull={setFullSlots}
          net={!!net}
          onCancel={onEditHudDone}
          onDone={() => {
            updateSettings((s) => {
              for (const [view, d] of Object.entries(drafts)) setHud(s, view === 'pc' ? null : (view as PhoneView), d.hud, d.look)
            })
            onEditHudDone()
          }}
        />
      )}
      <div ref={identityRef} className="game-identity">
        {/* Jugando solo no hace falta el nombre: taparía a los enemigos */}
        {net && (
          <div className="game-player-identity">
            <span>{name}</span>
          </div>
        )}
      </div>
      {roster && !board && (
        <div className="game-roster" aria-label="Jugadores">
          <table className="game-board-stats">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>DPS</th>
                {net && <th>Ping</th>}
              </tr>
            </thead>
            <tbody>
              {boardRows.map((row) => (
                <tr key={row.id} className={row.down ? 'down' : ''}>
                  <td>
                    {row.name} <small>{CHARACTERS.find((c) => c.id === row.character)?.name}</small>
                  </td>
                  <td>{row.dps.toFixed(1).replace('.', ',')}</td>
                  {net && <td>{row.host ? 'Anfitrión' : row.ping === null ? '…' : `${row.ping} ms`}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {board && (
        <div className="game-board" aria-label="Mapa y estadísticas">
          {/* Como en Vampire Survivors: a la izquierda las estadísticas (las del personaje y la tabla de jugadores), a la
              derecha el mapa completo */}
          <div className="game-board-side">
          {/* Estadísticas actuales del personaje propio */}
          <table className="game-board-stats game-board-me">
            <thead>
              <tr>
                <th colSpan={2}>
                  <div className="game-board-hero">
                    {myLook && <BoardPortrait character={myLook.character} color={myLook.color} />}
                    <span>{CHARACTERS.find((c) => c.id === (myLook?.character ?? character))?.name ?? name}</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {myStats.map(([label, value]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="game-board-stats">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Bajas</th>
                <th>DPS</th>
              </tr>
            </thead>
            <tbody>
              {boardRows.map((row) => (
                <tr key={row.id} className={row.down ? 'down' : ''}>
                  <td>
                    {row.name} <small>{CHARACTERS.find((c) => c.id === row.character)?.name}</small>
                  </td>
                  <td>{row.kills}</td>
                  <td>{row.dps.toFixed(1).replace('.', ',')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="game-board-mapbox">
            <canvas ref={bigMapRef} className="game-board-map" onPointerDown={(e) => {
              if (!marking) return
              setMarking(false)
              markRef.current(e.clientX, e.clientY)
            }} />
            <ul className="map-legend" aria-label="Referencias del mapa">
              <li><i className="you" />Vos</li>
              {net && <li><i className="mate" />Compañeros</li>}
              <li><i className="foe" />Enemigos</li>
              <li><i className="boss" />Jefe</li>
              <li><i className="mark">?</i>Mejora gratis</li>
              <li><i className="relic" />Maestría</li>
              <li><img src="/game/manzana.png" alt="" draggable={false} />Manzana</li>
              <li><img src="/game/icons/iman.png" alt="" draggable={false} />Imán</li>
              {MAP_RULES[mapId].merchant && <li><i className="creature" />Criatura</li>}
            </ul>
          </div>
          <BoardRecipes known={known} slots={slots} />
        </div>
      )}
      {guide && (
        <GuideModal
          first={guide === 'first'}
          net={!!net}
          onClose={() => {
            try {
              localStorage.setItem(`${GUIDE_KEY}:${accountId}`, '1')
            } catch {
              /* sin almacenamiento: la próxima vez sale de nuevo */
            }
            setGuide(null)
          }}
        />
      )}
      {paused && !menuOpen && !guide && (
        <PauseModal
          net={!!net}
          host={!!net?.mesh.isHost}
          game={gameRef.current}
          accountId={accountId}
          run={gameRef.current && !gameRef.current.dev ? runOf(gameRef.current.player, gameRef.current.clock, !!net, mapId, true) : null}
          demo={!!onFull}
          onResume={() => {
            pausedRef.current = false
            setPaused(false)
          }}
          onSettings={onSettings}
          onGuide={() => setGuide('again')}
          onRestart={net || !onRetry ? undefined : () => onRetry()}
          onQuit={() => quitRef.current()}
        />
      )}
      {merchantKey && !over && gameRef.current && (
        <MerchantModal game={gameRef.current} onBuy={(id) => merchantRef.current('comprar', id)} onClose={() => merchantRef.current('cerrar')} />
      )}
      {choices && <div className="choice-dim" aria-hidden="true" />}
      {choices && (
        <div className="modal-backdrop game-pause-backdrop choice-backdrop" role="presentation">
          <div key={choices.map((c) => c.id).join()} ref={choiceListRef} className={`modal game-choice-modal${twoColumns(choices.length) ? " wide" : ""}`} role="dialog" aria-modal="true">
            {choices.map((choice, index) => {
              const related = relatedTo(choice, slots.weapons)
              const evolves = evolvesWith(choice, slots.weapons, slots.passives, known)
              const changes = changesOf(choice.id, choice.level)
              const step = evolutionStep(choice, slots.weapons, slots.passives, known)
              const from = EVOLUTIONS[choice.id as WeaponId]?.from
              return (
              <div key={choice.id} className="game-choice-row">
              <button type="button" className={`btn game-choice ${choice.kind}${from ? ' evolution' : ''}${index === selected ? ' selected' : ''}`} autoFocus={index === 0} onMouseEnter={() => setSelected(index)} onFocus={() => setSelected(index)} onClick={() => pickRef.current(index)}>
                <kbd className="game-choice-key" aria-hidden="true">{index + 1}</kbd>
                <img className="game-choice-icon" src={choice.icon} alt="" draggable={false} />
                <div className="game-choice-body">
                  <strong>{choice.name}</strong>
                  {/* El nivel y, a su derecha, si es arma o pasiva: en su propia línea, así nunca pisa el nombre */}
                  <div className="game-choice-meta">
                    <span>{from ? `Reemplaza a ${from.map((id) => WEAPONS[id].name).join(' y ')}` : `Nivel ${choice.level}`}</span>
                    <span className="game-choice-kind">{from ? 'Evolución' : choice.kind === 'weapon' ? 'Arma' : 'Pasiva'}</span>
                  </div>
                  <small className="game-choice-text">{choice.description}</small>
                  {changes.length > 0 && (
                    <div className="game-choice-changes">
                      {changes.map((c) => (
                        <span key={c.label}>
                          {c.label} <s>{c.from}</s> → <b>{c.to}</b>
                        </span>
                      ))}
                    </div>
                  )}
                  {step.completes && <em className="game-choice-evo">Completa una evolución: sale en la próxima subida de nivel</em>}
                  {step.missing.map((text) => <em key={text} className="game-choice-need">{text}</em>)}
                  {(related.length > 0 || evolves.length > 0) && (
                    <div className="game-choice-links">
                      {related.length > 0 && (
                        <div className="game-choice-related">
                          <span>Afecta a</span>
                          <div className="game-choice-icons">
                            {related.map((r) => (
                              <img key={r.id} className="weapon" src={r.icon} alt={r.name} title={r.name} draggable={false} />
                            ))}
                          </div>
                        </div>
                      )}
                      {evolves.length > 0 && (
                        <div className="game-choice-related">
                          <span>Evoluciona con</span>
                          <div className="game-choice-icons">
                            {evolves.map((e) => (
                              <span key={e.into} className="game-choice-recipe">
                                {e.needs.map((n) => (
                                  <img key={n.id} className={`${n.kind}${n.owned ? ' owned' : ''}`} src={n.icon} alt={n.name} title={n.owned ? `${n.name} (la tenés)` : n.name} draggable={false} />
                                ))}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </button>
              {banishes > 0 && gameRef.current && canBanish(gameRef.current.player, choice) && (
                <button type="button" tabIndex={-1} className="game-choice-banish" title="Descartar: no vuelve a salir en esta partida" onClick={() => banishRef.current(index)}>
                  Descartar
                </button>
              )}
              </div>
              )
            })}
            {banishes > 0 && (
              <p className="game-banish">
                Te {banishes === 1 ? 'queda 1 descarte' : `quedan ${banishes} descartes`}: lo que descartes no vuelve a salir en esta partida {!touch && <kbd>{actionLabel('banish')}</kbd>}
              </p>
            )}
            {rerolls > 0 && (
              <button type="button" className="btn game-reroll" onClick={() => rerollRef.current()}>
                <img src="/game/icons/reroll.png" alt="" draggable={false} />
                <span>Volver a sortear</span>
                <small>Te quedan {rerolls}</small>
                <kbd className="game-choice-key" aria-hidden="true">{actionLabel('reroll')}</kbd>
              </button>
            )}
          </div>
        </div>
      )}
      {dying && <div className="game-dying" aria-hidden="true" />}
      {evo && (
        <EvolutionCeremony
          key={evo}
          id={evo}
          quick={!!net}
          low={settings.video.quality === 'baja'}
          onDone={() => {
            evoRef.current = null
            setEvo(null)
          }}
        />
      )}
      {toasts.length > 0 && over === false && <AchievementToasts list={toasts} held={!!merchantKey || !!choices || !!evo || paused} onDone={(id) => setToasts((list) => list.filter((a) => a.id !== id))} />}
      {over !== false && finish && reveal && (
        <GameOver
          accountId={accountId}
          note={over}
          time={finish.time}
          mapName={`${daily ? 'Desafío del día · ' : ''}${ROOM_MAPS.find((m) => m.id === mapId)?.name ?? ''}`}
          missions={finish.missions}
          daily={!!daily}
          onFull={onFull}
          me={finish.me}
          players={finish.players}
          history={finish.history}
          achievements={finish.achievements}
          coins={finish.coins}
          previous={finish.previous}
          record={record}
          onRanking={() => setRankingOpen(true)}
          onExit={onExit}
          onRetry={net || !onRetry ? undefined : () => onRetry()}
          onMap={net || daily || !onRetry ? undefined : () => setMapOpen(true)}
          onNewMap={net || daily || !onRetry ? undefined : (map) => onRetry(map)}
          onShare={() => setSharing({ ...finish.me, map: mapId, mapName: ROOM_MAPS.find((m) => m.id === mapId)?.name ?? '', time: finish.time, record: record.newBest })}
          net={
            net && !quit
              ? {
                  host: net.mesh.isHost,
                  onAgain: () => net.link.send({ t: 'again' }),
                  onLobby: () => net.link.send({ t: 'lobby' }),
                  againProblem,
                  closed: roomClosed,
                }
              : undefined
          }
        />
      )}
      {mapOpen && onRetry && <MapSelectModal accountId={accountId} current={mapId} full={full} onFull={onFull} onCancel={() => setMapOpen(false)} onChoose={(map) => onRetry(map)} />}
      {sharing && <ShareModal data={sharing} onClose={() => setSharing(null)} />}
      {over !== false && !finish && (
        <div className="modal-backdrop game-pause-backdrop" role="presentation">
          <div className="modal game-pause-modal" role="dialog" aria-modal="true">
            {over && <p className="room-note">{over}</p>}
            <button type="button" className="btn danger" autoFocus onClick={onExit}>Salir</button>
          </div>
        </div>
      )}
      {rankingOpen && <RankingModal map={rankKey} mode={mode} accountId={accountId} highlight={record.position} onClose={() => setRankingOpen(false)} />}
    </main>
  )
}

