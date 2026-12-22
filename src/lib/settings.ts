/**
 * Configuraciones del jugador: atajos de teclado, video, sonido, interfaz y jugabilidad. Reglas puras (sin React).
 * El guardado está en settingsStore.ts; la partida las lee de ahí con getSettings().
 */

import { isSongId, type SongId } from './songs'

export type ActionId = 'up' | 'down' | 'left' | 'right' | 'board' | 'players' | 'minimap' | 'talk' | 'pick' | 'reroll' | 'banish' | 'mark' | 'msgHelp' | 'msgCome' | 'msgCare'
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

export const DEFAULT_KEYS: KeyBinds = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', board: 'KeyM', players: 'Tab', minimap: 'KeyV', talk: 'KeyE', pick: 'Space', reroll: 'KeyR', banish: 'KeyQ', mark: 'Mouse1', msgHelp: 'KeyZ', msgCome: 'KeyX', msgCare: 'KeyC' }

/** Teclas que no se cambian, para mostrarlas con las demás */
export const FIXED_KEYS: { label: string; keys: string }[] = [
  { label: 'Pausa, o cerrar lo que esté abierto', keys: 'Esc' },
  { label: 'Moverse (además de las de arriba)', keys: '← ↑ ↓ →' },
  { label: 'Elegir una mejora por su número', keys: '1 a 9' },
  { label: 'Marcar en el mapa (multijugador)', keys: 'Alt + clic' },
]

/** Botones del joystick (ver lib/gamepad.ts) */
export const PAD_KEYS: { label: string; keys: string }[] = [
  { label: 'Moverse', keys: 'Palanca o cruceta' },
  { label: 'Elegir', keys: 'A' },
  { label: 'Volver', keys: 'B' },
  { label: 'Criatura o volver a sortear', keys: 'X' },
  { label: 'Mapa, o descartar una mejora', keys: 'Y' },
  { label: 'Cambiar de pestaña', keys: 'LB y RB' },
  { label: 'Minimapa', keys: 'Select' },
  { label: 'Pausa', keys: 'Start' },
]

/** Si la tecla de fábrica de una acción nueva ya la usa otra (con los atajos guardados de antes), toma la primera libre de acá */
const SPARE_KEYS = ['KeyV', 'KeyE', 'KeyR', 'KeyF', 'KeyT', 'KeyG', 'KeyB', 'KeyN', 'KeyC', 'KeyX', 'KeyZ', 'KeyQ']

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


export interface Settings {
  keys: KeyBinds
  /** `quality`: ver QUALITIES; `autoQuality`: bajarla sola si el juego va lento */
  video: { fpsCap: number; showFps: boolean; quality: Quality; autoQuality: boolean }
  /** Volumen de la música y de los efectos, en % (de a VOLUME_STEP) */
  audio: { master: number; music: number; effects: number; mute: boolean }
  /** Dónde está y qué tamaño tiene cada parte del HUD (Move anything); lo que no figura queda en su lugar de fábrica */
  hud: HudLayout
  /** Aspecto de cada parte del HUD (Move anything): colores, borde, redondeo, relleno, apilado y forma */
  hudLook: HudLooks
  /** Marcos del grupo en red: la foto de Discord de cada uno (de fábrica) o el retrato de su personaje */
  /** `damageNumbers`: números de daño sobre los enemigos; `lowHealth`: borde rojo con poca vida */
  /** `cursor`: mouse del juego (ver CURSORS); `menuMusic`: canción del menú */
  /** `textSize`: tamaño de los textos de los menús, en % (ver TEXT_SIZES) */
  /** `autoPause`: pausar al salir de la ventana (jugando solo); `attackAlpha`: opacidad de los ataques propios, en %; `numberSize`: tamaño de los números de daño, en % */
  /** `calm`: sin destellos ni movimiento de más; `colorblind`: colores para daltonismo; `shake`: la cámara tiembla con los golpes fuertes */
  other: {
    textSize: number
    partyCharacters: boolean
    damageNumbers: boolean
    numberSize: number
    lowHealth: boolean
    autoPause: boolean
    attackAlpha: number
    calm: boolean
    colorblind: boolean
    shake: boolean
    cursor: CursorId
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

/** Mouses para elegir en Configuración → Otros; las imágenes están en public/ui/cursor (ver styles.css) */
export type CursorId = 'ds' | 'legacy' | 'system'
export const CURSORS: { id: CursorId; label: string }[] = [
  { id: 'ds', label: 'Darkness survivors click' },
  { id: 'legacy', label: 'Legacy DS click' },
  { id: 'system', label: 'Del sistema' },
]

/** Partes del HUD que se pueden mover y agrandar con Move anything. */
export type HudPart = 'armas' | 'experiencia' | 'minimapa' | 'reloj' | 'fps' | 'grupo'
export const HUD_PARTS: { id: HudPart; label: string }[] = [
  { id: 'armas', label: 'Armas y pasivas' },
  { id: 'experiencia', label: 'Experiencia' },
  { id: 'minimapa', label: 'Minimapa' },
  { id: 'reloj', label: 'Reloj' },
  { id: 'fps', label: 'Métricas' },
  { id: 'grupo', label: 'Grupo' },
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
}
export type HudLooks = Partial<Record<HudPart, HudLook>>
export const HUD_BORDER_MAX = 6
export const HUD_RADIUS_MAX = 24
export const HUD_PAD_MAX = 24
export const HUD_SCALE_MIN = 0.5
export const HUD_SCALE_MAX = 2

export const VOLUME_STEP = 5

/** Tamaños de los textos de los menús, en % */
export const TEXT_SIZES: { id: number; label: string }[] = [
  { id: 100, label: 'Normal' },
  { id: 112, label: 'Grande' },
  { id: 125, label: 'Muy grande' },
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
  video: { fpsCap: 0, showFps: false, quality: 'alta', autoQuality: false },
  audio: { master: 100, music: 60, effects: 80, mute: false },
  hud: {},
  hudLook: {},
  other: { textSize: 100, partyCharacters: false, damageNumbers: true, numberSize: 100, lowHealth: true, autoPause: true, attackAlpha: 100, calm: false, colorblind: false, shake: true, cursor: 'ds', menuMusic: 'main-menu' },
}

export const cloneSettings = (s: Settings): Settings => ({ keys: { ...s.keys }, video: { ...s.video }, audio: { ...s.audio }, hud: cloneHud(s.hud), hudLook: cloneHud(s.hudLook as HudLayout) as HudLooks, other: { ...s.other } })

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
  for (const k of ['partyCharacters', 'damageNumbers', 'lowHealth', 'autoPause', 'calm', 'colorblind', 'shake'] as const) if (typeof d.other?.[k] === 'boolean') s.other[k] = d.other[k] as boolean
  if (TEXT_SIZES.some((t) => t.id === d.other?.textSize)) s.other.textSize = d.other!.textSize as number
  if (ATTACK_ALPHAS.includes(d.other?.attackAlpha as number)) s.other.attackAlpha = d.other!.attackAlpha as number
  if (NUMBER_SIZES.some((n) => n.id === d.other?.numberSize)) s.other.numberSize = d.other!.numberSize as number
  const cursor = CURSORS.find((c) => c.id === d.other?.cursor)
  if (cursor) s.other.cursor = cursor.id
  const song = d.other?.menuMusic
  if (isSongId(song)) s.other.menuMusic = song
  for (const { id } of HUD_PARTS) {
    const v = (d.hud as Record<string, Partial<HudSpot>> | undefined)?.[id]
    const x = Number(v?.x)
    const y = Number(v?.y)
    const scale = Number(v?.scale)
    if ([x, y, scale].every(Number.isFinite) && x >= 0 && x <= 1 && y >= 0 && y <= 1 && scale >= HUD_SCALE_MIN && scale <= HUD_SCALE_MAX) s.hud[id] = { x, y, scale }
  }
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined)
  const num = (v: unknown, max: number) => {
    const n = Number(v)
    return v !== undefined && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : undefined
  }
  for (const { id } of HUD_PARTS) {
    const v = (d.hudLook as Record<string, Record<string, unknown>> | undefined)?.[id]
    if (!v || typeof v !== 'object') continue
    const look: HudLook = {
      bg: color(v.bg),
      bgAlpha: num(v.bgAlpha, 1),
      border: color(v.border),
      borderWidth: num(v.borderWidth, HUD_BORDER_MAX),
      radius: num(v.radius, HUD_RADIUS_MAX),
      pad: num(v.pad, HUD_PAD_MAX),
      stack: v.stack === 'filas' || v.stack === 'columnas' ? v.stack : undefined,
      shape: v.shape === 'redondo' || v.shape === 'cuadrado' ? v.shape : undefined,
    }
    const kept = Object.fromEntries(Object.entries(look).filter(([, x]) => x !== undefined)) as HudLook
    if (Object.keys(kept).length) s.hudLook[id] = kept
  }
  return s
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
