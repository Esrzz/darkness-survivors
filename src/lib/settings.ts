/**
 * Configuraciones del jugador: atajos de teclado, video, sonido, interfaz y jugabilidad. Reglas puras (sin React).
 * Por ahora no hay juego que las use: el guardado está en settingsStore.ts y el bucle del juego va a leerlas de ahí.
 */

export type ActionId = 'up' | 'down' | 'left' | 'right'

export interface ActionInfo {
  id: ActionId
  label: string
  group: 'Movimiento'
}

/** Acciones que se pueden asignar a una tecla, en el orden en que se muestran. */
export const ACTIONS: ActionInfo[] = [
  { id: 'up', label: 'Moverse hacia arriba', group: 'Movimiento' },
  { id: 'left', label: 'Moverse a la izquierda', group: 'Movimiento' },
  { id: 'down', label: 'Moverse hacia abajo', group: 'Movimiento' },
  { id: 'right', label: 'Moverse a la derecha', group: 'Movimiento' },
]

export type KeyBinds = Record<ActionId, string>

export const DEFAULT_KEYS: KeyBinds = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' }

/**
 * Teclas que no se pueden asignar: Esc cierra menús; Ctrl y Windows/Cmd chocan con atajos del navegador o del
 * sistema (Ctrl+W cierra la pestaña); F5, F11 y F12 son del navegador.
 */
export const RESERVED_KEYS = new Set([
  'Escape', 'ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'F5', 'F11', 'F12',
])

/** Límites de cuadros por segundo; 0 = sin límite (la tasa del monitor). */
export const FPS_CAPS = [0, 30, 60, 90, 120, 144, 165, 240] as const

/** Zoom de la cámara: cuántos píxeles de pantalla mide cada píxel del juego (siempre entero, para que no se deforme). */
export const ZOOM_MIN = 2
export const ZOOM_MAX = 5
export const ZOOM_LABEL: Record<number, string> = { 2: 'Lejos', 3: 'Normal', 4: 'Cerca', 5: 'Muy cerca' }

export interface Settings {
  keys: KeyBinds
  video: { fpsCap: number; showFps: boolean }
  /** zoom de la cámara */
  gameplay: { zoom: number }
  /** Volumen de la música y de los efectos, en % (de a VOLUME_STEP) */
  audio: { music: number; effects: number }
  /** Escala de cada parte de la interfaz, en % (UI_SCALE_MIN..UI_SCALE_MAX, de a UI_SCALE_STEP) */
  ui: Record<UiPart, number>
}

/** Partes de la interfaz que se pueden agrandar o achicar por separado. */
export type UiPart = 'hud' | 'minimap'
export const UI_PARTS: { id: UiPart; label: string }[] = [
  { id: 'hud', label: 'Barra de vida y experiencia' },
  { id: 'minimap', label: 'Minimapa' },
]
export const UI_SCALE_MIN = 60
export const UI_SCALE_MAX = 150
export const UI_SCALE_STEP = 5

export const VOLUME_STEP = 5

export const DEFAULT_SETTINGS: Settings = {
  keys: { ...DEFAULT_KEYS },
  video: { fpsCap: 0, showFps: false },
  gameplay: { zoom: 3 },
  audio: { music: 60, effects: 80 },
  ui: { hud: 100, minimap: 100 },
}

export const cloneSettings = (s: Settings): Settings => ({ keys: { ...s.keys }, video: { ...s.video }, gameplay: { ...s.gameplay }, audio: { ...s.audio }, ui: { ...s.ui } })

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
  // si quedó alguna repetida o sin guardar, se vuelve a los atajos de fábrica
  if (new Set(Object.values(s.keys)).size !== ACTIONS.length) s.keys = { ...DEFAULT_KEYS }
  const fps = Number(d.video?.fpsCap)
  if ((FPS_CAPS as readonly number[]).includes(fps)) s.video.fpsCap = fps
  if (typeof d.video?.showFps === 'boolean') s.video.showFps = d.video.showFps
  const zoom = Number(d.gameplay?.zoom)
  if (Number.isInteger(zoom) && zoom >= ZOOM_MIN && zoom <= ZOOM_MAX) s.gameplay.zoom = zoom
  for (const k of ['music', 'effects'] as const) {
    const v = Number(d.audio?.[k])
    if (Number.isInteger(v) && v >= 0 && v <= 100 && v % VOLUME_STEP === 0) s.audio[k] = v
  }
  for (const { id } of UI_PARTS) {
    const v = Number(d.ui?.[id])
    if (Number.isInteger(v) && v >= UI_SCALE_MIN && v <= UI_SCALE_MAX && v % UI_SCALE_STEP === 0) s.ui[id] = v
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
  End: 'Fin', PageUp: 'RePág', PageDown: 'AvPág',
}

/** Nombre corto de la tecla para mostrar ("KeyQ" → "Q", "Digit1" → "1", "Numpad3" → "Num 3"). */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`
  return code
}
