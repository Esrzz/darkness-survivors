import type { WeaponId } from './weapons'

/**
 * Lo que distingue a cada personaje en la partida (el arte vive en `sprite.ts`): con qué arma empieza y sus
 * estadísticas base. Más adelante se le sumarán pasivas propias.
 * - `health`: vida máxima que suma a la base.
 * - `speed`: multiplica la velocidad de movimiento.
 * - `attackSpeed`: multiplica la velocidad de ataque (la espera entre ataques se divide por este valor).
 */
export interface CharacterStats {
  weapon: WeaponId
  health: number
  speed: number
  attackSpeed: number
}

export const CHARACTER_STATS: Record<string, CharacterStats> = {
  kirian: { weapon: 'tajo', health: 20, speed: 1, attackSpeed: 1 },
  luna: { weapon: 'arco', health: 0, speed: 1, attackSpeed: 1.15 },
  miles: { weapon: 'kunai', health: 0, speed: 1.1, attackSpeed: 1 },
}

/** Estadísticas del personaje (las de Kirian si el id no existe). */
export const statsOf = (characterId: string): CharacterStats => CHARACTER_STATS[characterId] ?? CHARACTER_STATS.kirian
