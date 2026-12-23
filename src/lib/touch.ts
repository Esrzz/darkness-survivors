/**
 * Jugar con el dedo: si lo último que se tocó fue la pantalla (y no el mouse), y la palanca que se dibuja bajo el dedo.
 * La palanca funciona como la del joystick: GameScreen lee `stick` en cada cuadro.
 */
import { useSyncExternalStore } from 'react'

/** Pantalla chica (celular, parado o acostado). La misma medida que usan los estilos (ver «Celular» en styles.css) */
const small = window.matchMedia('(max-width: 640px), (max-height: 500px)')
export const isSmall = (): boolean => small.matches
export const useSmall = (): boolean =>
  useSyncExternalStore(
    (l) => (small.addEventListener('change', l), () => small.removeEventListener('change', l)),
    isSmall,
  )

/** Celular parado o acostado; null en la computadora (cada uno guarda su acomodo de la interfaz) */
const upright = window.matchMedia('(orientation: portrait)')
export const usePhoneView = (): 'parado' | 'acostado' | null => {
  const phone = useSmall()
  const up = useSyncExternalStore(
    (l) => (upright.addEventListener('change', l), () => upright.removeEventListener('change', l)),
    () => upright.matches,
  )
  return phone ? (up ? 'parado' : 'acostado') : null
}

/** ¿El aparato tiene pantalla táctil? (para mostrar sus opciones) */
export const hasTouch = (): boolean => navigator.maxTouchPoints > 0

/** Se apretó una tecla de un teclado de verdad (el de la pantalla no manda qué tecla es) */
let keyboard = false
const keyboardListeners = new Set<() => void>()
window.addEventListener('keydown', function seen(e) {
  if (!e.isTrusted || !e.code || e.code === 'Unidentified') return
  keyboard = true
  window.removeEventListener('keydown', seen, true)
  keyboardListeners.forEach((l) => l())
}, true)
const mouse = window.matchMedia('(any-hover: hover) and (any-pointer: fine)')
/** ¿Hay mouse o teclado? En un celular solo, no: ahí no hace falta mostrar sus teclas ni sus punteros */
export const useDesk = (): { keyboard: boolean; mouse: boolean } => {
  const keys = useSyncExternalStore((l) => (keyboardListeners.add(l), () => void keyboardListeners.delete(l)), () => keyboard)
  const pointer = useSyncExternalStore(
    (l) => (mouse.addEventListener('change', l), () => mouse.removeEventListener('change', l)),
    () => mouse.matches,
  )
  return { keyboard: keys || pointer, mouse: pointer }
}

let active = window.matchMedia('(hover: none) and (pointer: coarse)').matches
const listeners = new Set<() => void>()
const apply = () => document.documentElement.classList.toggle('touch', active)
export const touchInUse = (): boolean => active
export const useTouch = (): boolean => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), touchInUse)

export function installTouch(): void {
  apply()
  window.addEventListener(
    'pointerdown',
    (e) => {
      const on = e.pointerType === 'touch'
      if (on === active) return
      active = on
      apply()
      listeners.forEach((l) => l())
    },
    true,
  )
}

/** Hacia dónde empuja la palanca: −1 a 1 */
export const stick = { dx: 0, dy: 0 }
/** Cuánto se puede correr el botón de la palanca desde su centro, en px */
export const STICK_RADIUS = 46
/** Menos que esto todavía no camina: es un toque */
const STICK_DEAD = 9

/** El dedo está a (x, y) px del centro de la palanca. Devuelve dónde dibujar el botón. */
export function pushStick(x: number, y: number): { x: number; y: number } {
  const far = Math.hypot(x, y)
  stick.dx = far < STICK_DEAD ? 0 : x / far
  stick.dy = far < STICK_DEAD ? 0 : y / far
  const k = far > STICK_RADIUS ? STICK_RADIUS / far : 1
  return { x: x * k, y: y * k }
}
export const releaseStick = (): void => {
  stick.dx = stick.dy = 0
}
