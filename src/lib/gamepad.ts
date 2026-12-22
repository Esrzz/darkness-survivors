import { focusables, topDialog } from './dialog'
import { useSyncExternalStore } from 'react'
import { keyLabel, type ActionId } from './settings'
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

const PAD_LABELS: Partial<Record<ActionId, string>> = { talk: 'X', reroll: 'X', banish: 'Y', board: 'Y', minimap: 'Select', pick: 'A' }
/** Qué hay que apretar para `action`: el botón del joystick si se está usando; si no, la tecla */
export const actionLabel = (action: ActionId): string => (active && PAD_LABELS[action]) || keyLabel(getSettings().keys[action])

/** Hacia dónde empuja la palanca (o la cruceta) en la partida: −1 a 1. Lo lee GameScreen en cada cuadro. */
export const pad = { dx: 0, dy: 0 }

const DEAD = 0.35
/** Al mantener una dirección en un menú: espera para empezar a repetir y ritmo (ms) */
const REPEAT_WAIT = 380
const REPEAT_EVERY = 130
/** Botones del mapeo estándar */
const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 }

const press = (code: string, key = code) => {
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
 * A elige, B vuelve, X habla con la Criatura o vuelve a sortear, Y abre el mapa, LB y RB cambian de pestaña y Start pausa.
 * Solo trabaja mientras hay uno conectado.
 */
export function installGamepad(): void {
  let running = false
  let held = new Set<number>()
  let dir = ''
  let nextAt = 0
  const tick = (now: number) => {
    const gp = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected)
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
    const [ax = 0, ay = 0, , ry = 0] = gp.axes
    const dx = down.has(BTN.right) ? 1 : down.has(BTN.left) ? -1 : Math.abs(ax) > DEAD ? ax : 0
    const dy = down.has(BTN.down) ? 1 : down.has(BTN.up) ? -1 : Math.abs(ay) > DEAD ? ay : 0
    const dialog = topDialog()
    const playing = !dialog && !!document.querySelector('.game-field') && !document.querySelector('.hud-editor')
    pad.dx = playing ? dx : 0
    pad.dy = playing ? dy : 0
    const binds = getSettings().keys
    if (playing) {
      if (hit(BTN.start) || hit(BTN.b)) press('Escape')
      if (hit(BTN.a)) press('Enter')
      if (hit(BTN.y)) press(binds.board)
      if (hit(BTN.x)) press(binds.talk)
      if (hit(BTN.back)) press(binds.minimap)
    } else {
      const root = dialog ?? document
      const now4 = !dx && !dy ? '' : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u'
      if (now4 && (now4 !== dir || now >= nextAt)) {
        nextAt = now + (now4 === dir ? REPEAT_EVERY : REPEAT_WAIT)
        moveFocus(root, now4 === 'r' ? 1 : now4 === 'l' ? -1 : 0, now4 === 'd' ? 1 : now4 === 'u' ? -1 : 0)
      }
      dir = now4
      if (hit(BTN.a)) {
        const el = document.activeElement as HTMLElement | null
        if (el && focusables(root).includes(el)) el.click()
        else moveFocus(root, 0, 1)
      }
      if (hit(BTN.b) || hit(BTN.start)) press('Escape')
      if (hit(BTN.x) && dialog?.querySelector('.game-reroll')) press(binds.reroll)
      if (hit(BTN.y) && dialog?.querySelector('.game-banish')) press(binds.banish)
      if (hit(BTN.lb)) changeTab(root, -1)
      if (hit(BTN.rb)) changeTab(root, 1)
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
  window.addEventListener('pointermove', () => setActive(false))
  window.addEventListener('keydown', (e) => e.isTrusted && setActive(false), true)
}
