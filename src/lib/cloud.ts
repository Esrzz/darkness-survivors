/**
 * Guardado en el servidor: todo lo que el juego guarda en el navegador para una cuenta (progreso, oro, tienda, colores,
 * logros, récords, personaje y configuración) se sube unos segundos después de cada cambio. Al entrar desde otra
 * computadora, se baja lo del servidor y la página se vuelve a cargar con eso. Los invitados no se guardan.
 */
import { PROFILES_KEY } from './settingProfiles'
import { SAVE_MAX, type SaveData } from '../../shared/account'

/** Se resuelve cuando lo del servidor ya se bajó (lo que manda el desarrollador espera a eso: si no, se pisaría) */
let settled: Promise<void> = Promise.resolve()
export const cloudSettled = () => settled

/** Cada cuánto se mira si cambió algo para subirlo */
const CHECK_EVERY = 4000
const ID = '{id}'
const syncKey = (id: string) => `ds-sync:${id}`

interface SyncState {
  /** Versión del servidor con la que coincide este navegador */
  version: number
  /** Lo último que se subió o bajó */
  last: string
}

/** Claves de la cuenta: las que llevan su id, más la configuración y sus perfiles */
const keysFor = (id: string) => Object.keys(localStorage).filter((k) => (k.includes(id) && !k.startsWith('ds-sync:')) || k === 'ds-settings' || k === PROFILES_KEY)

/** Lo de la cuenta en este navegador, con el id reemplazado (así no depende de él) */
function snapshot(id: string): string {
  const keys: SaveData['keys'] = {}
  for (const k of keysFor(id).sort()) keys[k.replaceAll(id, ID)] = localStorage.getItem(k) ?? ''
  return JSON.stringify({ keys } satisfies SaveData)
}

function restore(id: string, data: string): void {
  const { keys } = JSON.parse(data) as SaveData
  for (const k of keysFor(id)) localStorage.removeItem(k)
  for (const [k, v] of Object.entries(keys ?? {})) if (typeof v === 'string') localStorage.setItem(k.replaceAll(ID, id), v)
}

function readSync(id: string): SyncState {
  try {
    const s = JSON.parse(localStorage.getItem(syncKey(id)) ?? 'null') as SyncState | null
    return s && Number.isInteger(s.version) && typeof s.last === 'string' ? s : { version: -1, last: '' }
  } catch {
    return { version: -1, last: '' }
  }
}
const writeSync = (id: string, s: SyncState) => localStorage.setItem(syncKey(id), JSON.stringify(s))

/**
 * Mantiene la cuenta guardada en el servidor mientras está abierta. `busy`: si se está jugando (no se recarga la página
 * en plena partida); `onLost`: la sesión ya no vale. Devuelve cómo pararlo.
 */
export function startCloud(id: string, token: string, busy: () => boolean, onLost: () => void): () => void {
  let stopped = false
  let timer = 0
  let pending: string | null = null
  const auth = { Authorization: `Bearer ${token}` }

  const adopt = (data: string, version: number) => {
    if (busy()) {
      pending = data
      return
    }
    restore(id, data)
    writeSync(id, { version, last: snapshot(id) })
    // Todo el juego lee lo guardado al empezar: se recarga con lo de la cuenta
    location.reload()
  }

  const push = async (data: string, base: number) => {
    if (data.length > SAVE_MAX) return
    const res = await fetch('/api/save', { method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ data, version: base }) })
    if (res.status === 401) return onLost()
    if (!res.ok) return
    const r = (await res.json()) as { saved: boolean; data: string | null; version: number }
    if (r.saved) writeSync(id, { version: r.version, last: data })
    // Otro dispositivo guardó antes: vale lo del servidor
    else if (r.data !== null) adopt(r.data, r.version)
  }

  const check = async () => {
    if (stopped) return
    try {
      if (pending && !busy()) return adopt(pending, readSync(id).version)
      const now = snapshot(id)
      const sync = readSync(id)
      if (now !== sync.last && sync.version >= 0) await push(now, sync.version)
    } catch {
      /* sin conexión: se intenta de nuevo en un rato */
    } finally {
      if (!stopped) timer = window.setTimeout(check, CHECK_EVERY)
    }
  }

  let settle = () => {}
  settled = new Promise((resolve) => (settle = resolve))

  const start = async () => {
    try {
      const res = await fetch('/api/save', { headers: auth })
      if (res.status === 401) return onLost()
      if (!res.ok) throw new Error(String(res.status))
      const server = (await res.json()) as { data: string | null; version: number }
      if (stopped) return
      const sync = readSync(id)
      const now = snapshot(id)
      if (server.data === null) await push(now, 0)
      else if (server.version === sync.version) {
        if (now !== sync.last) await push(now, server.version)
      } else if (server.data !== now) return adopt(server.data, server.version)
      else writeSync(id, { version: server.version, last: now })
      settle()
    } catch {
      settle()
      /* sin conexión: se vuelve a probar al rato */
      if (!stopped) timer = window.setTimeout(start, CHECK_EVERY * 4)
      return
    }
    if (!stopped) timer = window.setTimeout(check, CHECK_EVERY)
  }
  void start()

  return () => {
    stopped = true
    settle()
    window.clearTimeout(timer)
  }
}
