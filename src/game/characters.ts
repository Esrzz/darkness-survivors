import type { WeaponId } from './weapons'
import type { PassiveId } from './upgrades'

/**
 * Lo que distingue a cada personaje en la partida (el arte vive en `sprite.ts`): con qué arma empieza, sus
 * estadísticas base y lo que gana cada vez que sube de nivel. Más adelante se le sumarán pasivas propias.
 *   (`null`: sin arma propia; empieza con un Kunai o un Sigilo sagrado, al azar).
 * - `health`: vida máxima que suma a la base.
 * - `speed`: multiplica la velocidad de movimiento.
 * - `attackSpeed`: velocidad de ataque con la que empieza (ver `attackSpeedAt`).
 * - `growth`: lo que suma por cada nivel después del primero (ver `CharacterGrowth`).
 * - `passive`: pasiva con la que empieza la partida, en nivel 1 (ocupa un casillero como cualquier otra).
 */
export interface CharacterStats {
  weapon: WeaponId | null
  health: number
  speed: number
  attackSpeed: number
  growth: CharacterGrowth
  passive?: PassiveId
  /** Lleva su propia tienda de pasivas: la abre cuando quiera y sin el límite de la Criatura del castillo (ver merchant.ts) */
  stall?: boolean
  /** Cada tanto toma una cerveza (ver `BEER`) */
  beer?: boolean
  /** Voz al recibir daño */
  voice: 'hombre' | 'mujer'
}

/**
 * Crecimiento por nivel (se suma una vez por cada nivel por encima del 1):
 * - `health`: puntos de vida máxima (y cura lo mismo al subir).
 * - `crit`: probabilidad de crítico (0.01 = 1 %); un crítico pega el doble.
 * - `shot`: velocidad de proyectiles (0.015 = 1,5 %).
 * - `area`: tamaño de los hechizos (0.01 = 1 %).
 * - `knock`: empuje de las armas (0.02 = 2 %).
 * - `haste`: velocidad de ataque que suma (0.01 = 1 %, ver `attackSpeedAt`).
 * - `speed`: velocidad de movimiento (0.005 = 0,5 %), sin tope.
 * - `damage`: daño de todas las armas (0.01 = 1 %), sumado al del Guantelete.
 * - `critDamage`: lo que suma al multiplicador de los críticos (que es ×2), hasta `CRIT_DAMAGE_CAP`.
 * - `ritual`: cuánto se acorta la espera del Pentagrama y la Profecía sangrienta (0.01 = 1 %), con tope `RITUAL_CAP`.
 * - `burn`: segundos que suma a las quemaduras del Sol y del Eclipse (que duran 2), hasta `BURN_CAP`. Tenerlo hace que el Sol queme.
 * - `moons`: orbes que suma a la Luna y al Eclipse, uno cada `MOON_LEVELS` niveles, hasta `moons` en total.
 */
export interface CharacterGrowth {
  /** Segundos menos de espera entre cervezas (ver `beerPeriod`) */
  thirst?: number
  /** Cuánto menos zigzaguea borracho (Manatitood): 1 es nada; los controles siguen al revés */
  steady?: number
  health?: number
  crit?: number
  shot?: number
  area?: number
  knock?: number
  haste?: number
  speed?: number
  damage?: number
  critDamage?: number
  ritual?: number
  burn?: number
  moons?: number
}

/** Tope de `critDamage`: con la Garra de cuervo al máximo (×4), un crítico pega ×10 (con 0,15 por nivel, en el nivel 41) */
export const CRIT_DAMAGE_CAP = 6
/** Tope de `burn`: con los 2 s de la quemadura, 10 s en total */
export const BURN_CAP = 8
/** Cada cuántos niveles sale un orbe más por `moons` (niveles 20, 40 y 60) */
export const MOON_LEVELS = 20

/**
 * Tope de `ritual`: con el Reloj de arena al máximo la Profecía sangrienta espera 12 s, que van bajando con cada nivel de
 * Vorgath hasta quedar en 7 s (nivel 43).
 */
export const RITUAL_CAP = 5 / 12

/**
 * Cerveza de Manatitood: toma una cada `every` segundos (menos lo que se acorta por nivel, ver `beerPeriod`). Mientras la toma (`drink` segundos) no camina ni recibe
 * daño; después, por `time` segundos, pega `damage` veces más y camina al revés y torcido (cada
 * vez menos torcido: a nivel 51, derecho).
 */
export const BEER = { every: 90, drink: 1.8, time: 15, damage: 10, rest: 10 }
/**
 * Segundos entre el comienzo de una cerveza y el de la siguiente. Solo se acorta la parte sobria, que nunca baja de
 * `rest` segundos (desde el nivel 128).
 */
export const beerPeriod = (characterId: string, level: number): number => {
  const busy = BEER.drink + BEER.time
  return busy + Math.max(BEER.rest, BEER.every - busy - growthAt(characterId, level).thirst)
}

export const CHARACTER_STATS: Record<string, CharacterStats> = {
  kirian: { weapon: 'tajo', health: 20, speed: 1, attackSpeed: 1, growth: { health: 2 }, voice: 'hombre' },
  luna: { weapon: 'arco', health: 0, speed: 1, attackSpeed: 1.15, growth: { crit: 0.01 }, voice: 'mujer' },
  miles: { weapon: 'kunai', health: 0, speed: 1.1, attackSpeed: 1, growth: { shot: 0.015 }, voice: 'hombre' },
  aaron: { weapon: 'sigilo', health: 10, speed: 0.95, attackSpeed: 1.05, growth: { area: 0.01 }, voice: 'hombre' },
  olgrim: { weapon: 'hacha', health: 15, speed: 0.95, attackSpeed: 1, growth: { knock: 0.02 }, voice: 'hombre' },
  eldric: { weapon: 'rayo', health: 0, speed: 1, attackSpeed: 1.05, growth: { haste: 0.01 }, voice: 'hombre' },
  lilith: { weapon: 'camino', health: 0, speed: 1.05, attackSpeed: 1, growth: { speed: 0.005 }, voice: 'mujer' },
  vorgath: { weapon: 'pentagrama', health: 0, speed: 1, attackSpeed: 1, growth: { ritual: 0.01 }, voice: 'hombre' },
  solanne: { weapon: 'sol', health: 10, speed: 1, attackSpeed: 1, growth: { burn: 0.2 }, voice: 'mujer' },
  selene: { weapon: 'lunar', health: 0, speed: 1.05, attackSpeed: 1, growth: { moons: 3 }, voice: 'mujer' },
  gareth: { weapon: 'alabarda', health: 10, speed: 1, attackSpeed: 1, growth: {}, passive: 'biblia', voice: 'hombre' },
  cuervo: { weapon: 'guinda', health: 10, speed: 1, attackSpeed: 1, growth: { critDamage: 0.15 }, passive: 'ojo', voice: 'hombre' },
  // Su arma va a ser una moneda de oro que arroja; todavía no existe
  criatura: { weapon: null, health: 0, speed: 1, attackSpeed: 1, growth: {}, passive: 'codicia', stall: true, voice: 'hombre' },
  manatitood: { weapon: 'platano', health: 10, speed: 1, attackSpeed: 1, growth: { thirst: 0.5, steady: 0.02 }, beer: true, voice: 'hombre' },
  charlotte: { weapon: 'calavera', health: 0, speed: 1, attackSpeed: 1, growth: { damage: 0.01 }, voice: 'mujer' },
}

/** Estadísticas del personaje (las de Kirian si el id no existe). */
export const statsOf = (characterId: string): CharacterStats => CHARACTER_STATS[characterId] ?? CHARACTER_STATS.kirian

/** Lo que el personaje ya ganó por subir hasta `level`. */
export function growthAt(characterId: string, level: number): Required<CharacterGrowth> {
  const g = statsOf(characterId).growth
  const n = Math.max(0, level - 1)
  return { health: (g.health ?? 0) * n, crit: (g.crit ?? 0) * n, shot: (g.shot ?? 0) * n, area: (g.area ?? 0) * n, knock: (g.knock ?? 0) * n, haste: (g.haste ?? 0) * n, speed: (g.speed ?? 0) * n, damage: (g.damage ?? 0) * n, critDamage: Math.min(CRIT_DAMAGE_CAP, (g.critDamage ?? 0) * n), ritual: Math.min(RITUAL_CAP, (g.ritual ?? 0) * n), burn: Math.min(BURN_CAP, (g.burn ?? 0) * n), moons: Math.min(g.moons ?? 0, Math.floor(level / MOON_LEVELS)), thirst: (g.thirst ?? 0) * n, steady: Math.min(1, (g.steady ?? 0) * n) }
}

/**
 * Velocidad de ataque (1 = 100 %): la del personaje, lo que ganó por nivel y `haste` (Reloj de arena, de la partida y de la
 * tienda) se suman, no se multiplican. La espera entre ataques se divide por esto.
 */
export const attackSpeedAt = (characterId: string, level: number, haste: number): number => statsOf(characterId).attackSpeed + growthAt(characterId, level).haste + haste

/** Texto corto de lo que gana por nivel, para el panel de estadísticas. */
export function growthText(characterId: string): string {
  const g = statsOf(characterId).growth
  const pct = (v: number) => `${(v * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`
  const parts: string[] = []
  if (g.health) parts.push(`+${g.health} de vida`)
  if (g.crit) parts.push(`+${pct(g.crit)} de crítico`)
  if (g.shot) parts.push(`+${pct(g.shot)} de velocidad de proyectil`)
  if (g.area) parts.push(`+${pct(g.area)} de área`)
  if (g.knock) parts.push(`+${pct(g.knock)} de empuje`)
  if (g.haste) parts.push(`+${pct(g.haste)} de velocidad de ataque`)
  if (g.speed) parts.push(`+${pct(g.speed)} de velocidad`)
  if (g.damage) parts.push(`+${pct(g.damage)} de daño`)
  if (g.critDamage) parts.push(`+${g.critDamage.toLocaleString('es-AR')} al multiplicador de los críticos (hasta +${CRIT_DAMAGE_CAP})`)
  if (g.ritual) parts.push(`-${pct(g.ritual)} de espera del Pentagrama (hasta -${Math.round(RITUAL_CAP * 100)} %)`)
  if (g.burn) parts.push(`+${g.burn.toLocaleString('es-AR')} s de quemadura del Sol (hasta 10 s)`)
  if (g.moons) parts.push(`+1 orbe de Luna cada ${MOON_LEVELS} niveles (hasta +${g.moons})`)
  if (g.thirst) parts.push(`-${g.thirst.toLocaleString('es-AR')} s de espera entre cervezas`)
  if (g.steady) parts.push(`-${pct(g.steady)} de zigzag borracho`)
  return parts.join(', ')
}
