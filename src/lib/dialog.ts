import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** Lo que se puede recorrer con el teclado o el joystick dentro de `root`, en el orden de la página */
export const focusables = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0)

/** La ventana de más arriba, si hay alguna abierta */
export const topDialog = (): HTMLElement | null => {
  const all = document.querySelectorAll<HTMLElement>('.modal-backdrop')
  return all[all.length - 1] ?? null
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
  return ref
}
