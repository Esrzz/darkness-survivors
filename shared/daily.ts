// Desafío del día: el mismo mapa, personaje y suerte para todos, con su propio ranking (lo comparten el Worker y el juego).
// Sale de la fecha, así que no hace falta guardarlo en ningún lado. Sin dependencias del juego.
import { DEMO_MAP } from './full'
import { ROOM_MAPS, type RoomMapId } from './room'

/** El día cambia a la medianoche de Argentina */
const OFFSET = 3 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000
export const dayOf = (now = Date.now()): string => new Date(now - OFFSET).toISOString().slice(0, 10)
/** Lo que falta para que cambie el día (ms) */
export const dayLeft = (now = Date.now()): number => DAY - ((now - OFFSET) % DAY)

/** Personajes que pueden tocar (al agregar uno, va al final) */
const CHARACTERS = ['kirian', 'luna', 'miles', 'aaron', 'olgrim', 'eldric', 'lilith', 'charlotte', 'vorgath', 'solanne', 'selene', 'gareth', 'cuervo', 'criatura', 'manatitood']
/** Desde qué día puede tocar cada personaje agregado después (los días anteriores no cambian de personaje) */
const CHARACTER_SINCE: Record<string, string> = { manatitood: '2026-12-25' }
/** Desde qué día puede tocar cada mapa agregado después (los días anteriores no cambian de mapa) */
const MAP_SINCE: Partial<Record<RoomMapId, string>> = { bosque: '2026-12-24', pantano: '2026-12-26' }
/** Con qué se juega en la demo */
export const DEMO_CHARACTER = CHARACTERS[0]

export interface Daily {
  day: string
  map: RoomMapId
  character: string
  /** De dónde sale la suerte de la partida */
  seed: number
  /** Con qué nombre va su ranking (y el récord propio) */
  board: string
  /** Se puede jugar en la demo */
  free: boolean
}

/** Número al azar pero siempre el mismo para el mismo texto */
export function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}

/** Azar repetible (mulberry32). `state()` dice por dónde va: con ese número como semilla, sigue igual */
export function seeded(seed: number): (() => number) & { state: () => number } {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, { state: () => a })
}

export function dailyOf(day = dayOf()): Daily {
  // Los domingos toca lo de la demo, para que lo pueda jugar cualquiera
  const free = new Date(`${day}T12:00:00Z`).getUTCDay() === 0
  const maps = ROOM_MAPS.filter((m) => day >= (MAP_SINCE[m.id] ?? ''))
  const map = free ? DEMO_MAP : maps[hash(`mapa ${day}`) % maps.length].id
  const characters = CHARACTERS.filter((id) => day >= (CHARACTER_SINCE[id] ?? ''))
  const character = free ? DEMO_CHARACTER : characters[hash(`personaje ${day}`) % characters.length]
  return { day, map, character, seed: hash(`suerte ${day}`), board: `dia-${day}`, free: map === DEMO_MAP && character === DEMO_CHARACTER }
}

/** El desafío al que pertenece un ranking, o null si no es de uno */
export function dailyBoard(board: unknown): Daily | null {
  const day = typeof board === 'string' ? board.match(/^dia-(\d{4}-\d{2}-\d{2})$/)?.[1] : undefined
  return day && Number.isFinite(Date.parse(day)) ? dailyOf(day) : null
}
