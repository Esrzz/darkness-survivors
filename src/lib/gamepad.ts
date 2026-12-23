import { focusables, topDialog } from './dialog'
import { dualSensePad, installDualSense, rumbleDualSense, type PadState } from './dualsense'
import { useSyncExternalStore } from 'react'
import { isPadButton, keyLabel, padLabel, type ActionId, type PadActionId } from './settings'
import { getSettings } from './settingsStore'

// Con qué se está jugando: el joystick si fue lo último que se tocó. Los carteles muestran sus botones en vez de las teclas.
let active = false
const listeners = new Set<() => void>()
function setActive(on: boolean): void {
  if (active === on) return
  active = on
  document.documentElement.classList.toggle('gamepad', on)
  listeners.forEach((l) => l())
}
export const usePad = (): boolean => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => active)

/** Qué hay que apretar para `action`: el botón del joystick si se está usando; si no, la tecla */
export const actionLabel = (action: ActionId): string => {
  const { keys, pad: buttons, other } = getSettings()
  return active && action in buttons ? padLabel(other.padStyle, buttons[action as PadActionId]) : keyLabel(keys[action])
}

const DEAD = 0.35

let capture: ((button: number) => void) | null = null
/** Configuración: el próximo botón que se apriete va a `take` y no hace nada más. Devuelve cómo cancelarlo. */
export function capturePad(take: (button: number) => void): () => void {
  capture = take
  return () => {
    if (capture === take) capture = null
  }
}

/** Hacia dónde empuja la palanca (o la cruceta) en la partida: −1 a 1. Lo lee GameScreen en cada cuadro. */
export const pad = { dx: 0, dy: 0 }
/** Hacia dónde apunta la otra palanca en la partida (para marcar en el mapa) */
export const padAim = { x: 0, y: 0 }
export const padInUse = (): boolean => active

/** Sony en el orden en que manda sus botones, llevado al estándar (cruz, círculo, cuadrado, triángulo, L1, R1, L2, R2, Create, Options, L3, R3) */
const SONY_ORDER = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11]
/**
 * Un joystick que el navegador no reconoce (`mapping` vacío: algunos por Bluetooth y los genéricos) manda los botones en su
 * propio orden y la cruceta como un eje más. Acá queda como los demás.
 */
export function standard(gp: Pick<Gamepad, 'id' | 'mapping' | 'buttons' | 'axes'>): PadState {
  if (gp.mapping === 'standard') return gp
  const sony = /054c|dualsense|dualshock|wireless controller/i.test(gp.id)
  const buttons = (sony ? SONY_ORDER : [...gp.buttons.keys()].slice(0, 12)).map((i) => ({ pressed: !!gp.buttons[i]?.pressed }))
  while (buttons.length < 12) buttons.push({ pressed: false })
  // La cruceta va de −1 (arriba) a 1 en el sentido del reloj; suelta, queda fuera de ese rango
  const hat = gp.axes.length > 9 ? gp.axes[9] : 2
  const turn = Math.abs(hat) <= 1.01 ? Math.round((hat + 1) * 3.5) : -1
  const at = (...turns: number[]) => ({ pressed: turns.includes(turn) || false })
  if (turn >= 0 || gp.axes.length > 9) buttons.push(at(7, 0, 1), at(3, 4, 5), at(5, 6, 7), at(1, 2, 3))
  else for (let i = 12; i < 16; i++) buttons.push({ pressed: !!gp.buttons[i]?.pressed })
  const [x = 0, y = 0, rx = 0, ry = 0] = gp.axes
  return { id: gp.id, buttons, axes: [x, y, rx, sony && gp.axes.length > 5 ? gp.axes[5] : ry] }
}

const busy = (p: PadState) => p.buttons.some((b) => b.pressed) || p.axes.some((v, i) => i < 4 && Math.abs(v) > DEAD)
let lastPad = ''
/**
 * El joystick con el que se está jugando. Puede haber más de uno (Steam y otros programas agregan uno que no se mueve, o el
 * mismo figura dos veces): sigue el último usado hasta que se toque otro.
 */
function currentPad(): PadState | null {
  const direct = dualSensePad()
  const list = [...(navigator.getGamepads?.() ?? [])]
    .filter((g): g is Gamepad => !!g?.connected && !(direct && /dualsense|0ce6|0df2/i.test(g.id)))
    .map((g) => ({ key: `${g.index}`, pad: standard(g) }))
  if (direct) list.unshift({ key: 'directo', pad: direct })
  const last = list.find((p) => p.key === lastPad)
  const pick = last && busy(last.pad) ? last : (list.find((p) => busy(p.pad)) ?? last ?? list[0])
  lastPad = pick?.key ?? ''
  return pick?.pad ?? null
}

/** Hace vibrar el joystick (`force` de 0 a 1), si es con lo que se está jugando y no se apagó en Configuración. `test`: aunque lo último usado sea el mouse */
export function rumble(force: number, time: number, test = false): void {
  if ((!active && !test) || !getSettings().other.rumble) return
  const strong = Math.min(1, Math.max(0, force))
  if ((lastPad === 'directo' || test) && rumbleDualSense(strong, strong * 0.7, time)) return
  const all = navigator.getGamepads?.() ?? []
  const gp = (lastPad && all[+lastPad]) || [...all].find((g) => g?.connected)
  void gp?.vibrationActuator?.playEffect('dual-rumble', { duration: time, strongMagnitude: strong, weakMagnitude: strong * 0.7 }).catch(() => undefined)
}

/** Al mantener una dirección en un menú: espera para empezar a repetir y ritmo (ms) */
const REPEAT_WAIT = 380
const REPEAT_EVERY = 130
/** La cruceta, en el mapeo estándar (los demás botones se eligen en Configuración) */
const BTN = { up: 12, down: 13, left: 14, right: 15 }

export const press = (code: string, key = code) => {
  const target = document.activeElement ?? document.body
  target.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }))
  target.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true, cancelable: true }))
}

const show = (el: HTMLElement) => {
  setActive(true)
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'nearest' })
}

/** Pasa el foco al botón más cercano en esa dirección */
function moveFocus(root: ParentNode, dx: number, dy: number): void {
  const list = focusables(root)
  const from = document.activeElement as HTMLElement | null
  if (!from || !list.includes(from)) {
    if (list[0]) show(list.find((el) => el.classList.contains('primary')) ?? list[0])
    return
  }
  // Volúmenes: izquierda y derecha los mueven
  if (from instanceof HTMLInputElement && from.type === 'range' && dx) {
    if (dx > 0) from.stepUp()
    else from.stepDown()
    from.dispatchEvent(new Event('input', { bubbles: true }))
    return
  }
  const a = from.getBoundingClientRect()
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const el of list) {
    if (el === from) continue
    const b = el.getBoundingClientRect()
    // Cuánto avanza (de borde a borde) y cuánto se corre hacia el costado
    const ahead = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom
    if (ahead < -4) continue
    const side = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right)
    const center = dx ? Math.abs((a.top + a.bottom - b.top - b.bottom) / 2) : Math.abs((a.left + a.right - b.left - b.right) / 2)
    const score = Math.max(0, ahead) + side * 4 + center * 0.4
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  if (best) show(best)
}

function changeTab(root: ParentNode, by: number): void {
  const tabs = [...root.querySelectorAll<HTMLElement>('.st-tab')]
  const at = tabs.findIndex((t) => t.classList.contains('on'))
  if (at < 0) return
  const next = tabs[(at + by + tabs.length) % tabs.length]
  next.click()
  show(next)
}

/**
 * Joystick: en la partida la palanca mueve al personaje; en los menús, la palanca o la cruceta pasan de un botón a otro.
 * Qué botón hace cada cosa sale de Configuración → Atajos (ver `PAD_ACTIONS`).
 * Solo trabaja mientras hay uno conectado.
 */
export function installGamepad(): void {
  let running = false
  let held = new Set<number>()
  let dir = ''
  let nextAt = 0
  const tick = (now: number) => {
    const gp = currentPad()
    if (!gp) {
      running = false
      pad.dx = pad.dy = 0
      held = new Set()
      return
    }
    requestAnimationFrame(tick)
    // Sin foco, el joystick es de otro programa
    if (!document.hasFocus()) {
      pad.dx = pad.dy = 0
      return
    }
    const down = new Set<number>()
    gp.buttons.forEach((b, i) => b.pressed && down.add(i))
    if (down.size || gp.axes.some((v, i) => i < 2 && Math.abs(v) > DEAD)) setActive(true)
    const hit = (i: number) => down.has(i) && !held.has(i)
    if (capture) {
      pad.dx = pad.dy = 0
      const button = [...down].find((i) => hit(i) && isPadButton(i))
      if (button !== undefined) capture(button)
      held = down
      return
    }
    const btn = getSettings().pad
    const [ax = 0, ay = 0, rx = 0, ry = 0] = gp.axes
    const dx = down.has(BTN.right) ? 1 : down.has(BTN.left) ? -1 : Math.abs(ax) > DEAD ? ax : 0
    const dy = down.has(BTN.down) ? 1 : down.has(BTN.up) ? -1 : Math.abs(ay) > DEAD ? ay : 0
    const dialog = topDialog()
    const playing = !dialog && !!document.querySelector('.game-field') && !document.querySelector('.hud-editor')
    pad.dx = playing ? dx : 0
    pad.dy = playing ? dy : 0
    padAim.x = playing && Math.hypot(rx, ry) > DEAD ? rx : 0
    padAim.y = playing && Math.hypot(rx, ry) > DEAD ? ry : 0
    const binds = getSettings().keys
    if (playing) {
      if (hit(btn.pause) || hit(btn.back)) press('Escape')
      if (hit(btn.pick)) press('Enter')
      if (hit(btn.board)) press(binds.board)
      if (hit(btn.talk)) press(binds.talk)
      if (hit(btn.minimap)) press(binds.minimap)
      if (hit(btn.mapZoom)) press(binds.mapZoom)
      for (const a of ['msgHelp', 'msgCome', 'msgCare', 'mark', 'speed'] as const) if (hit(btn[a])) press(binds[a])
    } else {
      const root = dialog ?? document
      const now4 = !dx && !dy ? '' : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u'
      if (now4 && (now4 !== dir || now >= nextAt)) {
        nextAt = now + (now4 === dir ? REPEAT_EVERY : REPEAT_WAIT)
        moveFocus(root, now4 === 'r' ? 1 : now4 === 'l' ? -1 : 0, now4 === 'd' ? 1 : now4 === 'u' ? -1 : 0)
      }
      dir = now4
      if (hit(btn.pick)) {
        const el = document.activeElement as HTMLElement | null
        if (el && focusables(root).includes(el)) el.click()
        else moveFocus(root, 0, 1)
      }
      if (hit(btn.back) || hit(btn.pause)) press('Escape')
      if (hit(btn.reroll) && dialog?.querySelector('.game-reroll')) press(binds.reroll)
      if (hit(btn.banish) && dialog?.querySelector('.game-banish')) press(binds.banish)
      if (hit(btn.tabPrev)) changeTab(root, -1)
      if (hit(btn.tabNext)) changeTab(root, 1)
      // La otra palanca corre la ventana
      if (Math.abs(ry) > DEAD) {
        const box = dialog && [dialog, ...dialog.querySelectorAll<HTMLElement>('*')].find((el) => el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))
        if (box) box.scrollTop += ry * 14
      }
    }
    held = down
  }
  const start = () => {
    if (running) return
    running = true
    requestAnimationFrame(tick)
  }
  window.addEventListener('gamepadconnected', start)
  installDualSense(start)
  window.addEventListener('pointermove', () => setActive(false))
  window.addEventListener('keydown', (e) => e.isTrusted && setActive(false), true)
}
