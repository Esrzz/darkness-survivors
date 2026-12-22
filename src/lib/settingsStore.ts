/**
 * Configuración actual, guardada en este navegador (no hay servidor). Se usa desde React con useSettings() y, cuando
 * haya juego, desde su bucle con getSettings(). Por ahora ninguna opción se aplica a nada.
 */
import { useSyncExternalStore } from 'react'
import { cloneSettings, DEFAULT_SETTINGS, sanitizeSettings } from './settings'
import type { Settings } from './settings'

const KEY = 'ds-settings'

function readLocal(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? sanitizeSettings(JSON.parse(raw)) : cloneSettings(DEFAULT_SETTINGS)
  } catch {
    return cloneSettings(DEFAULT_SETTINGS)
  }
}

let current: Settings = readLocal()
const listeners = new Set<() => void>()

/** El mouse elegido se aplica a toda la página con `data-cursor` en <html> (los dibujos están en styles.css) */
function applyCursor() {
  document.documentElement.dataset.cursor = current.other.cursor
  // Tamaño de los textos (styles.css multiplica cada uno por --fs)
  document.documentElement.style.setProperty('--fs', String(current.other.textSize / 100))
}
applyCursor()

function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* sin almacenamiento: los cambios duran hasta cerrar la pestaña */
  }
}

export const getSettings = (): Settings => current
export function subscribeSettings(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
export const useSettings = (): Settings => useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULT_SETTINGS)

/** Cambia la configuración (se valida) y la guarda. */
export function updateSettings(change: (draft: Settings) => void) {
  const draft = cloneSettings(current)
  change(draft)
  current = sanitizeSettings(draft)
  saveLocal()
  applyCursor()
  listeners.forEach((l) => l())
}

export const resetSettings = (part: keyof Settings) =>
  updateSettings((d) => {
    ;(d as unknown as Record<string, unknown>)[part] = cloneSettings(DEFAULT_SETTINGS)[part]
  })
