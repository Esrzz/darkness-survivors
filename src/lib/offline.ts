// Jugar sin conexión: registra sw.js (ver tools/sw.js). En el navegador se guarda lo que se va usando; con el juego instalado
// se baja todo, salvo con datos móviles o ahorro de datos, que se baja solo lo liviano.
import { useSyncExternalStore } from 'react'

export const useOnline = (): boolean =>
  useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb)
      window.addEventListener('offline', cb)
      return () => {
        window.removeEventListener('online', cb)
        window.removeEventListener('offline', cb)
      }
    },
    () => navigator.onLine,
  )

/** Espera a que el juego termine de cargar para no competir con él */
const FILL_AFTER = 15_000

export function installOffline(installed: () => boolean): void {
  if (!import.meta.env.PROD || !navigator.serviceWorker) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    window.setTimeout(() => {
      if (!installed()) return
      const link = (navigator as { connection?: { type?: string; saveData?: boolean } }).connection
      void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ t: 'guardar', all: link?.type !== 'cellular' && !link?.saveData }))
    }, FILL_AFTER)
  })
}
