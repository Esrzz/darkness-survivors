// Armas del jugador. Cada una ataca sola cuando se cumple su tiempo de recarga; para agregar otra: su id acá, sus
// datos, su golpe en `fire` y su dibujo en render.ts.

export type WeaponId = 'tajo' | 'daga'

export interface Weapon {
  id: WeaponId
  level: number
  /** Segundos de juego que faltan para el próximo ataque */
  cooldown: number
  /** Reloj del juego en el último ataque; -Infinity si todavía no atacó */
  firedAt: number
  /** Hacia dónde salió el último ataque */
  facing: 1 | -1
}

/** Tajo al frente: la espada barre un abanico delante del jugador y golpea a todo lo que alcanza. */
export const SLASH = {
  interval: 0.85,
  damage: 1,
  /** Lo que dura el barrido en pantalla */
  time: 0.22,
  /** Centro del abanico, respecto del jugador (hacia adelante y en vertical) */
  originX: 6,
  originY: -6,
  radius: 84,
  /** Grados: negativo hacia arriba, positivo hacia abajo */
  from: -75,
  to: 55,
}

/** Lo que mejora el tajo por nivel: ataca más seguido y, cada 3 niveles, pega un punto más fuerte. */
const SLASH_MIN_INTERVAL = 0.35
export function slashStats(level: number): { interval: number; damage: number } {
  const n = Math.max(0, level - 1)
  return { interval: Math.max(SLASH_MIN_INTERVAL, SLASH.interval * 0.92 ** n), damage: SLASH.damage + Math.floor(n / 3) }
}

/** Daga arrojadiza: apunta sola al enemigo más cercano, sale despacio y atraviesa a quien golpea. */
export const DAGGER = {
  interval: 1.8,
  damage: 2,
  speed: 480,
  /** Solo dispara si hay un enemigo a esta distancia o menos */
  range: 560,
  /** Segundos que vuela antes de desaparecer */
  life: 1.4,
  radius: 8,
  /** Separación entre dagas cuando salen varias juntas (radianes) */
  spread: 0.14,
}

/** Lo que mejora la daga por nivel: dispara más seguido, pega más fuerte, sale una daga más y atraviesa a más enemigos. */
export function daggerStats(level: number): { interval: number; damage: number; count: number; pierce: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(0.6, DAGGER.interval * 0.93 ** n),
    damage: DAGGER.damage + Math.floor(n / 3),
    count: 1 + Math.floor(n / 2),
    pierce: 1 + Math.floor(n / 3),
  }
}

/** Destello al mejorar un arma: lo que dura en pantalla, en segundos de juego */
export const LEVEL_FLASH_TIME = 0.9

export interface LevelFlash {
  weapon: WeaponId
  /** Reloj del juego cuando se eligió la mejora */
  at: number
}

export const createWeapon = (id: WeaponId): Weapon => ({ id, level: 1, cooldown: 0, firedAt: -Infinity, facing: 1 })

/** ¿El tajo alcanza un círculo de radio `r`? `forward` y `down` se miden desde el centro del abanico. */
export function slashHits(forward: number, down: number, r: number): boolean {
  const distance = Math.hypot(forward, down)
  if (distance <= r) return true
  if (distance > SLASH.radius + r) return false
  const angle = (Math.atan2(down, forward) * 180) / Math.PI
  const slack = (Math.asin(r / distance) * 180) / Math.PI
  return angle >= SLASH.from - slack && angle <= SLASH.to + slack
}
