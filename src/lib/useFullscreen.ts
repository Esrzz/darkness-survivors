import { useCallback, useEffect, useState } from 'react'
import { inApp, onAppScreen, toggleAppScreen } from './desktop'

/** En la aplicación de Windows la pantalla completa es de la ventana (así Esc no la saca) */
let appScreen = false
onAppScreen((on) => (appScreen = on))

/** Pantalla completa del navegador. `supported` es false donde no existe la API. */
export function useFullscreen() {
  const [on, setOn] = useState(() => (inApp ? appScreen : !!document.fullscreenElement))
  const supported = typeof document.documentElement.requestFullscreen === 'function'

  useEffect(() => {
    if (inApp) return onAppScreen(setOn)
    const h = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', h)
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])

  const toggle = useCallback(async () => {
    if (inApp) return toggleAppScreen()
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      /* el navegador la rechazó (hay que pedirla desde un clic) */
    }
  }, [])

  return { on, supported, toggle }
}
