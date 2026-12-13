// Armas del jugador. Cada una ataca sola cuando se cumple su tiempo de recarga; para agregar otra: su id acá, sus
// datos, su golpe en `fire` y su dibujo en render.ts.

export type WeaponId = 'tajo' | 'arco' | 'rayo' | 'kunai'

export interface Weapon {
  id: WeaponId
  level: number
  /** Segundos de juego que faltan para el próximo ataque */
  cooldown: number
  /** Reloj del juego en el último ataque; -Infinity si todavía no atacó */
  firedAt: number
  /** Golpes del tajo ya lanzados o en cadena que todavía no terminaron de dibujarse (solo el tajo los usa) */
  swings: Swing[]
  /** Kunais esperando su turno para salir (solo el kunai los usa) */
  queue: QueuedKunai[]
}

/** Un golpe de espada: hacia qué lado, cuándo cae y con cuánto daño. Con el Lente partido, un tajo es una cadena de golpes. */
export interface Swing {
  /** Reloj del juego en que el golpe se da */
  at: number
  facing: 1 | -1
  damage: number
  /** Ya dañó a los enemigos (sigue dibujándose hasta terminar el barrido) */
  done: boolean
}

/**
 * Kunai: vuela hacia el enemigo más cercano de los que se ven, pasa un largo de kunai del primero que toca, da la vuelta hacia el jugador y
 * sigue de largo hasta perderse. Pega a todo lo que cruza, al ir y al volver. Si salen varios, salen en cola y cada uno
 * elige blanco al salir.
 */
export const KUNAI = {
  interval: 2,
  damage: 1,
  speed: 520,
  /** Segundos entre un kunai y el siguiente de la cola */
  delay: 0.1,
  /** Cuánto pasa del primer enemigo que toca antes de volver, en píxeles (un largo de kunai) */
  overshoot: 42,
  /** Cuánto sigue de largo después de pasar por el jugador, en píxeles */
  beyond: 650,
  /** Radio de golpe del kunai (más el del enemigo) */
  radius: 10,
}

/** Lo que mejora el kunai por nivel: pega 1 más por nivel; cada 3 niveles sale un kunai más y vuela más rápido (+15 %). */
export function kunaiStats(level: number): { interval: number; damage: number; count: number; speed: number } {
  const n = Math.max(0, level - 1)
  const step = Math.floor(n / 3)
  return {
    interval: KUNAI.interval,
    damage: KUNAI.damage + n,
    count: 1 + step,
    speed: KUNAI.speed * 1.15 ** step,
  }
}

/** Un kunai que todavía no salió: cuándo sale, con qué daño y velocidad, y un blanco de reserva por si al salir no hay ninguno a la vista */
export interface QueuedKunai {
  at: number
  target: { x: number; y: number }
  damage: number
  speed: number
}

/** Un kunai en vuelo: `out` hacia el blanco, `back` ya de regreso (pega otra vez a lo que cruza) */
export interface Kunai {
  x: number
  y: number
  angle: number
  speed: number
  damage: number
  phase: 'out' | 'back'
  /** Píxeles que le quedan por recorrer en este tramo */
  left: number
  /** Enemigos ya golpeados en este tramo */
  hit: object[]
}

/** Segundos entre un golpe y el siguiente de la cadena */
export const SWING_DELAY = 0.12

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

/** Arco: apunta sola al enemigo más cercano y atraviesa enemigos hasta gastar todo su daño. */
export const ARCO = {
  interval: 1.4,
  damage: 1,
  speed: 1500,
  /** Solo dispara si hay un enemigo a esta distancia o menos */
  range: 560,
  radius: 8,
  /** Separación entre flechas cuando salen varias juntas (radianes) */
  spread: 0.14,
}

/**
 * Lo que mejora el arco por nivel: dispara más seguido, pega más fuerte cada 3 niveles y, cada 2, suma dos flechas (una a
 * cada costado). La del medio sigue apuntando al blanco; las de los costados salen en abanico y pegan a lo que encuentren.
 */
export function arcoStats(level: number): { interval: number; damage: number; count: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(0.6, ARCO.interval * 0.93 ** n),
    damage: ARCO.damage + Math.floor(n / 3),
    count: 1 + 2 * Math.floor(n / 2),
  }
}

/**
 * Rayo: cae del cielo sobre enemigos al azar de los que se ven en pantalla y daña en área donde toca el suelo.
 * La animación es la hoja de 11 cuadros (`frames`) a `fps`; el daño se aplica cuando el rayo llega al suelo (`hitFrame`).
 */
export const RAYO = {
  interval: 2,
  damage: 2,
  /** Radio del daño en área en el primer nivel (más el de cada enemigo al medir el golpe) */
  radius: 34,
  /** Cuánto crece el radio cada 3 niveles */
  radiusStep: 8,
  frames: 11,
  fps: 22,
  hitFrame: 4,
}
/** Lo que dura el rayo en pantalla, en segundos de juego */
export const RAYO_TIME = RAYO.frames / RAYO.fps
/** Segundos entre que se elige el blanco y el golpe */
export const RAYO_DELAY = RAYO.hitFrame / RAYO.fps

/** Lo que mejora el rayo por nivel: cae más seguido, cae un rayo más cada 2 niveles y, cada 3, pega más fuerte y su golpe abarca más. */
export function rayoStats(level: number): { interval: number; damage: number; count: number; radius: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(0.8, RAYO.interval * 0.92 ** n),
    damage: RAYO.damage + Math.floor(n / 3),
    count: 1 + Math.floor(n / 2),
    radius: RAYO.radius + RAYO.radiusStep * Math.floor(n / 3),
  }
}

/** Un rayo en camino: ya tiene su blanco y su daño; golpea en `at + RAYO_DELAY` */
export interface Strike {
  x: number
  y: number
  /** Reloj del juego cuando cayó */
  at: number
  damage: number
  radius: number
  /** Ya golpeó (el dibujo sigue hasta terminar la animación) */
  hit: boolean
}

/** Destello al mejorar un arma: lo que dura en pantalla, en segundos de juego */
export const LEVEL_FLASH_TIME = 0.9

export interface LevelFlash {
  weapon: WeaponId
  /** Reloj del juego cuando se eligió la mejora */
  at: number
}

export const createWeapon = (id: WeaponId): Weapon => ({ id, level: 1, cooldown: 0, firedAt: -Infinity, swings: [], queue: [] })

/** ¿El tajo alcanza un círculo de radio `r`? `forward` y `down` se miden desde el centro del abanico. */
export function slashHits(forward: number, down: number, r: number): boolean {
  const distance = Math.hypot(forward, down)
  if (distance <= r) return true
  if (distance > SLASH.radius + r) return false
  const angle = (Math.atan2(down, forward) * 180) / Math.PI
  const slack = (Math.asin(r / distance) * 180) / Math.PI
  return angle >= SLASH.from - slack && angle <= SLASH.to + slack
}
