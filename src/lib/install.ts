// Instalar el juego como app: Chrome y Edge lo ofrecen con un evento (hay que guardarlo apenas llega); en el iPhone se hace a
// mano desde Compartir.
import { useSyncExternalStore } from 'react'
import { canDownload, inApp } from './desktop'

interface InstallEvent extends Event {
  prompt: () => Promise<unknown>
}
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

export function installApp(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    offer = event as InstallEvent
    tell()
  })
  window.addEventListener('appinstalled', () => {
    offer = null
    tell()
  })
}

export const installed = () => inApp || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true
/** (el iPad se presenta como una Mac, pero con pantalla táctil) */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Cómo se puede instalar acá: la aplicación de Windows, con el aviso del navegador, a mano (iPhone), o nada (ya está instalado o no se puede) */
const how = (): 'windows' | 'prompt' | 'apple' | null => (canDownload ? 'windows' : installed() ? null : offer ? 'prompt' : isApple() ? 'apple' : null)
export const useInstall = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => void listeners.delete(cb)
  }, how)

export function askInstall(): void {
  const event = offer
  offer = null
  void event?.prompt().catch(() => undefined).finally(tell)
}
