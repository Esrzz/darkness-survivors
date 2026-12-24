/**
 * Configuraciones del jugador: atajos de teclado, video, sonido, interfaz y jugabilidad. Reglas puras (sin React).
 * El guardado está en settingsStore.ts; la partida las lee de ahí con getSettings().
 */

import { isSongId, type SongId } from './songs'

export type ActionId = 'up' | 'down' | 'left' | 'right' | 'board' | 'players' | 'minimap' | 'talk' | 'pick' | 'reroll' | 'banish' | 'mark' | 'msgHelp' | 'msgCome' | 'msgCare' | 'mapZoom' | 'hideHud' | 'speed'
/** Las que mueven al personaje */
export type MoveId = 'up' | 'down' | 'left' | 'right'

export interface ActionInfo {
  id: ActionId
  label: string
  group: 'Movimiento' | 'Partida'
}

/** Acciones que se pueden asignar a una tecla, en el orden en que se muestran. */
export const ACTIONS: ActionInfo[] = [
  { id: 'up', label: 'Moverse hacia arriba', group: 'Movimiento' },
  { id: 'left', label: 'Moverse a la izquierda', group: 'Movimiento' },
  { id: 'down', label: 'Moverse hacia abajo', group: 'Movimiento' },
  { id: 'right', label: 'Moverse a la derecha', group: 'Movimiento' },
  { id: 'board', label: 'Mapa y estadísticas', group: 'Partida' },
  { id: 'players', label: 'Ver jugadores (mantener)', group: 'Partida' },
  { id: 'minimap', label: 'Mostrar u ocultar el minimapa', group: 'Partida' },
  { id: 'mapZoom', label: 'Acercar o alejar el minimapa', group: 'Partida' },
  { id: 'speed', label: 'Cambiar la velocidad (×1, ×2, ×3)', group: 'Partida' },
  { id: 'hideHud', label: 'Ocultar toda la interfaz (para capturas)', group: 'Partida' },
  { id: 'talk', label: 'Hablar con la Criatura', group: 'Partida' },
  { id: 'pick', label: 'Elegir la mejora seleccionada', group: 'Partida' },
  { id: 'reroll', label: 'Volver a sortear las mejoras', group: 'Partida' },
  { id: 'banish', label: 'Descartar la mejora seleccionada', group: 'Partida' },
  { id: 'mark', label: 'Marcar en el mapa (multijugador)', group: 'Partida' },
  { id: 'msgHelp', label: 'Decir «¡Ayuda!» (multijugador)', group: 'Partida' },
  { id: 'msgCome', label: 'Decir «¡Vení!» (multijugador)', group: 'Partida' },
  { id: 'msgCare', label: 'Decir «¡Cuidado!» (multijugador)', group: 'Partida' },
]

export type KeyBinds = Record<ActionId, string>

export const DEFAULT_KEYS: KeyBinds = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', board: 'KeyM', players: 'Tab', minimap: 'KeyV', talk: 'KeyE', pick: 'Space', reroll: 'KeyR', banish: 'KeyQ', mark: 'Mouse1', msgHelp: 'KeyZ', msgCome: 'KeyX', msgCare: 'KeyC', mapZoom: 'KeyB', hideHud: 'KeyH', speed: 'KeyF' }

/** Teclas que no se cambian, para mostrarlas con las demás */
export const FIXED_KEYS: { label: string; keys: string }[] = [
  { label: 'Pausa, o cerrar lo que esté abierto', keys: 'Esc' },
  { label: 'Moverse (además de las de arriba)', keys: '← ↑ ↓ →' },
  { label: 'Elegir una mejora por su número', keys: '1 a 9' },
  { label: 'Acercar o alejar el minimapa', keys: 'Rueda sobre él' },
  { label: 'Marcar en el mapa (multijugador)', keys: 'Alt + clic' },
]

// Joystick (ver lib/gamepad.ts). Los botones son los números del mapeo estándar de los navegadores.
export type PadActionId = 'pick' | 'back' | 'pause' | 'talk' | 'board' | 'minimap' | 'reroll' | 'banish' | 'tabPrev' | 'tabNext' | 'mapZoom' | 'msgHelp' | 'msgCome' | 'msgCare' | 'mark' | 'speed'
/** `where`: dónde se usa. Dos acciones pueden compartir botón si nunca se usan a la vez (una en la partida y otra en los menús) */
export const PAD_ACTIONS: { id: PadActionId; label: string; where: 'siempre' | 'partida' | 'menus' }[] = [
  { id: 'pick', label: 'Elegir', where: 'siempre' },
  { id: 'back', label: 'Volver', where: 'siempre' },
  { id: 'pause', label: 'Pausa', where: 'siempre' },
  { id: 'talk', label: 'Hablar con la Criatura', where: 'partida' },
  { id: 'board', label: 'Mapa y estadísticas', where: 'partida' },
  { id: 'minimap', label: 'Mostrar u ocultar el minimapa', where: 'partida' },
  { id: 'mapZoom', label: 'Acercar o alejar el minimapa', where: 'partida' },
  { id: 'speed', label: 'Cambiar la velocidad (×1, ×2, ×3)', where: 'partida' },
  { id: 'msgHelp', label: 'Decir «¡Ayuda!» (multijugador)', where: 'partida' },
  { id: 'msgCome', label: 'Decir «¡Vení!» (multijugador)', where: 'partida' },
  { id: 'msgCare', label: 'Decir «¡Cuidado!» (multijugador)', where: 'partida' },
  { id: 'mark', label: 'Marcar en el mapa (multijugador)', where: 'partida' },
  { id: 'reroll', label: 'Volver a sortear las mejoras', where: 'menus' },
  { id: 'banish', label: 'Descartar la mejora seleccionada', where: 'menus' },
  { id: 'tabPrev', label: 'Pestaña anterior', where: 'menus' },
  { id: 'tabNext', label: 'Pestaña siguiente', where: 'menus' },
]
export type PadBinds = Record<PadActionId, number>
export const DEFAULT_PAD: PadBinds = { pick: 0, back: 1, pause: 9, talk: 2, board: 3, minimap: 8, reroll: 2, banish: 3, tabPrev: 4, tabNext: 5, mapZoom: 11, msgHelp: 4, msgCome: 5, msgCare: 6, mark: 7, speed: 10 }

/** Celular: cómo se mueve el personaje con el dedo */
export type TouchMove = 'palanca' | 'dedo'
export const TOUCH_MOVES: { id: TouchMove; label: string }[] = [
  { id: 'palanca', label: 'Palanca' },
  { id: 'dedo', label: 'Seguir el dedo' },
]

export type PadStyle = 'ps' | 'xbox'
export const PAD_STYLES: { id: PadStyle; label: string }[] = [
  { id: 'ps', label: 'PlayStation' },
  { id: 'xbox', label: 'Xbox' },
]
const PAD_NAMES: Record<PadStyle, string[]> = {
  ps: ['✕', '◯', '▢', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3'],
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'],
}
/** Los que se pueden asignar: todos menos la cruceta (mueve) y el botón central (es de la consola) */
export const isPadButton = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < PAD_NAMES.ps.length
export const padLabel = (style: PadStyle, button: number): string => PAD_NAMES[style][button] ?? String(button)

const padWhere = (id: PadActionId) => PAD_ACTIONS.find((a) => a.id === id)!.where
const padClash = (a: PadActionId, b: PadActionId): boolean => a !== b && (padWhere(a) === 'siempre' || padWhere(b) === 'siempre' || padWhere(a) === padWhere(b))
const padValid = (pad: PadBinds): boolean => PAD_ACTIONS.every((a) => PAD_ACTIONS.every((b) => !padClash(a.id, b.id) || pad[a.id] !== pad[b.id]))

/** Asigna el botón a la acción; las que lo usaban al mismo tiempo se quedan con el que ella tenía, así nunca se pisan. */
export function bindPad(pad: PadBinds, action: PadActionId, button: number): PadBinds {
  const old = pad[action]
  if (!isPadButton(button) || old === button) return pad
  const next = { ...pad, [action]: button }
  const moved = PAD_ACTIONS.filter((a) => padClash(a.id, action) && pad[a.id] === button).map((a) => a.id)
  for (const id of moved) next[id] = old
  // Una que se usa siempre pudo caer sobre otra que ya tenía ese botón: esa toma el que quedó libre
  for (const id of moved) for (const a of PAD_ACTIONS) if (padClash(a.id, id) && !moved.includes(a.id) && a.id !== action && next[a.id] === old) next[a.id] = button
  return padValid(next) ? next : pad
}

/** Si la tecla de fábrica de una acción nueva ya la usa otra (con los atajos guardados de antes), toma la primera libre de acá */
const SPARE_KEYS = ['KeyH', 'KeyV', 'KeyE', 'KeyR', 'KeyF', 'KeyT', 'KeyG', 'KeyB', 'KeyN', 'KeyC', 'KeyX', 'KeyZ', 'KeyQ']

/** Botones del mouse que se pueden asignar (el izquierdo camina y el derecho queda libre): rueda y laterales */
export const MOUSE_BUTTONS = [1, 3, 4]
export const mouseCode = (button: number) => `Mouse${button}`

/**
 * Teclas que no se pueden asignar: Esc cierra menús; Ctrl y Windows/Cmd chocan con atajos del navegador o del
 * sistema (Ctrl+W cierra la pestaña); F5, F11 y F12 son del navegador.
 */
export const RESERVED_KEYS = new Set([
  'Escape', 'ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'F5', 'F11', 'F12',
])

/** Límites de cuadros por segundo; 0 = sin límite (la tasa del monitor). */
export const FPS_CAPS = [0, 30, 60, 90, 120, 144, 165, 240] as const


export type PhoneView = 'parado' | 'acostado'

export interface Settings {
  keys: KeyBinds
  /** Botones del joystick */
  pad: PadBinds
  /** `quality`: ver QUALITIES; `autoQuality`: bajarla sola si el juego va lento */
  video: { fpsCap: number; showFps: boolean; quality: Quality; autoQuality: boolean }
  /** Volumen de la música y de los efectos, en % (de a VOLUME_STEP) */
  audio: { master: number; music: number; effects: number; mute: boolean }
  /** Dónde está y qué tamaño tiene cada parte del HUD (Move anything); lo que no figura queda en su lugar de fábrica */
  hud: HudLayout
  /** Aspecto de cada parte del HUD (Move anything): colores, borde, redondeo, relleno, apilado y forma */
  hudLook: HudLooks
  /** Lo mismo en el celular, parado y acostado: cada pantalla tiene su acomodo y no pisa el de la computadora */
  hudPhone: Record<PhoneView, { hud: HudLayout; look: HudLooks }>
  /** Marcos del grupo en red: la foto de Discord de cada uno (de fábrica) o el retrato de su personaje */
  /** `damageNumbers`: números de daño sobre los enemigos; `lowHealth`: borde rojo con poca vida; `heartbeat`: latido con poca vida */
  /** `cursor`: mouse del juego (ver CURSORS); `menuMusic`: canción del menú */
  /** `textSize`: tamaño de los textos de los menús, en % (ver TEXT_SIZES) */
  /** `autoPause`: pausar al salir de la ventana (jugando solo); `attackAlpha`: opacidad de los ataques propios, en %; `numberSize`: tamaño de los números de daño, en % */
  /** `calm`: sin destellos ni movimiento de más; `colorblind`: colores para daltonismo; `shake`: la cámara tiembla con los golpes fuertes */
  /** `outline`: borde claro alrededor del personaje propio; `padStyle`: con qué nombres se muestran los botones del joystick */
  /** `rumble`: el joystick vibra con los golpes; `mapZoom`: acercamiento del minimapa, en % (ver MAP_ZOOMS) */
  other: {
    outline: boolean
    rumble: boolean
    /** El celular vibra con los golpes y al subir de nivel (ver buzz.ts) */
    vibrate: boolean
    mapZoom: number
    padStyle: PadStyle
    touchMove: TouchMove
    textSize: number
    partyCharacters: boolean
    damageNumbers: boolean
    numberSize: number
    lowHealth: boolean
    heartbeat: boolean
    autoPause: boolean
    attackAlpha: number
    calm: boolean
    colorblind: boolean
    shake: boolean
    cursor: CursorId
    /** Cómo se abren y se cierran las ventanas (ver WINDOWS) */
    windows: WindowFx
    menuMusic: SongId
  }
}

/** Calidad visual. Media: sin los adornos del mapa (luces, polvo, clima). Baja: además sin brillos ni desenfoques y con menos partículas */
export type Quality = 'alta' | 'media' | 'baja'
export const QUALITIES: { id: Quality; label: string }[] = [
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Media' },
  { id: 'baja', label: 'Baja' },
]

/** Mouses para elegir en Configuración → Video; las imágenes están en public/ui/cursor (ver styles.css) */
export type CursorId = 'ds' | 'legacy' | 'system'
export const CURSORS: { id: CursorId; label: string }[] = [
  { id: 'ds', label: 'Darkness survivors click' },
  { id: 'legacy', label: 'Legacy DS click' },
  { id: 'system', label: 'Del sistema' },
]

/** Animaciones de las ventanas para elegir en Configuración → Video (los movimientos están en styles.css, por `data-windows`) */
export type WindowFx = 'fundido' | 'deslizar' | 'acercar' | 'girar' | 'pergamino' | 'sombras' | 'ninguna'
export const WINDOWS: { id: WindowFx; label: string }[] = [
  { id: 'fundido', label: 'Fundido' },
  { id: 'deslizar', label: 'Deslizar' },
  { id: 'acercar', label: 'Acercar' },
  { id: 'girar', label: 'Girar' },
  { id: 'pergamino', label: 'Pergamino' },
  { id: 'sombras', label: 'Sombras' },
  { id: 'ninguna', label: 'Ninguna' },
]

/** Partes del HUD que se pueden mover y agrandar con Move anything. */
export type HudPart = 'armas' | 'experiencia' | 'minimapa' | 'reloj' | 'fps' | 'grupo' | 'jefe'
export const HUD_PARTS: { id: HudPart; label: string }[] = [
  { id: 'armas', label: 'Armas y pasivas' },
  { id: 'experiencia', label: 'Experiencia' },
  { id: 'minimapa', label: 'Minimapa' },
  { id: 'reloj', label: 'Reloj' },
  { id: 'fps', label: 'Métricas' },
  { id: 'grupo', label: 'Grupo' },
  { id: 'jefe', label: 'Barra del jefe' },
]
/** Lugar de una parte del HUD: su centro, en fracción del ancho y del alto de la pantalla (0 a 1), y su escala. */
export interface HudSpot {
  x: number
  y: number
  scale: number
}
export type HudLayout = Partial<Record<HudPart, HudSpot>>
/**
 * Aspecto de una parte del HUD; lo que no figura queda de fábrica. Colores en `#rrggbb`; `stack` solo en Armas y pasivas
 * (las dos filas una arriba de la otra o en columnas, una al lado de la otra) y `shape` solo en el minimapa.
 */
export interface HudLook {
  bg?: string
  /** Opacidad del fondo, 0 a 1 */
  bgAlpha?: number
  border?: string
  borderWidth?: number
  radius?: number
  pad?: number
  stack?: 'filas' | 'columnas'
  shape?: 'redondo' | 'cuadrado'
  /** No se muestra */
  hidden?: boolean
  /** Opacidad de toda la parte, 0.2 a 1 */
  alpha?: number
  // Casilleros (Armas y pasivas, y los del Grupo)
  /** Casilleros por fila (o por columna); sin elegir, todos en una */
  perLine?: number
  /** Lado de cada casillero, separación entre ellos y entre armas y pasivas, en px */
  slot?: number
  gap?: number
  groupGap?: number
  /** Las pasivas, debajo de las armas o al lado */
  side?: 'abajo' | 'lado'
  order?: 'armas' | 'pasivas'
  only?: 'ambas' | 'armas' | 'pasivas'
  /** Mostrar los casilleros vacíos, el número de nivel, los puntitos y la sombra del próximo ataque */
  empty?: boolean
  level?: boolean
  pips?: boolean
  wait?: boolean
  // Barras (Experiencia y Jefe): ancho en fracción de la pantalla, alto en px, y si llevan texto
  width?: number
  height?: number
  text?: boolean
  // Reloj
  next?: boolean
  coins?: boolean
  speed?: boolean
  /** Grupo: un marco debajo del otro o al lado */
  flow?: 'columna' | 'fila'
}
/** Opciones con número: de cuánto a cuánto */
export const HUD_NUMBERS = {
  bgAlpha: [0, 1], borderWidth: [0, 6], radius: [0, 24], pad: [0, 24], alpha: [0.2, 1], perLine: [1, 10], slot: [18, 80], gap: [0, 20], groupGap: [0, 80], width: [0.1, 1], height: [6, 48],
} as const satisfies Partial<Record<keyof HudLook, readonly [number, number]>>
const HUD_SWITCHES = ['hidden', 'empty', 'level', 'pips', 'wait', 'text', 'next', 'coins', 'speed'] as const
const HUD_WORDS = { stack: ['filas', 'columnas'], shape: ['redondo', 'cuadrado'], side: ['abajo', 'lado'], order: ['armas', 'pasivas'], only: ['ambas', 'armas', 'pasivas'], flow: ['columna', 'fila'] } as const
export type HudLooks = Partial<Record<HudPart, HudLook>>
export const HUD_SCALE_MIN = 0.5
export const HUD_SCALE_MAX = 2

export const VOLUME_STEP = 5

/** Tamaños de los textos de los menús, en % */
export const TEXT_SIZES: { id: number; label: string }[] = [
  { id: 100, label: 'Normal' },
  { id: 112, label: 'Grande' },
  { id: 125, label: 'Muy grande' },
]

/** Cuánto se acerca el minimapa, en % */
export const MAP_ZOOMS: { id: number; label: string }[] = [
  { id: 60, label: 'Lejos' },
  { id: 100, label: 'Normal' },
  { id: 170, label: 'Cerca' },
  { id: 260, label: 'Muy cerca' },
]

export const ATTACK_ALPHAS = [100, 75, 50, 30]
export const NUMBER_SIZES: { id: number; label: string }[] = [
  { id: 80, label: 'Chicos' },
  { id: 100, label: 'Normales' },
  { id: 130, label: 'Grandes' },
  { id: 160, label: 'Muy grandes' },
]

export const DEFAULT_SETTINGS: Settings = {
  keys: { ...DEFAULT_KEYS },
  pad: { ...DEFAULT_PAD },
  // En un celular, la calidad baja sola si va lento
  video: { fpsCap: 0, showFps: false, quality: 'alta', autoQuality: window.matchMedia('(hover: none) and (pointer: coarse)').matches },
  audio: { master: 100, music: 60, effects: 80, mute: false },
  hud: {},
  hudLook: {},
  hudPhone: { parado: { hud: {}, look: {} }, acostado: { hud: {}, look: {} } },
  other: { outline: true, rumble: true, vibrate: true, mapZoom: 100, padStyle: 'ps', touchMove: 'palanca', textSize: 100, partyCharacters: false, damageNumbers: true, numberSize: 100, lowHealth: true, heartbeat: true, autoPause: true, attackAlpha: 100, calm: false, colorblind: false, shake: true, cursor: 'ds', windows: 'fundido', menuMusic: 'main-menu' },
}

export const cloneSettings = (s: Settings): Settings => ({ keys: { ...s.keys }, pad: { ...s.pad }, video: { ...s.video }, audio: { ...s.audio }, hud: cloneHud(s.hud), hudLook: cloneHud(s.hudLook as HudLayout) as HudLooks, hudPhone: { parado: clonePhone(s.hudPhone.parado), acostado: clonePhone(s.hudPhone.acostado) }, other: { ...s.other } })

const clonePhone = (p: { hud: HudLayout; look: HudLooks }) => ({ hud: cloneHud(p.hud), look: cloneHud(p.look as HudLayout) as HudLooks })

/** El acomodo de la interfaz de una pantalla (null: la computadora) */
export const hudOf = (s: Settings, view: PhoneView | null): { hud: HudLayout; look: HudLooks } => (view ? s.hudPhone[view] : { hud: s.hud, look: s.hudLook })
export function setHud(s: Settings, view: PhoneView | null, hud: HudLayout, look: HudLooks): void {
  if (view) s.hudPhone[view] = { hud, look }
  else {
    s.hud = hud
    s.hudLook = look
  }
}

const cloneHud = (hud: HudLayout): HudLayout =>
  Object.fromEntries(Object.entries(hud).map(([k, v]) => [k, { ...v }])) as HudLayout

const isCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{1,24}$/.test(v) && !RESERVED_KEYS.has(v)

/** Configuración válida a partir de datos de afuera (lo guardado); lo que falte o no sirva queda por defecto. */
export function sanitizeSettings(data: unknown): Settings {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<Record<keyof Settings, Record<string, unknown>>>
  const s = cloneSettings(DEFAULT_SETTINGS)
  const used = new Set<string>()
  for (const a of ACTIONS) {
    const v = d.keys?.[a.id]
    if (isCode(v) && !used.has(v)) {
      s.keys[a.id] = v
      used.add(v)
    }
  }
  // las que no estaban guardadas (acciones nuevas) no le sacan la tecla a otra
  for (const a of ACTIONS) {
    if (used.has(s.keys[a.id]) && d.keys?.[a.id] !== s.keys[a.id]) s.keys[a.id] = SPARE_KEYS.find((k) => !used.has(k)) ?? s.keys[a.id]
    used.add(s.keys[a.id])
  }
  // si aun así quedó alguna repetida, se vuelve a los atajos de fábrica
  if (new Set(Object.values(s.keys)).size !== ACTIONS.length) s.keys = { ...DEFAULT_KEYS }
  const pad = { ...s.pad }
  for (const a of PAD_ACTIONS) if (isPadButton(d.pad?.[a.id])) pad[a.id] = d.pad![a.id] as number
  // Las que no estaban guardadas (acciones nuevas) no le sacan el botón a otra: toman uno libre
  const fresh = PAD_ACTIONS.filter((a) => !isPadButton(d.pad?.[a.id]))
  for (const a of fresh) {
    const taken = (button: number) => PAD_ACTIONS.some((b) => padClash(a.id, b.id) && pad[b.id] === button && (!fresh.includes(b) || fresh.indexOf(b) < fresh.indexOf(a)))
    if (taken(pad[a.id])) pad[a.id] = PAD_NAMES.ps.findIndex((_, button) => !taken(button))
  }
  if (padValid(pad) && Object.values(pad).every(isPadButton)) s.pad = pad
  if (PAD_STYLES.some((p) => p.id === d.other?.padStyle)) s.other.padStyle = d.other!.padStyle as PadStyle
  if (TOUCH_MOVES.some((t) => t.id === d.other?.touchMove)) s.other.touchMove = d.other!.touchMove as TouchMove
  const fps = Number(d.video?.fpsCap)
  if ((FPS_CAPS as readonly number[]).includes(fps)) s.video.fpsCap = fps
  if (typeof d.video?.showFps === 'boolean') s.video.showFps = d.video.showFps
  if (QUALITIES.some((q) => q.id === d.video?.quality)) s.video.quality = d.video!.quality as Quality
  // Antes había solo Alta y Baja
  else if (d.video?.lowQuality === true) s.video.quality = 'baja'
  if (typeof d.video?.autoQuality === 'boolean') s.video.autoQuality = d.video.autoQuality
  if (typeof d.audio?.mute === 'boolean') s.audio.mute = d.audio.mute
  for (const k of ['master', 'music', 'effects'] as const) {
    const v = Number(d.audio?.[k])
    if (Number.isInteger(v) && v >= 0 && v <= 100 && v % VOLUME_STEP === 0) s.audio[k] = v
  }
  for (const k of ['partyCharacters', 'damageNumbers', 'lowHealth', 'heartbeat', 'autoPause', 'calm', 'colorblind', 'shake', 'outline', 'rumble', 'vibrate'] as const) if (typeof d.other?.[k] === 'boolean') s.other[k] = d.other[k] as boolean
  if (TEXT_SIZES.some((t) => t.id === d.other?.textSize)) s.other.textSize = d.other!.textSize as number
  if (MAP_ZOOMS.some((z) => z.id === d.other?.mapZoom)) s.other.mapZoom = d.other!.mapZoom as number
  if (ATTACK_ALPHAS.includes(d.other?.attackAlpha as number)) s.other.attackAlpha = d.other!.attackAlpha as number
  if (NUMBER_SIZES.some((n) => n.id === d.other?.numberSize)) s.other.numberSize = d.other!.numberSize as number
  const cursor = CURSORS.find((c) => c.id === d.other?.cursor)
  if (cursor) s.other.cursor = cursor.id
  const windows = WINDOWS.find((w) => w.id === d.other?.windows)
  if (windows) s.other.windows = windows.id
  const song = d.other?.menuMusic
  if (isSongId(song)) s.other.menuMusic = song
  Object.assign(s, { hud: cleanSpots(d.hud), hudLook: cleanLooks(d.hudLook) })
  for (const view of ['parado', 'acostado'] as const) {
    const v = d.hudPhone?.[view] as { hud?: unknown; look?: unknown } | undefined
    s.hudPhone[view] = { hud: cleanSpots(v?.hud), look: cleanLooks(v?.look) }
  }
  return s
}

function cleanSpots(data: unknown): HudLayout {
  const hud: HudLayout = {}
  for (const { id } of HUD_PARTS) {
    const v = (data as Record<string, Partial<HudSpot>> | undefined)?.[id]
    const x = Number(v?.x)
    const y = Number(v?.y)
    const scale = Number(v?.scale)
    if ([x, y, scale].every(Number.isFinite) && x >= 0 && x <= 1 && y >= 0 && y <= 1 && scale >= HUD_SCALE_MIN && scale <= HUD_SCALE_MAX) hud[id] = { x, y, scale }
  }
  return hud
}

function cleanLooks(data: unknown): HudLooks {
  const looks: HudLooks = {}
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined)
  for (const { id } of HUD_PARTS) {
    const v = (data as Record<string, Record<string, unknown>> | undefined)?.[id]
    if (!v || typeof v !== 'object') continue
    const look: Record<string, unknown> = { bg: color(v.bg), border: color(v.border) }
    for (const [key, [min, max]] of Object.entries(HUD_NUMBERS)) {
      const n = v[key]
      if (typeof n === 'number' && n >= min && n <= max) look[key] = Math.round(n * 100) / 100
    }
    for (const key of HUD_SWITCHES) if (typeof v[key] === 'boolean') look[key] = v[key]
    for (const [key, words] of Object.entries(HUD_WORDS)) if ((words as readonly unknown[]).includes(v[key])) look[key] = v[key]
    const kept = Object.fromEntries(Object.entries(look).filter(([, x]) => x !== undefined)) as HudLook
    if (Object.keys(kept).length) looks[id] = kept
  }
  return looks
}

/**
 * Asigna `code` a la acción. Si otra acción ya usaba esa tecla, intercambian (así nunca quedan dos con la misma).
 * null si la tecla no se puede usar.
 */
export function bindKey(keys: KeyBinds, action: ActionId, code: string): KeyBinds | null {
  if (!isCode(code)) return null
  const next = { ...keys }
  const other = (Object.keys(next) as ActionId[]).find((a) => a !== action && next[a] === code)
  if (other) next[other] = keys[action]
  next[action] = code
  return next
}

const NAMED: Record<string, string> = {
  Space: 'Espacio', Enter: 'Enter', Backspace: 'Borrar', ShiftLeft: 'Shift', ShiftRight: 'Shift der.', AltLeft: 'Alt',
  AltRight: 'Alt Gr', Tab: 'Tab', CapsLock: 'Bloq Mayús', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: 'Ñ',
  Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<', Insert: 'Insert', Delete: 'Supr', Home: 'Inicio',
  End: 'Fin', PageUp: 'RePág', PageDown: 'AvPág', Mouse1: 'Rueda del mouse', Mouse3: 'Botón lateral atrás',
  Mouse4: 'Botón lateral adelante',
}

/** Nombre corto de la tecla para mostrar ("KeyQ" → "Q", "Digit1" → "1", "Numpad3" → "Num 3"). */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`
  return code
}
