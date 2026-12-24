import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { tabFx } from './fx'
import { getSettings, isCalm } from './settingsStore'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** Lo que se puede recorrer con el teclado o el joystick dentro de `root`, en el orden de la página */
export const focusables = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0)

/** La ventana de más arriba, si hay alguna abierta */
export const topDialog = (): HTMLElement | null => {
  const all = document.querySelectorAll<HTMLElement>('.modal-backdrop:not(.leaving)')
  return all[all.length - 1] ?? null
}

/** Lo que tarda en irse una ventana (ms): un poco más que sus animaciones de salida (styles.css) */
const LEAVE_TIME = 260

/**
 * Al cerrarse, la ventana se va con la animación elegida en Configuración → Video. React la saca de la página en el momento
 * (nada espera a la animación): lo que se va es la misma ventana, ya suelta, que se vuelve a poner sin que se pueda tocar.
 */
function leave(root: HTMLElement): void {
  const parent = root.parentElement
  if (!parent || isCalm() || getSettings().other.windows === 'ninguna') return
  // Al sacarla de la página se pierde por dónde iba cada lista
  const scrolled = [root, ...root.querySelectorAll('*')].filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollTop, el.scrollLeft] as const)
  queueMicrotask(() => {
    // Sigue puesta (no se cerró de verdad), o se fue la pantalla entera
    if (root.isConnected || !parent.isConnected) return
    root.classList.add('leaving')
    root.inert = true
    parent.append(root)
    for (const [el, top, left] of scrolled) {
      el.scrollTop = top
      el.scrollLeft = left
    }
    window.setTimeout(() => root.remove(), LEAVE_TIME)
  })
}

/**
 * Teclado de una ventana: al abrirse toma el foco, Tab da vueltas adentro (sin irse a lo de atrás) y al cerrarse el foco
 * vuelve a donde estaba. Devuelve la referencia para el fondo (`modal-backdrop`).
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(): RefObject<T> {
  const ref = useRef<T>(null)
  // Se anota al armarse: con `autoFocus`, cuando corre el efecto el foco ya está adentro
  const opener = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const before = opener.current
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')
    if (!root.contains(document.activeElement) && dialog) {
      dialog.tabIndex = -1
      dialog.focus({ preventScroll: true })
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || topDialog() !== root) return
      const list = focusables(root)
      if (!list.length) return e.preventDefault()
      const at = list.indexOf(document.activeElement as HTMLElement)
      const next = e.shiftKey ? (at <= 0 ? list.length - 1 : at - 1) : at === list.length - 1 ? 0 : at + 1
      e.preventDefault()
      // Que no le llegue al juego (Tab también muestra los jugadores)
      e.stopPropagation()
      list[next].focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  // De diseño (no `useEffect`): corre cuando la ventana todavía está en la página
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    // Cambio de pestaña, en cualquier ventana
    const watch = new MutationObserver((changes) => tabFx(changes.map((c) => c.target as HTMLElement).filter((tab) => tab.closest('.modal-backdrop') === root)))
    watch.observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] })
    return () => {
      watch.disconnect()
      leave(root)
    }
  }, [])
  return ref
}
