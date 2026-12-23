// Perfil público de un jugador: lo que cualquiera puede ver desde el ranking o una sala. Lo arman igual el Worker (con el
// guardado de la cuenta) y el juego (el propio, con lo de este navegador). Solo cifras de juego: nunca correo, monedas que
// tiene, compras ni configuración. Sin dependencias del juego.
import { ROOM_MAPS } from './room'
import type { RankingMode } from './ranking'

/** Partidas que se recuerdan */
export const HISTORY_MAX = 20

/** Una partida terminada */
export interface RunRecord {
  /** Cuándo terminó (ms desde 1970) */
  at: number
  map: string
  mode: RankingMode
  character: string
  time: number
  level: number
  kills: number
  damage: number
  coins: number
  /** Salió antes de morir */
  quit?: boolean
}

export interface PublicProfile {
  name: string | null
  /** Última vez que guardó algo (ms), o null si es el propio */
  seen: number | null
  /** Segundos jugados, con todos los personajes */
  time: number
  runs: number
  groupRuns: number
  kills: number
  bosses: number
  damage: number
  coins: number
  revives: number
  bestLevel: number
  bestKills: number
  bestDamage: number
  evolutions: string[]
  /** Personajes jugados, del más usado al menos (con sus segundos) */
  characters: { id: string; time: number }[]
  weapon: string | null
  /** Id → cuándo lo ganó */
  achievements: Record<string, number>
  /** Mejor tiempo por mapa y modo */
  bests: Record<string, Partial<Record<RankingMode, number>>>
  history: RunRecord[]
}

type Loose = Record<string, unknown>
const obj = (v: unknown): Loose => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : {})
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const word = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 32) : '')

export function cleanRun(value: unknown): RunRecord | null {
  const r = obj(value)
  if (!word(r.map) || !word(r.character) || !num(r.at)) return null
  return {
    at: num(r.at), map: word(r.map), mode: r.mode === 'grupo' ? 'grupo' : 'solo', character: word(r.character), time: num(r.time),
    level: num(r.level), kills: num(r.kills), damage: num(r.damage), coins: num(r.coins), ...(r.quit ? { quit: true } : {}),
  }
}

/** Arma el perfil con el progreso guardado (tal cual, sin confiar en su forma) y cómo leer el mejor tiempo de un mapa y modo */
export function profileOf(saved: unknown, best: (map: string, mode: RankingMode) => number, name: string | null, seen: number | null): PublicProfile {
  const p = obj(saved)
  const st = obj(p.stats)
  const kinds = obj(st.killsByKind)
  const top = (list: Loose) => Object.entries(list).map(([id, v]) => ({ id: word(id), v: num(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const characters = Object.entries(obj(p.characterStats)).map(([id, s]) => ({ id: word(id), time: num(obj(s).time) })).filter((c) => c.time > 0).sort((a, b) => b.time - a.time)
  const bests: PublicProfile['bests'] = {}
  for (const { id } of ROOM_MAPS) {
    const solo = num(best(id, 'solo'))
    const grupo = num(best(id, 'grupo'))
    bests[id] = { ...(solo ? { solo } : {}), ...(grupo ? { grupo } : {}) }
  }
  return {
    name,
    seen,
    time: characters.reduce((sum, c) => sum + c.time, 0),
    runs: num(st.runs),
    groupRuns: num(st.groupGames),
    kills: num(st.killsTotal),
    bosses: num(kinds.sepulturero) + num(kinds.rey) + num(kinds.arbol) + num(kinds.llorona),
    damage: num(st.damageTotal),
    coins: num(st.coinsTotal),
    revives: num(st.revives),
    bestLevel: num(st.bestLevel),
    bestKills: num(st.bestKills),
    bestDamage: num(st.bestDamage),
    evolutions: Array.isArray(st.evolutions) ? st.evolutions.map(word).filter(Boolean).slice(0, 60) : [],
    characters: characters.slice(0, 30),
    // Las cuentas de antes no tienen el total por arma: se usa el mejor daño de una partida
    weapon: (top(obj(st.weaponDamageTotal))[0] ?? top(obj(st.damageByWeapon))[0])?.id ?? null,
    achievements: Object.fromEntries(Object.entries(obj(p.achievements)).map(([id, at]) => [word(id), num(at)]).slice(0, 300)),
    bests,
    history: (Array.isArray(p.history) ? p.history : []).slice(0, HISTORY_MAX).map(cleanRun).filter((r) => r !== null),
  }
}

/** Referencia pública de una cuenta: con ella se pide su perfil sin mostrar su id */
export async function profileRef(id: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`perfil:${id}`))
  return Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}
