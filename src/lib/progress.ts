/**
 * Progreso de la cuenta en este navegador (no hay servidor): colores desbloqueados de cada personaje y enemigos
 * descubiertos para el Bestiario, logros ganados y las cifras que miran (ver `achievements.ts`).
 */
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import type { EnemyKind } from '../game/engine'
import type { WeaponId } from '../game/weapons'
import { WEAPONS } from '../game/upgrades'
import { COLORS } from './color'

/** Lo que lleva hecho cada personaje, sumando sus partidas (para las tareas de los colores) */
export interface CharacterStats {
  kills: number
  /** Niveles subidos */
  levels: number
  /** Vida curada (Colmillo, regeneración, manzanas, Amuleto) */
  healed: number
  /** Daño hecho con críticos */
  crit: number
  /** Segundos jugados */
  time: number
  apples: number
  chests: number
  ghosts: number
}
export const emptyCharacterStats = (): CharacterStats => ({ kills: 0, levels: 0, healed: 0, crit: 0, time: 0, apples: 0, chests: 0, ghosts: 0 })

/**
 * Tarea de cada color: una cifra del personaje que hay que llevar hasta `goal`. Cada partida suma como mucho un tercio de
 * la meta (`RUN_SHARE`), así que hacen falta al menos 3 partidas. El color con el que empieza cada personaje ya lo tiene.
 */
export const COLOR_TASKS: Record<string, { stat: keyof CharacterStats; goal: number; text: string; unit?: 'time' }> = {
  rojo: { stat: 'kills', goal: 30000, text: 'Matá 30.000 enemigos' },
  dorado: { stat: 'levels', goal: 300, text: 'Subí 300 niveles' },
  verde: { stat: 'healed', goal: 6000, text: 'Curate 6.000 de vida' },
  naranja: { stat: 'crit', goal: 300000, text: 'Hacé 300.000 de daño crítico' },
  violeta: { stat: 'time', goal: 90 * 60, text: 'Sobreviví 90 minutos', unit: 'time' },
  rosa: { stat: 'apples', goal: 30, text: 'Comé 30 manzanas' },
  plateado: { stat: 'chests', goal: 18, text: 'Abrí 18 signos de pregunta' },
  negro: { stat: 'ghosts', goal: 5000, text: 'Matá 5.000 fantasmas' },
}
/** Lo más que suma una sola partida a cada tarea, en parte de la meta */
export const RUN_SHARE = 1 / 3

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
  /** Lo hecho con cada personaje para las tareas de los colores (cada partida, recortada a `RUN_SHARE` de cada meta) */
  characterStats: Record<string, CharacterStats>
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
  /** Colores desbloqueados con tareas, en total y del personaje que más tiene (sin contar los de entrada) */
  colorsUnlocked: number
  bestCharacterColors: number
}

const emptyStats = (): AchievementStats => ({ bestTime: 0, killsTotal: 0, bestKills: 0, bestLevel: 0, weaponMax: 0, bestWeapons: 0, characters: [], groupGames: 0, revives: 0, bestGroupTime: 0, colorsUnlocked: 0, bestCharacterColors: 0 })

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost']
const key = (accountId: string) => `ds-progress:${accountId}`
const listeners = new Set<() => void>()

export function readProgress(accountId: string): Progress {
  const progress: Progress = { colors: {}, bestiary: [], weapons: [], achievements: {}, stats: emptyStats(), characterStats: {} }
  try {
    const data = JSON.parse(localStorage.getItem(key(accountId)) ?? '{}') as Partial<Progress>
    if (data.colors && typeof data.colors === 'object') {
      for (const [character, list] of Object.entries(data.colors)) {
        if (Array.isArray(list)) progress.colors[character] = list.filter((id) => COLORS.some((c) => c.id === id))
      }
    }
    if (data.characterStats && typeof data.characterStats === 'object') {
      for (const [character, saved] of Object.entries(data.characterStats)) {
        if (!CHARACTERS.some((c) => c.id === character) || !saved || typeof saved !== 'object') continue
        const stats = emptyCharacterStats()
        for (const k of Object.keys(stats) as (keyof CharacterStats)[]) if (Number.isFinite(saved[k])) stats[k] = Math.max(0, Number(saved[k]))
        progress.characterStats[character] = stats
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

/** Lo que suma una partida a las cifras del personaje: cada tarea, recortada a `RUN_SHARE` de su meta */
export function addRun(saved: CharacterStats | undefined, run: CharacterStats): CharacterStats {
  const total = { ...(saved ?? emptyCharacterStats()) }
  for (const k of Object.keys(total) as (keyof CharacterStats)[]) {
    const task = Object.values(COLOR_TASKS).find((t) => t.stat === k)
    total[k] += task ? Math.min(run[k], task.goal * RUN_SHARE) : run[k]
  }
  return total
}

/**
 * Desbloquea los colores del personaje cuyas tareas ya se cumplen con `stats` (lo guardado más, si hay, la partida en
 * curso). Devuelve los ids nuevos. No guarda: lo hace quien llama.
 */
export function unlockColors(progress: Progress, characterId: string, stats: CharacterStats): string[] {
  const base = defaultColorOf(characterId)
  const owned = new Set(progress.colors[characterId] ?? [])
  const gained: string[] = []
  for (const color of COLORS) {
    const task = COLOR_TASKS[color.id]
    if (color.id === base || owned.has(color.id) || !task || stats[task.stat] < task.goal) continue
    owned.add(color.id)
    gained.push(color.id)
  }
  if (gained.length) progress.colors[characterId] = COLORS.filter((c) => owned.has(c.id)).map((c) => c.id)
  return gained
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
