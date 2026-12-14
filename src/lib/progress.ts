/**
 * Progreso de la cuenta en este navegador (no hay servidor): colores desbloqueados de cada personaje y enemigos
 * descubiertos para el Bestiario, logros ganados y las cifras que miran (ver `achievements.ts`).
 */
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import type { EnemyKind } from '../game/engine'
import type { WeaponId } from '../game/weapons'
import { WEAPONS } from '../game/upgrades'
import { COLORS } from './color'

/** Nivel de partida que hay que alcanzar con un personaje para desbloquearle un color nuevo */
export const COLOR_UNLOCK_LEVEL = 50

export interface Progress {
  /** Colores desbloqueados de cada personaje (el color por defecto siempre lo está) */
  colors: Record<string, string[]>
  /** Enemigos que ya aparecieron alguna vez */
  bestiary: EnemyKind[]
  /** Armas que tuvo alguna vez (las evoluciones, desde que se consiguieron) */
  weapons: WeaponId[]
  /** Logros ganados: id → cuándo (ms desde 1970) */
  achievements: Record<string, number>
  /** Cifras acumuladas de las partidas (sin las de prueba) */
  stats: AchievementStats
}

/** Lo que miran los logros: mejores marcas de una partida, sumas de todas y cosas que pasaron alguna vez */
export interface AchievementStats {
  /** Segundos de la partida más larga */
  bestTime: number
  killsTotal: number
  bestKills: number
  bestLevel: number
  /** 1 si alguna vez un arma llegó a su nivel máximo */
  weaponMax: number
  /** Más armas tenidas a la vez */
  bestWeapons: number
  /** Personajes con los que jugó */
  characters: string[]
  groupGames: number
  /** Compañeros que revivió */
  revives: number
  /** Segundos de la partida en grupo más larga */
  bestGroupTime: number
}

const emptyStats = (): AchievementStats => ({ bestTime: 0, killsTotal: 0, bestKills: 0, bestLevel: 0, weaponMax: 0, bestWeapons: 0, characters: [], groupGames: 0, revives: 0, bestGroupTime: 0 })

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost']
const key = (accountId: string) => `ds-progress:${accountId}`
const listeners = new Set<() => void>()

export function readProgress(accountId: string): Progress {
  const progress: Progress = { colors: {}, bestiary: [], weapons: [], achievements: {}, stats: emptyStats() }
  try {
    const data = JSON.parse(localStorage.getItem(key(accountId)) ?? '{}') as Partial<Progress>
    if (data.colors && typeof data.colors === 'object') {
      for (const [character, list] of Object.entries(data.colors)) {
        if (Array.isArray(list)) progress.colors[character] = list.filter((id) => COLORS.some((c) => c.id === id))
      }
    }
    if (Array.isArray(data.weapons)) progress.weapons = data.weapons.filter((id): id is WeaponId => id in WEAPONS)
    if (Array.isArray(data.bestiary)) progress.bestiary = data.bestiary.filter((k): k is EnemyKind => KINDS.includes(k))
    if (data.achievements && typeof data.achievements === 'object') {
      for (const [id, at] of Object.entries(data.achievements)) if (Number.isFinite(at)) progress.achievements[id] = Number(at)
    }
    if (data.stats && typeof data.stats === 'object') {
      const st = data.stats as Partial<AchievementStats>
      for (const k of Object.keys(progress.stats) as (keyof AchievementStats)[]) {
        if (k === 'characters') progress.stats.characters = Array.isArray(st.characters) ? st.characters.filter((c) => CHARACTERS.some((x) => x.id === c)) : []
        else if (Number.isFinite(st[k])) progress.stats[k] = Math.max(0, Number(st[k]))
      }
    }
  } catch {
    /* guardado roto o sin almacenamiento: se empieza de cero */
  }
  return progress
}

export function saveProgress(accountId: string, progress: Progress) {
  try {
    localStorage.setItem(key(accountId), JSON.stringify(progress))
  } catch {
    /* sin almacenamiento: dura hasta cerrar la pestaña */
  }
  listeners.forEach((listener) => listener())
}

/** Avisa cuando cambia el progreso (para refrescar menús abiertos). */
export function onProgress(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Colores que el personaje tiene desbloqueados, en el orden de `COLORS`. */
export function unlockedColors(accountId: string, characterId: string): string[] {
  const owned = new Set([defaultColorOf(characterId), ...(readProgress(accountId).colors[characterId] ?? [])])
  return COLORS.filter((c) => owned.has(c.id)).map((c) => c.id)
}

/** Desbloquea el siguiente color del personaje (en el orden de `COLORS`). Devuelve su id, o null si ya tenía todos. */
export function unlockNextColor(accountId: string, characterId: string): string | null {
  if (!CHARACTERS.some((c) => c.id === characterId)) return null
  const owned = unlockedColors(accountId, characterId)
  const next = COLORS.find((c) => !owned.includes(c.id))
  if (!next) return null
  const progress = readProgress(accountId)
  progress.colors[characterId] = [...(progress.colors[characterId] ?? []), next.id]
  saveProgress(accountId, progress)
  return next.id
}

/** Suma al Bestiario los enemigos vistos; devuelve true si había alguno nuevo. */
export function discoverEnemies(accountId: string, kinds: Iterable<EnemyKind>): boolean {
  const progress = readProgress(accountId)
  const known = new Set(progress.bestiary)
  let added = false
  for (const kind of kinds) {
    if (!known.has(kind) && KINDS.includes(kind)) {
      known.add(kind)
      added = true
    }
  }
  if (!added) return false
  progress.bestiary = KINDS.filter((k) => known.has(k))
  saveProgress(accountId, progress)
  return true
}

/** Suma a Desbloqueados las armas que tiene ahora; devuelve true si había alguna nueva. */
export function discoverWeapons(accountId: string, ids: Iterable<WeaponId>): boolean {
  const progress = readProgress(accountId)
  const known = new Set(progress.weapons)
  let added = false
  for (const id of ids) {
    if (!known.has(id) && id in WEAPONS) {
      known.add(id)
      added = true
    }
  }
  if (!added) return false
  progress.weapons = [...known]
  saveProgress(accountId, progress)
  return true
}
