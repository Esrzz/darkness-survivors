// Seguir la partida: jugando solo, además de lo ganado (ver runSave.ts) se guarda la partida entera, para volver a ella si se
// cierra el juego. Hay una sola por navegador: al empezar otra, la anterior se cobra como cualquier partida cortada.
import type { Game } from '../game/engine'
import type { MapId } from '../game/maps'
import { clearRun } from './runSave'

/** No lleva el id de la cuenta en la clave: así no viaja al servidor (ver cloud.ts) */
const KEY = 'ds-live'
/** Se sube cuando una partida guardada con la versión anterior ya no se puede seguir (entonces solo se cobra) */
const FORMAT = 1

/** Lo de la pantalla de juego que no está en el motor */
export interface LiveExtra {
  history: { times: number[]; series: Record<string, number[]> }
  achievements: string[]
}
export interface LiveRun extends LiveExtra {
  format: number
  account: string
  /** Con qué nombre está anotado lo ganado (ver runSave.ts) */
  key: string
  character: string
  color: string
  map: MapId
  clock: number
  level: number
  /** Desafío del día: cuál, y por dónde iba su suerte */
  day?: string
  luck?: number
  /** La partida, empaquetada */
  game: unknown[]
}

// ---- Empaquetado: cada objeto va una sola vez en una lista y se nombra por su lugar (`[n]`). Así vuelven bien las
// referencias (un golpe que recuerda a qué enemigos tocó), los Map, los Set y los infinitos, que JSON no guarda.
type Packed = number | string | boolean | null | [number] | { v: 'i' | '-i' | 'n' | 'u' }

export function pack(root: object, skip: (key: string, value: unknown) => boolean): unknown[] {
  const list: unknown[] = []
  const places = new Map<object, number>()
  const queue: [object, number][] = []
  const put = (value: unknown): Packed => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : { v: Number.isNaN(value) ? 'n' : value > 0 ? 'i' : '-i' }
    if (value === undefined || typeof value === 'function') return { v: 'u' }
    if (typeof value !== 'object' || value === null) return value as string | boolean | null
    let place = places.get(value)
    if (place === undefined) {
      place = list.length
      places.set(value, place)
      list.push(null)
      queue.push([value, place])
    }
    return [place]
  }
  put(root)
  for (let i = 0; i < queue.length; i++) {
    const [value, place] = queue[i]
    if (Array.isArray(value)) list[place] = { a: value.map(put) }
    else if (value instanceof Map) list[place] = { m: [...value].map(([k, v]) => [put(k), put(v)]) }
    else if (value instanceof Set) list[place] = { s: [...value].map(put) }
    else {
      const o: Record<string, Packed> = {}
      for (const [k, v] of Object.entries(value)) if (v !== undefined && !(i === 0 && skip(k, v))) o[k] = put(v)
      list[place] = { o }
    }
  }
  return list
}

export function unpack(list: unknown[]): unknown {
  type Entry = { a?: Packed[]; m?: [Packed, Packed][]; s?: Packed[]; o?: Record<string, Packed> }
  const entries = list as Entry[]
  const made: unknown[] = entries.map((e) => (e.a ? [] : e.m ? new Map() : e.s ? new Set() : {}))
  const get = (p: Packed): unknown => (Array.isArray(p) ? made[p[0]] : p !== null && typeof p === 'object' ? { i: Infinity, '-i': -Infinity, n: NaN, u: undefined }[p.v] : p)
  entries.forEach((e, i) => {
    const target = made[i]
    if (e.a) for (const x of e.a) (target as unknown[]).push(get(x))
    else if (e.m) for (const [k, v] of e.m) (target as Map<unknown, unknown>).set(get(k), get(v))
    else if (e.s) for (const x of e.s) (target as Set<unknown>).add(get(x))
    else for (const [k, v] of Object.entries(e.o ?? {})) (target as Record<string, unknown>)[k] = get(v)
  })
  return made[0]
}

/** Lo que no hace falta guardar: la suerte (es una función) y lo que se ve un instante */
const FLEETING = ['rng', 'dying', 'hits', 'sounds']

export function saveLive(run: Omit<LiveRun, 'format' | 'game' | 'clock' | 'level'>, game: Game): void {
  try {
    const data: LiveRun = { ...run, format: FORMAT, clock: game.clock, level: game.player.level, game: pack(game, (key) => FLEETING.includes(key)) }
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    // No entra (o no hay almacenamiento): mejor nada que una partida vieja
    clearLive()
  }
}

export function readLive(account: string): LiveRun | null {
  try {
    const run = JSON.parse(localStorage.getItem(KEY) ?? 'null') as LiveRun | null
    return run && run.format === FORMAT && run.account === account && Array.isArray(run.game) ? run : null
  } catch {
    return null
  }
}

/** Con `key`, solo si es esa partida */
export function clearLive(key?: string): void {
  try {
    if (key && (JSON.parse(localStorage.getItem(KEY) ?? 'null') as LiveRun | null)?.key !== key) return
    localStorage.removeItem(KEY)
  } catch {
    /* sin almacenamiento */
  }
}

/** Deja la partida nueva `game` como estaba la guardada. Lo que la guardada no tenga (es de una versión anterior) queda como en una nueva */
export function restoreLive(game: Game, run: LiveRun): boolean {
  try {
    const old = unpack(run.game) as Game
    if (!old.players?.length || !old.player || !Number.isFinite(old.clock)) return false
    const fresh = game.player
    for (const p of old.players) {
      const missing = Object.entries(fresh).filter(([k]) => !(k in p))
      Object.assign(p, Object.fromEntries(missing), { input: { dx: 0, dy: 0 }, target: null, sounds: [] })
    }
    Object.assign(game, old, { sounds: [], hits: [], dying: [] })
    return true
  } catch {
    clearLive(run.key)
    clearRun(run.key)
    return false
  }
}
