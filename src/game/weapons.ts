import { hypot } from './grid'
// Armas del jugador. Cada una ataca sola cuando se cumple su tiempo de recarga; para agregar otra: su id acá, sus
// datos, su golpe en `fire` y su dibujo en render.ts.

export type WeaponId = 'platano' | 'guinda' | 'tajo' | 'arco' | 'rayo' | 'kunai' | 'sigilo' | 'antorcha' | 'alabarda' | 'pentagrama' | 'luna' | 'espinas' | 'sol' | 'lunar' | 'eclipse' | 'compuesto' | 'gemelos' | 'vampirica' | 'tormenta' | 'hacha' | 'verdugo' | 'rey' | 'calavera' | 'camino' | 'coro' | 'juramento' | 'averno'

export interface Weapon {
  id: WeaponId
  level: number
  /** Segundos de juego que faltan para el próximo ataque */
  cooldown: number
  /** Reloj del juego en el último ataque; -Infinity si todavía no atacó */
  firedAt: number
  /** Golpes del tajo o de la alabarda ya lanzados o en cadena que todavía no terminaron de dibujarse */
  swings: Swing[]
  /** Kunais esperando su turno para salir (solo el kunai los usa) */
  queue: QueuedKunai[]
  /** El suelo santificado que está activo (solo el sigilo lo usa) */
  sigil: Sigil | null
  /** Pentagrama y Profecía sangrienta: el último borrado ya se hizo (se hace en el cuadro más brillante de la animación) */
  erased: boolean
  /** Sol, Luna y Eclipse: la vuelta en curso (o la última), desde `firedAt` */
  orbit?: Orbit | null
}

/**
 * Armas que giran alrededor del jugador (Sol, Luna y su evolución, el Eclipse): salen, giran `duration` segundos y
 * descansan `rest` (el Reloj de arena acorta el descanso). Las afectan todas las pasivas de armas: daño, espera, Lente (uno
 * más por nivel, repartidos parejos), Pluma (giran más rápido), Biblia (más grandes y más lejos), empuje y críticos.
 * La Luna gira más cerca y el Sol más lejos (sin pisarse); el Eclipse, más lejos que los dos.
 */
export const ORBITALS = {
  sol: { damage: 2, orbit: 160, size: 27, speed: 2.1, duration: 3.5, rest: 3.5, spin: 0.7 },
  /** La mitad de tamaño que el Sol, más cerca y girando al revés */
  lunar: { damage: 2, orbit: 120, size: 13.5, speed: -2.9, duration: 3.5, rest: 3.5, spin: 0 },
  /**
   * Evolución: más grande y más lejos, gira siempre (no descansa); empuja, quema y junta experiencia y objetos. `duration`
   * es cada cuánto se actualiza la vuelta con las pasivas del momento, sin cortarla.
   */
  eclipse: { damage: 45, orbit: 180, size: 38, speed: 1.7, duration: 1, rest: 0, spin: -0.5 },
}
export type OrbitalId = keyof typeof ORBITALS
export const isOrbital = (id: WeaponId): id is OrbitalId => id === 'sol' || id === 'lunar' || id === 'eclipse'
/** Cada cuánto puede golpear un mismo orbe al mismo enemigo */
export const ORBIT_HIT_EVERY = 0.6
/** El centro de la órbita: a la altura del cuerpo del jugador, no de sus pies */
export const ORBIT_OFFSET_Y = -14
/** Eclipse: quemadura que deja (1/4 del daño base, una vez por segundo durante 2 segundos) */
export const ECLIPSE_BURN = { part: 0.25, every: 1, time: 2 }

/** Una vuelta: lo que se calculó al salir (así el invitado en red la dibuja igual que el anfitrión) */
export interface Orbit {
  count: number
  /** Radio de la órbita y del orbe */
  radius: number
  size: number
  /** Radianes por segundo (negativo: al revés) */
  speed: number
  duration: number
  damage: number
}

/** Lo que mejoran el Sol y la Luna por nivel: pega 1 más cada 2 niveles, sale uno más en los niveles 4 y 7, gira más tiempo y descansa menos. */
export function orbitalStats(id: OrbitalId, level: number): { damage: number; count: number; duration: number; rest: number } {
  const base = ORBITALS[id]
  if (id === 'eclipse') return { damage: base.damage, count: 3, duration: base.duration, rest: base.rest }
  const n = Math.max(0, level - 1)
  return { damage: base.damage + Math.floor(n / 2), count: 1 + Math.floor(n / 3), duration: base.duration + 0.25 * n, rest: base.rest * 0.95 ** n }
}

/** Dónde está el orbe `i` de una vuelta, `age` segundos después de salir, respecto del centro de la órbita */
export function orbPosition(orbit: Orbit, i: number, age: number): { x: number; y: number } {
  const angle = age * orbit.speed + (i * Math.PI * 2) / orbit.count
  return { x: Math.cos(angle) * orbit.radius, y: Math.sin(angle) * orbit.radius }
}

/** Escala del orbe: crece al salir y se achica al terminar la vuelta (0 si no está) */
export function orbScale(orbit: Orbit, age: number): number {
  if (age < 0 || age > orbit.duration) return 0
  return Math.min(1, age / 0.25, (orbit.duration - age) / 0.25)
}

/** ¿El orbe de radio `size` en (`ox`, `oy`) toca el cuerpo de un enemigo de radio `r` en (`ex`, `ey`)? */
export function orbHits(ox: number, oy: number, size: number, ex: number, ey: number, r: number): boolean {
  const half = r + ENEMY_BODY_EXTRA
  const cx = Math.max(ex - half, Math.min(ox, ex + half))
  const cy = Math.max(ey - Math.max(ENEMY_HEAD, r * 1.6), Math.min(oy, ey + ENEMY_FEET))
  return (cx - ox) ** 2 + (cy - oy) ** 2 <= size * size
}

/** Un golpe de espada: hacia qué lado, cuándo cae y con cuánto daño. Con el Lente partido, un tajo es una cadena de golpes. */
export interface Swing {
  /** Reloj del juego en que el golpe se da */
  at: number
  facing: 1 | -1
  damage: number
  /** Tamaño respecto del normal (el área: Biblia y lo que gana el personaje por nivel) */
  size: number
  /** Alabarda: hacia dónde golpea (radianes; el tajo solo va a la izquierda o a la derecha, según `facing`) */
  angle?: number
  /** Alabarda del rey: grados a cada lado de hacia donde mira (la Alabarda usa los de `ALABARDA`) */
  spread?: number
  /** Alabarda: los ecos que salen al terminar el barrido (`bounce`: los de la Alabarda del rey) */
  echo?: { count: number; speed: number; range: number; bounce?: boolean }
  /** Alabarda: los ecos ya salieron */
  echoed?: boolean
  /** Ya dañó a los enemigos (sigue dibujándose hasta terminar el barrido) */
  done: boolean
  /** Espada vampírica: vuelta entera alrededor del jugador (`facing` es el sentido del giro) */
  full?: boolean
}

/**
 * Kunai («marca y remate»): vuela derecho y se queda clavado en el primer enemigo que toca. Al juntar `marks` clavados en el
 * mismo enemigo, estallan todos juntos: pega `finish` veces su daño a él y a los que tiene alrededor. Si salen varios, salen
 * en cola y cada uno elige blanco al salir.
 */
export const KUNAI = {
  interval: 1.5,
  damage: 3,
  speed: 760,
  /** Segundos entre un kunai y el siguiente de la cola */
  delay: 0.09,
  /** Radio de golpe del kunai (más el del enemigo) */
  radius: 10,
  /** Kunais clavados en un enemigo que hacen falta para que estallen */
  marks: 3,
  /** Cuántas veces el daño del kunai pega el estallido, y hasta dónde llega (lo agranda el área) */
  finish: 3,
  blast: 115,
  /** A cuántos enemigos les pega cada estallido como mucho */
  most: 20,
}

/** Lo que mejora el kunai por nivel: pega 2 más por nivel; cada 3 niveles sale un kunai más y vuela más rápido (+15 %). */
export function kunaiStats(level: number): { interval: number; damage: number; count: number; speed: number } {
  const n = Math.max(0, level - 1)
  const step = Math.floor(n / 3)
  return {
    interval: KUNAI.interval,
    damage: KUNAI.damage + n * 2,
    count: 1 + step,
    speed: KUNAI.speed * 1.15 ** step,
  }
}

/**
 * Kunais gemelos (evolución del Kunai, con el Lente partido): cada kunai pega el doble que el Kunai al máximo y salen de a
 * pares. Cada estallido suelta otro par hacia los dos enemigos más cercanos, que también se clavan y marcan.
 */
export const GEMELOS = { damage: 2, count: 2, length: 46 }

export function gemelosStats(extra: number): { interval: number; damage: number; count: number; speed: number } {
  const base = kunaiStats(8)
  return { interval: base.interval, damage: base.damage * GEMELOS.damage, count: (base.count + extra) * GEMELOS.count, speed: base.speed }
}

/** Un kunai que todavía no salió: cuándo sale, con qué daño y velocidad, y un blanco de reserva por si al salir no hay ninguno a la vista */
export interface QueuedKunai {
  at: number
  target: { x: number; y: number }
  damage: number
  speed: number
}

/** Un kunai en vuelo, siempre derecho hasta clavarse o salir de la pantalla */
export interface Kunai {
  weapon: 'kunai' | 'gemelos'
  x: number
  y: number
  angle: number
  speed: number
  damage: number
  /** Enemigos que ya tocó (no viaja en red) */
  hit: object[]
  /** Enemigos en los que todavía puede clavarse sin frenarse (Punta de obsidiana) */
  pierce: number
}

/** Un kunai clavado en un enemigo: de quién es (no viaja en red), de qué arma y con qué ángulo entró */
export interface Stuck {
  by: object | null
  weapon: Kunai['weapon']
  angle: number
}

/** Estallido de los kunais clavados (solo el dibujo: el daño ya se hizo) */
export interface Blast {
  x: number
  y: number
  at: number
  radius: number
}
/** Segundos que se ve el estallido */
export const BLAST_TIME = 0.35

/**
 * Plátano: un bumerán. Sale hacia el enemigo más cercano, abre una curva amplia y vuelve a la mano, esté donde esté el
 * jugador; atraviesa a todos y le pega a cada uno una vez a la ida y otra a la vuelta. Dónde está sale del reloj (ver
 * `bananaAt`), así que en red cada pantalla lo calcula igual.
 */
export const PLATANO = {
  interval: 3,
  damage: 3,
  /** Hasta dónde llega y cuánto se abre la curva, en píxeles */
  range: 300,
  width: 115,
  /** Radio de golpe (lo agrandan el nivel y el área) */
  radius: 18,
  /** Segundos que tarda en ir y volver (los acorta la velocidad de proyectil) */
  duration: 1.4,
  /** Vueltas por segundo que da en el aire */
  spin: 2.4,
  /** Separación entre plátanos cuando salen varios (radianes) */
  spread: 0.8,
}

/** Lo que mejora el Plátano por nivel: pega 1 más, crece un 5 %, y en el nivel 5 sale uno más. */
export function platanoStats(level: number): { interval: number; damage: number; count: number; radius: number } {
  const n = Math.max(0, level - 1)
  return { interval: PLATANO.interval, damage: PLATANO.damage + n, count: 1 + Math.floor(n / 4), radius: Math.round(PLATANO.radius * (1 + 0.05 * n)) }
}

export interface Banana {
  /** Reloj y lugar de donde salió */
  at: number
  x: number
  y: number
  angle: number
  /** Para qué lado abre la curva */
  side: 1 | -1
  duration: number
  damage: number
  radius: number
  /** A quiénes ya les pegó en este tramo, y si ya está volviendo (no viajan en red) */
  hit: object[]
  back: boolean
}

/** Cuánto hay que girar la salida para que la curva de ida pase por un blanco que está a `distance` (la curva se abre a un costado) */
export function bananaLead(distance: number): number {
  for (let t = 0.02; t < 0.5; t += 0.02) {
    const ahead = Math.sin(Math.PI * t) * PLATANO.range
    const aside = Math.sin(Math.PI * 2 * t) * PLATANO.width
    if (Math.hypot(ahead, aside) >= distance) return Math.atan2(aside, ahead)
  }
  return 0
}

/** Dónde está el plátano: la curva se apoya en el lugar de donde salió y, a medida que vuelve, en la mano del jugador (`x`, `y`) */
export function bananaAt(b: Banana, x: number, y: number, clock: number): { x: number; y: number; t: number } {
  const t = Math.max(0, Math.min(1, (clock - b.at) / b.duration))
  const k = t * t * (3 - 2 * t)
  const ahead = Math.sin(Math.PI * t) * PLATANO.range
  const aside = Math.sin(Math.PI * 2 * t) * PLATANO.width * b.side
  const cos = Math.cos(b.angle)
  const sin = Math.sin(b.angle)
  return { x: b.x + (x - b.x) * k + cos * ahead - sin * aside, y: b.y + (y - b.y) * k + sin * ahead + cos * aside, t }
}

/**
 * Sigilo sagrado (hechizo): santifica el suelo bajo el jugador y lo sigue; una vez por segundo daña a todo lo que está
 * encima. Como es un hechizo, ni la cantidad ni la velocidad de proyectiles lo afectan; el tamaño y el daño, sí.
 */
export const SIGILO = {
  interval: 7,
  damage: 1,
  /** Segundos que dura el suelo santificado */
  duration: 4,
  /** Segundos entre un golpe y el siguiente */
  tick: 1,
  /** Radio a lo ancho en el primer nivel */
  radius: 75,
  /** Cuánto crece cada 3 niveles */
  radiusStep: 42,
  /** El círculo se ve en perspectiva: su alto es este tanto de su ancho (también para medir a quién alcanza) */
  squash: 0.65,
  /** Del centro del jugador al centro del círculo, hacia abajo (sus pies) */
  offsetY: 8,
  /** Al nivel máximo el círculo crece este tanto más (además del crecimiento de cada 3 niveles) */
  maxLevelGrowth: 1.3,
  maxLevel: 8,
}

/** Lo que mejora el sigilo por nivel: se lanza más seguido, pega 1 más cada 2 niveles, crece cada 3 y, al máximo, un 30 % más. */
export function sigiloStats(level: number): { interval: number; damage: number; radius: number } {
  const n = Math.max(0, level - 1)
  return { interval: SIGILO.interval * 0.95 ** n, damage: SIGILO.damage + Math.floor(n / 2), radius: (SIGILO.radius + SIGILO.radiusStep * Math.floor(n / 3)) * (level >= SIGILO.maxLevel ? SIGILO.maxLevelGrowth : 1) }
}

export interface Sigil {
  /** Se renovó antes de apagarse: desde cuándo está prendido (solo para dibujarlo sin que vuelva a aparecer) */
  since?: number
  /** El próximo lanzamiento llega antes de que se apague: queda prendido, no se desvanece al final */
  steady?: boolean
  /** Reloj del juego cuando se lanzó */
  at: number
  damage: number
  radius: number
  /** Pulsos ya dados (cada `SIGILO.tick`, el sonido; cada enemigo recibe daño al tocarlo y otra vez cada `tick`) */
  ticks: number
  /** Es el del Juramento eterno (se dibuja rosa y frena a los enemigos) */
  juramento?: boolean
}

/**
 * Juramento eterno (evolución del Sigilo, con el Amuleto del enamorado): como el sigilo al máximo pero más grande, pega más
 * y sale apenas se apaga el anterior, así casi siempre está. Los enemigos que lo pisan caminan a la mitad de velocidad
 * (también los jefes) mientras estén adentro y un rato después.
 */
export const JURAMENTO = { interval: 4.2, damage: 7, growth: 1.35, slow: 0.5, slowFor: 0.4 }
export function juramentoStats(): { interval: number; damage: number; radius: number } {
  const max = sigiloStats(SIGILO.maxLevel)
  return { interval: JURAMENTO.interval, damage: JURAMENTO.damage, radius: max.radius * JURAMENTO.growth }
}

/** De la posición de un enemigo (el centro de su cuerpo) a sus pies, en vertical */
export const ENEMY_FEET = 28
/** La cabeza de los enemigos queda unos 46 px sobre su centro de colisión (se dibujan de ~60 × 80 px) */
export const ENEMY_HEAD = 46
/** Lo que el dibujo de un enemigo es más ancho, a cada lado, que su radio de colisión */
export const ENEMY_BODY_EXTRA = 8

/**
 * ¿El círculo de radio `radius` alcanza a un enemigo de radio `r`? `dx`/`dy` se miden desde el jugador hasta el enemigo.
 * El círculo está en el suelo: se mide hasta los pies del enemigo (si no, los de arriba del círculo no recibían el golpe
 * aunque lo pisaran, y los de abajo sí aunque estuvieran afuera), con un margen del ancho de su pisada.
 */
export function sigilHits(dx: number, dy: number, radius: number, r: number): boolean {
  // El cuerpo del enemigo (un rectángulo de `r` de medio ancho, de la cabeza a los pies) contra la elipse que se dibuja:
  // basta que lo toque con cualquier parte. Se pasa a un espacio donde la elipse es un círculo de radio 1 y se mide al
  // punto del rectángulo más cercano a su centro.
  const rx = radius
  const ry = radius * SIGILO.squash
  const half = r + ENEMY_BODY_EXTRA
  const cx = Math.max(dx - half, Math.min(0, dx + half)) / rx
  const cy = Math.max(dy - Math.max(ENEMY_HEAD, r * 1.6) - SIGILO.offsetY, Math.min(0, dy + ENEMY_FEET - SIGILO.offsetY)) / ry
  return cx * cx + cy * cy <= 1
}

/** Segundos entre un golpe y el siguiente de la cadena */
export const SWING_DELAY = 0.12

/** Tajo al frente: la espada barre un abanico delante del jugador y golpea a todo lo que alcanza. */
export const SLASH = {
  interval: 2,
  damage: 1,
  /** Lo que dura el barrido en pantalla (el halo se queda un poco más que la espada) */
  time: 0.3,
  /** Centro del abanico, respecto del jugador (hacia adelante y en vertical) */
  originX: 6,
  originY: -6,
  radius: 84,
  /** Grados: negativo hacia arriba, positivo hacia abajo */
  from: -75,
  to: 55,
}

/** Lo que mejora el tajo por nivel: ataca más seguido y, cada 3 niveles, pega un punto más fuerte. */
const SLASH_MIN_INTERVAL = 0.9
export function slashStats(level: number): { interval: number; damage: number } {
  const n = Math.max(0, level - 1)
  return { interval: Math.max(SLASH_MIN_INTERVAL, SLASH.interval * 0.92 ** n), damage: SLASH.damage + Math.floor(n / 3) }
}

/**
 * Espada vampírica (evolución de la Espada de combate, con el Colmillo de vampiro): pega el triple que la espada al máximo, en
 * una vuelta entera a tu alrededor, `size` veces más grande; deja un halo rojo, te cura el doble de lo que da el Colmillo y
 * cada golpe hace sangrar: un tercio del daño, al segundo. Con el Lente partido, vueltas de más en cadena.
 */
export const VAMPIRICA = { damage: 3, steal: 2, bleed: { part: 1 / 3, time: 1 }, size: 1.4 }

/** Arco: apunta sola al enemigo más cercano de los que se ven en pantalla y atraviesa enemigos hasta gastar todo su daño. */
export const ARCO = {
  interval: 1.8,
  damage: 9,
  speed: 900,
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
 * Arco compuesto (evolución del Arco de novato, con el Ojo de águila): dispara como el arco al máximo pero cada flecha pega
 * el triple y su crítico (con la probabilidad de siempre, la del Ojo de águila) pega ×1 más (×3 en vez de ×2, más la Garra de
 * cuervo). La Punta de obsidiana
 * le rinde el cuádruple (`pierce`): atraviesa 4 enemigos gratis por nivel.
 */
export const COMPUESTO = { damage: 3, critBonus: 1, pierce: 4 }

export function compuestoStats(): { interval: number; damage: number; count: number } {
  const base = arcoStats(8)
  return { ...base, damage: base.damage * COMPUESTO.damage }
}

/**
 * Rayo: cae del cielo sobre enemigos al azar de los que se ven en pantalla y daña en área donde toca el suelo.
 * La animación es la hoja de 11 cuadros (`frames`) a `fps`; el daño se aplica cuando el rayo llega al suelo (`hitFrame`).
 */
export const RAYO = {
  interval: 2,
  damage: 2,
  /** Radio del daño en área en el primer nivel (más el de cada enemigo al medir el golpe) */
  radius: 29,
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

/**
 * Tormenta magnética (evolución del Rayo, con el Imán): cae como el rayo al máximo, pero cada rayo golpea dos veces en el
 * mismo lugar, con `again` segundos entre uno y otro. Entre los dos golpes atrae hacia el centro a los enemigos que están
 * dentro de su golpe y hasta un `pull` más allá (un 15 %), a `pullSpeed` px/s; el Imán multiplica esa fuerza, no el alcance
 * (el área agranda el golpe y, con él, la atracción).
 *
 * Su hoja tiene 12 cuadros (`frames`): el remolino que anuncia, el rayo (golpea en `hitFrame`), el estallido, los anillos
 * que atraen (se repiten hasta el segundo golpe), otra vez el rayo y el estallido, y se apaga.
 */
export const TORMENTA = { again: 1, pull: 1.15, pullSpeed: 140, frames: 12, fps: 16, hitFrame: 2 }
/** Segundos del primer golpe y del segundo, desde que cae */
export const STORM_FIRST = TORMENTA.hitFrame / TORMENTA.fps
export const STORM_SECOND = STORM_FIRST + TORMENTA.again
/** Lo que dura en pantalla: el segundo golpe y lo que queda de la hoja después (estallido y apagarse: cuadros 3, 4 y 8 a 11) */
export const STORM_TIME = STORM_SECOND + 7 / TORMENTA.fps

/** Cuadro de la hoja de la tormenta a los `age` segundos de caer (-1 si ya terminó) */
export function stormFrame(age: number): number {
  const f = TORMENTA.fps
  if (age < 0 || age >= STORM_TIME) return -1
  if (age < STORM_FIRST + 3 / f) return Math.floor(age * f) // remolino, rayo, golpe y estallido (0 a 4)
  // Anillos que atraen (5 a 7, en vuelta) hasta el cuadro anterior al segundo rayo
  const second = STORM_SECOND - 1 / f
  if (age < second) return 5 + (Math.floor((age - STORM_FIRST - 3 / f) * f) % 3)
  // Segundo rayo (1 y 2, golpea en 2), estallido (3, 4) y se apaga (8 a 11)
  return [1, 2, 3, 4, 8, 9, 10, 11][Math.min(7, Math.floor((age - second) * f))]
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
  /** Tormenta magnética: radio de la atracción, y si ya dio el segundo golpe */
  storm?: { pull: number; force: number; second: boolean }
}

/**
 * Antorcha: se arroja hacia el enemigo más cercano, apuntando adonde va a estar cuando caiga, gira en el aire y, al tocar
 * el suelo, estalla y deja fuego que quema a todo lo que pisa. Con el Lente salen más (la segunda hacia el lado
 * contrario; con más, repartidas en círculo). La afectan el daño, la espera entre ataques, el área (tamaño del fuego) y
 * la velocidad de proyectil (hasta `maxShot`, para que el vuelo siga viéndose).
 */
export const ANTORCHA = {
  interval: 3.2,
  minInterval: 1.2,
  /** Daño del estallido al caer */
  damage: 2,
  /** Daño de cada quemadura del fuego, y cada cuánto quema */
  burn: 1,
  tick: 0.5,
  /** Segundos que dura el fuego en el suelo */
  duration: 3.5,
  /** Medio ancho del fuego en el primer nivel: unos 3 personajes de ancho en total */
  radius: 78,
  radiusStep: 10,
  /** El fuego se ve en perspectiva: su alto es este tanto de su ancho (también para medir a quién quema) */
  squash: 0.5,
  /** Velocidad del vuelo (px/s); la Pluma la multiplica hasta `maxShot` */
  speed: 430,
  maxShot: 1.6,
  /** Hasta dónde se tira como mucho, y dónde cae si no hay enemigos a la vista */
  range: 380,
  idleDistance: 200,
  /** Vueltas por segundo en el aire (en radianes) */
  spin: 13,
  /** Lo que dura el estallido antes de que el fuego empiece a quemar */
  impactTime: 0.5,
}

/** Lo que mejora la antorcha por nivel: se tira más seguido, cada 2 niveles el estallido pega más y el fuego crece y dura más, cada 3 quema más. */
export function antorchaStats(level: number): { interval: number; damage: number; burn: number; duration: number; radius: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(ANTORCHA.minInterval, ANTORCHA.interval * 0.92 ** n),
    damage: ANTORCHA.damage + Math.floor(n / 2),
    burn: ANTORCHA.burn + Math.floor(n / 3),
    duration: ANTORCHA.duration + 0.5 * Math.floor(n / 2),
    radius: ANTORCHA.radius + ANTORCHA.radiusStep * Math.floor(n / 2),
  }
}

/** Antorcha en el aire: va de (fromX, fromY) a (toX, toY) entre `at` y `at + time` */
export interface Torch {
  fromX: number
  fromY: number
  toX: number
  toY: number
  at: number
  time: number
  damage: number
  burn: number
  duration: number
  radius: number
  /** Hacia qué lado gira (1 horario, -1 antihorario): según hacia dónde va */
  spin: 1 | -1
}

/** Fuego en el suelo */
export interface Fire {
  x: number
  y: number
  /** Reloj del juego al caer la antorcha */
  at: number
  burn: number
  duration: number
  radius: number
  /** Quemaduras ya dadas */
  ticks: number
}

/**
 * Camino infernal: el jugador deja llamas por donde corre y queman a los enemigos que las pisan. Sale por distancia
 * recorrida: a más velocidad, más largo es el camino. Quieto, el fuego arde bajo sus pies. El que sale de las llamas sigue
 * quemándose un rato (`linger`). La afectan el daño, la espera
 * (quema más seguido), el área (camino más ancho) y los críticos; ni la cantidad ni la velocidad de proyectiles.
 */
export const CAMINO = {
  burn: 1,
  /** Cada cuánto se quema un mismo enemigo, pise las llamas que pise */
  tick: 0.5,
  check: 0.08,
  duration: 2.5,
  /** Segundos que un enemigo sigue quemándose después de salir de las llamas */
  linger: 2,
  /** Quieto: cada cuánto se renueva el fuego bajo los pies, cuánto dura y cuánto más ancho es */
  still: { every: 0.6, duration: 1, wide: 1.4 },
  /** Medio ancho de cada llama */
  radius: 26,
  /** Separación entre llamas, en radios */
  gap: 0.8,
  /** Un salto más largo que esto no deja camino */
  jump: 500,
}

/** Lo que mejora el Camino infernal por nivel: las llamas duran más, cada 2 niveles queman más (del 5 en adelante, en todos) y cada 3 el camino se ensancha. */
export function caminoStats(level: number): { burn: number; duration: number; radius: number } {
  const n = Math.max(0, level - 1)
  return { burn: CAMINO.burn + (n <= 3 ? Math.ceil(n / 2) : n - 1), duration: CAMINO.duration + 0.3 * n, radius: CAMINO.radius + 5 * Math.floor(n / 3) }
}

/** Una llama del Camino infernal */
export interface Flame {
  x: number
  y: number
  /** Reloj del juego al dejarla */
  at: number
  duration: number
  radius: number
  burn: number
  /** Es de la Senda del averno (fuego violeta que frena) */
  averno?: boolean
}

/**
 * Senda del averno (evolución del Camino infernal, con las Botas): llamas más anchas y largas que queman más y frenan un 40 %
 * a quien las pisa. Cuanto más rápido corrés (Botas, personaje), más fuerte queman.
 */
export const AVERNO = { burn: 12, duration: 6, radius: 46, slow: 0.6, slowFor: 0.4 }

/** ¿El fuego de radio `radius` alcanza a un enemigo de radio `r`? `dx`/`dy` se miden desde el centro del fuego. */
export function fireHits(dx: number, dy: number, radius: number, r: number): boolean {
  return hypot(dx / (radius + r), dy / (radius * ANTORCHA.squash + r)) <= 1
}

/**
 * Alabarda: barre un abanico hacia donde mira el jugador (en cualquier dirección, no solo a los costados) y, al terminar el
 * barrido, suelta un eco: una media luna que sigue de largo unos metros y pega a todo lo que cruza. La afectan el daño, la
 * espera entre ataques y el área (el barrido y el eco); la velocidad y la cantidad de proyectiles, solo al eco.
 */
export const ALABARDA = {
  /** El doble de espera que el tajo, y el doble de alcance */
  interval: SLASH.interval * 2,
  minInterval: 1.2,
  damage: 2,
  /** Lo que dura el barrido en pantalla (el polvo se queda un poco más) y lo que tarda en barrer: es pesada, barre más lento */
  time: 0.55,
  swingTime: 0.3,
  /** Segundos que se ve la alabarda levantada, apuntando, antes del barrido */
  windup: 1,
  /** Centro del abanico respecto del jugador, en vertical */
  originY: -6,
  radius: SLASH.radius * 2,
  /** Grados a cada lado de hacia donde mira */
  from: -70,
  to: 70,
  /** Eco: velocidad (px/s), hasta dónde llega desde donde sale, dónde sale (desde el jugador) y su forma */
  echoSpeed: 480,
  echoRange: 260,
  /** Sale cerca de la punta del barrido */
  echoStart: SLASH.radius * 2 * 0.8,
  /** Medio ancho de la onda y su grosor (para medir a quién alcanza) */
  echoWidth: 96,
  echoDepth: 20,
  /** Separación entre ecos cuando salen varios (solo la Alabarda del rey; radianes) */
  echoSpread: 0.42,
  /** La alabarda suelta una sola onda: cada proyectil extra (Lente) le suma este tanto de daño */
  echoExtra: 0.5,
}

/** Lo que mejora la alabarda por nivel: ataca más seguido, pega 1 más cada 2 niveles y, cada 3, el eco llega un 15 % más lejos. */
export function alabardaStats(level: number): { interval: number; damage: number; range: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(ALABARDA.minInterval, ALABARDA.interval * 0.93 ** n),
    damage: ALABARDA.damage + Math.floor(n / 2),
    range: ALABARDA.echoRange * (1 + 0.15 * Math.floor(n / 3)),
  }
}

/**
 * Alabarda del rey (evolución de la Alabarda, con la Biblia): sigue siendo una sola alabarda, pero barre 180°, pega el cuádruple
 * que la Alabarda al máximo y empuja mucho. Sus ecos atraviesan a todos sin gastar su daño y rebotan contra el borde de la
 * pantalla hasta terminar su recorrido (después de cada rebote pueden volver a pegarle al mismo enemigo).
 */
export const REY = { damage: 4, spread: 90, range: 2400 }

export function reyStats(): { interval: number; damage: number; range: number } {
  const base = alabardaStats(8)
  return { interval: base.interval, damage: base.damage * REY.damage, range: REY.range }
}

/** Un eco de la alabarda en vuelo */
export interface Echo {
  /**
   * Alabarda del rey: rebota contra el borde de la pantalla y no gasta su daño. `sx`/`sy`: de dónde salió el centro de la
   * onda; `bx`..`bh`: la pantalla al salir, contra cuyos bordes rebota (ver `reyEchoPoints`).
   */
  rey?: { sx: number; sy: number; bx: number; by: number; bw: number; bh: number }
  x: number
  y: number
  angle: number
  speed: number
  damage: number
  size: number
  /** Píxeles que le quedan por recorrer, y los que recorre en total */
  left: number
  range: number
  /** Enemigos ya golpeados */
  hit: object[]
  /** Enemigos que todavía atraviesa sin gastar daño (Punta de obsidiana); después, cada golpe gasta lo que le saca */
  pierce: number
}

/**
 * Hacha: se arroja hacia arriba, hacia adelante o un poco hacia atrás, sube casi hasta el borde de la pantalla y cae girando hasta salir de la pantalla. Pega
 * fuerte a cada enemigo que cruza, hasta `pierce` enemigos. Con el Lente salen más, abiertas en abanico. La Pluma la hace
 * más rápida (el mismo arco, recorrido antes), la Biblia la agranda y la Punta de obsidiana suma enemigos que atraviesa.
 */
export const HACHA = {
  interval: 3,
  minInterval: 1.4,
  damage: 5,
  /** Hasta dónde sube: qué parte de lo que hay entre el jugador y el borde de arriba, y lo menos que sube (px) */
  rise: 0.85,
  minRise: 190,
  /** Lo más que se abre a los costados (px/s) y la gravedad que la hace caer (px/s²) */
  side: 230,
  gravity: 1500,
  /** Radio de golpe (lo agranda el área) */
  radius: 24,
  pierce: 3,
  /** Vueltas en el aire (radianes por segundo) */
  spin: 11,
}

/** Lo que mejora el hacha por nivel: ataca más seguido, pega 1 más por nivel, atraviesa 1 enemigo más cada 2 y sale un hacha más en los niveles 4 y 7. */
export function hachaStats(level: number): { interval: number; damage: number; count: number; pierce: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: Math.max(HACHA.minInterval, HACHA.interval * 0.95 ** n),
    damage: HACHA.damage + n,
    count: 1 + Math.floor(n / 3),
    pierce: HACHA.pierce + Math.floor(n / 2),
  }
}

/**
 * Hacha del verdugo (evolución del Hacha, con el Ejecutor): arroja hachas en todas las direcciones a la vez, que salen
 * girando en espiral y atraviesan a todos los enemigos hasta salir de la pantalla. Cada una pega el doble que el Hacha al
 * máximo. El Lente suma dos hachas por nivel.
 */
export const VERDUGO = { interval: 2.2, damage: 2, count: 8, speed: 420, curl: 0.9, radius: 30, spin: 13 }

export function verdugoStats(): { interval: number; damage: number; count: number } {
  return { interval: VERDUGO.interval, damage: hachaStats(8).damage * VERDUGO.damage, count: VERDUGO.count }
}

/** Un hacha en el aire */
export interface Axe {
  weapon: 'hacha' | 'verdugo'
  x: number
  y: number
  vx: number
  vy: number
  /** Hacha: gravedad (px/s²). Hacha del verdugo: cuánto se tuerce su rumbo (radianes por segundo) */
  gravity: number
  curl: number
  /** Ángulo del dibujo y cuánto gira por segundo */
  angle: number
  spin: number
  damage: number
  radius: number
  /** Enemigos que todavía puede golpear (-1: todos) */
  left: number
  /** Segundos en el aire */
  age: number
  hit: object[]
}

/**
 * Calavera: sale hacia el enemigo más cercano de los que se ven, atraviesa a todos sin gastar su daño y rebota contra los
 * bordes de la pantalla de quien la lanzó hasta que se apaga. No pega fuerte, pero vuelve a pegar en cada pasada. Con el
 * Lente salen más, la Pluma las hace más rápidas y la Biblia las agranda; la Punta de obsidiana no le suma nada (ya
 * atraviesa a todos).
 */
export const CALAVERA = {
  interval: 3.6,
  damage: 2,
  speed: 400,
  /** Radio de golpe (lo agranda el área) */
  radius: 22,
  /** Segundos que vuela, y los que tarda en aparecer y en apagarse */
  duration: 4,
  fade: 0.25,
  /** Cada cuánto puede pegarle una misma calavera al mismo enemigo: lo que tarda en cruzarlo, así es un golpe por pasada */
  hitEvery: 0.5,
  /** Separación entre calaveras cuando salen varias (radianes) */
  spread: 0.5,
  /** Cuadros de la hoja (abre y cierra la mandíbula) */
  frames: 5,
  fps: 10,
}

/** Lo que mejora la calavera por nivel: sale más seguido, cada 2 niveles pega 1 más y en el nivel 5 sale una más. */
export function calaveraStats(level: number): { interval: number; damage: number; count: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: CALAVERA.interval * 0.95 ** n,
    damage: CALAVERA.damage + Math.floor(n / 2),
    count: 1 + Math.floor(n / 4),
  }
}

/**
 * Guinda (una pelota de rugby): sale hacia el enemigo más cercano de los que se ven y, cada vez que le pega a uno, rebota para
 * cualquier lado. Se pierde al quedarse sin rebotes o al salir de la pantalla. Con el Lente salen más, la Pluma las hace más
 * rápidas, la Biblia las agranda y la Punta de obsidiana les suma rebotes.
 */
export const GUINDA = {
  interval: 1.75,
  damage: 4,
  speed: 460,
  /** Radio de golpe (lo agranda el área) */
  radius: 16,
  /** Segundos que vuela como mucho */
  duration: 6,
  /** Separación entre pelotas cuando salen varias (radianes) */
  spread: 0.35,
  /** Vueltas por segundo que da en el aire */
  spin: 1.6,
}

/** Lo que mejora la Guinda por nivel: pega 1 más (2 desde el nivel 6), rebota 1 vez más y cada 3 niveles sale una más. */
export function guindaStats(level: number): { interval: number; damage: number; count: number; bounces: number } {
  const n = Math.max(0, level - 1)
  return {
    interval: GUINDA.interval,
    damage: GUINDA.damage + n + Math.max(0, n - 4),
    count: 1 + Math.floor(n / 3),
    bounces: 3 + n,
  }
}

/** Una pelota en vuelo */
export interface Ball {
  x: number
  y: number
  vx: number
  vy: number
  damage: number
  radius: number
  /** Segundos que lleva volando */
  age: number
  /** Rebotes que le quedan */
  left: number
  /** Al último que le pegó: no le vuelve a pegar hasta tocar a otro (no viaja en red) */
  last: object | null
}

/** Una calavera en vuelo */
export interface Skull {
  x: number
  y: number
  vx: number
  vy: number
  damage: number
  radius: number
  /** Segundos que lleva volando, y los que vuela en total */
  age: number
  duration: number
  /** Reloj del último golpe a cada enemigo (no viaja en red) */
  hitAt: Map<object, number>
  /** Coro de calaveras: 'coro' es una de las grandes (al rebotar suelta una chica), 'chica' cruza la pantalla sin rebotar */
  coro?: 'coro' | 'chica'
}

/**
 * Coro de calaveras (evolución de la Calavera, con la Pluma mágica): salen 3 calaveras grandes de fuego verde, más rápidas,
 * que vuelan 6 s rebotando. Cada vez que una rebota suelta una calavera chica que cruza la pantalla una vez, sin rebotar.
 * Todas atraviesan a todos. El Lente suma grandes y la Pluma las acelera (más rebotes, más chicas).
 */
export const CORO = { interval: 3, damage: 7, count: 3, speed: 1.3, size: 1.4, duration: 6, small: { damage: 4, size: 0.75, speed: 1.5, turn: 0.55 }, maxSmall: 40 }

/**
 * Mueve la calavera `dt` segundos y la hace rebotar en los bordes de `view`. Los bordes se mueven con la cámara: si uno la
 * alcanza, la empuja hacia adentro. Lo usan el motor y, entre foto y foto, la pantalla del invitado.
 */
export function moveSkull(s: Skull, view: { x: number; y: number; width: number; height: number }, dt: number): void {
  if (s.coro === 'chica') {
    s.x += s.vx * dt
    s.y += s.vy * dt
    return
  }
  const bounce = (at: number, v: number, lo: number, hi: number): [number, number] => {
    if (at < lo) return [Math.min(hi, lo + Math.min(lo - at, Math.abs(v) * dt)), Math.abs(v)]
    if (at > hi) return [Math.max(lo, hi - Math.min(at - hi, Math.abs(v) * dt)), -Math.abs(v)]
    return [at, v]
  }
  ;[s.x, s.vx] = bounce(s.x + s.vx * dt, s.vx, view.x + s.radius, view.x + view.width - s.radius)
  ;[s.y, s.vy] = bounce(s.y + s.vy * dt, s.vy, view.y + s.radius, view.y + view.height - s.radius)
}

/**
 * Eco de la Alabarda del rey: media onda de 180° (abierta hacia atrás) de `radius` px (por el área). Cada parte de la onda
 * avanza derecho y rebota sola al llegar al borde, así la onda se dobla contra la pared en vez de rebotar entera; justo
 * después de rebotar, esa parte tiembla `shake` segundos.
 */
// Del tamaño justo para que, rebotando, cada eco pase por la mitad de la pantalla (medido: 50 %)
export const REY_ECHO = { radius: 320, points: 33, shake: 0.3, shakeSize: 9, start: 0.15 }
/** Ondas (ecos de la Alabarda o de la Alabarda del rey) que puede haber a la vez por jugador: al salir otra, se va la más vieja */
export const MAX_ECHOES = 3

/** Dobla una coordenada que sigue derecho como si rebotara entre `lo` y `hi`; `side` es 1 o -1 según hacia dónde quedó yendo */
function fold(u: number, lo: number, hi: number): { at: number; side: number; k: number } {
  const span = Math.max(1, hi - lo)
  const k = Math.floor((u - lo) / span)
  const t = u - lo - k * span
  return k % 2 === 0 ? { at: lo + t, side: 1, k } : { at: hi - t, side: -1, k }
}

/**
 * Los puntos de la onda del rey ya rebotados (`back`: px más atrás, para la réplica tenue), con cuánto tiembla cada uno
 * (de 0 a 1).
 */
export function reyEchoPoints(echo: Echo, back = 0): { x: number; y: number; shake: number }[] {
  const r = echo.rey
  if (!r) return []
  const dx = Math.cos(echo.angle)
  const dy = Math.sin(echo.angle)
  const travelled = Math.max(0, echo.range - echo.left - back)
  // La onda nace chica en la punta del barrido y se abre mientras avanza (así sale del arma y no de los bordes): su frente
  // sale de donde golpeó la alabarda y llega a todo su tamaño tras recorrer su radio
  const full = REY_ECHO.radius * echo.size
  const start = full * REY_ECHO.start
  const radius = start + (full - start) * Math.min(1, travelled / full)
  const cx = r.sx + dx * (travelled - radius)
  const cy = r.sy + dy * (travelled - radius)
  const out: { x: number; y: number; shake: number }[] = []
  const since = (u: number, u0: number, lo: number, hi: number, v: number) => {
    const span = Math.max(1, hi - lo)
    const k = Math.floor((u - lo) / span)
    if (k === Math.floor((u0 - lo) / span) || Math.abs(v) < 0.05) return Infinity
    const past = v > 0 ? u - lo - k * span : (k + 1) * span - (u - lo)
    return past / (Math.abs(v) * echo.speed)
  }
  for (let i = 0; i < REY_ECHO.points; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / (REY_ECHO.points - 1)
    const ox = radius * (Math.cos(a) * dx - Math.sin(a) * dy)
    const oy = radius * (Math.cos(a) * dy + Math.sin(a) * dx)
    const ux = cx + ox
    const uy = cy + oy
    const fx = fold(ux, r.bx, r.bx + r.bw)
    const fy = fold(uy, r.by, r.by + r.bh)
    // Temblor: fuerte al rebotar y se apaga; de lado a lado de la onda
    const k = start / radius
    const t = Math.min(since(ux, r.sx + (ox - radius * dx) * k, r.bx, r.bx + r.bw, dx), since(uy, r.sy + (oy - radius * dy) * k, r.by, r.by + r.bh, dy))
    const shake = t < REY_ECHO.shake ? 1 - t / REY_ECHO.shake : 0
    // Sin rebotar (`t` infinito) no tiembla: sin este cuidado, 0 × sen(∞) da NaN y esa parte de la onda desaparecía
    const wobble = shake > 0 ? shake * REY_ECHO.shakeSize * echo.size * Math.sin(t * 70 + i * 1.7) : 0
    out.push({ x: fx.at - dy * fx.side * wobble, y: fy.at + dx * fy.side * wobble, shake })
  }
  return out
}

/** ¿El eco alcanza un círculo de radio `r`? `dx`/`dy` se miden desde el eco. */
/** Radio de la media onda de la alabarda: crece desde donde sale mientras avanza */
export const echoRadius = (echo: Echo): number => ALABARDA.echoStart * echo.size + (echo.range - echo.left)

/**
 * ¿La onda de la alabarda alcanza un círculo de radio `r`? La onda es media circunferencia (180°, hacia donde mira) que se
 * agranda desde el jugador; `echo.x`/`echo.y` es su punto del frente y `dx`/`dy` se miden desde ahí.
 */
export function echoHits(echo: Echo, dx: number, dy: number, r: number): boolean {
  const c = Math.cos(echo.angle)
  const s = Math.sin(echo.angle)
  const radius = echoRadius(echo)
  const forward = dx * c + dy * s + radius
  const side = -dx * s + dy * c
  if (forward < -r) return false
  return Math.abs(hypot(forward, side) - radius) <= ALABARDA.echoDepth * echo.size + r
}

/**
 * Pentagrama: cada tanto borra a todos los enemigos que se ven en pantalla (sueltan sus gemas), y también las gemas y los
 * signos de pregunta que ya estaban en el suelo, salvo que se salven por azar (las gemas, todas juntas). Solo lo afecta la espera entre ataques (como en el juego
 * en que se inspira): espera 90 s, que bajan a 60 s al nivel 8; los objetos se salvan un 10 %, 25 %, 45 % o 65 % de las veces.
 * La animación ocupa la pantalla: `frames` cuadros a `fps`, y borra en el cuadro `hitFrame` (el más brillante).
 */
/** Espinas: cuando un enemigo te golpea, recibe daño (no se dispara sola) */
export const ESPINAS = { damage: 3, damageStep: 2 }

/** Daño de las espinas: 3 en el primer nivel y 2 más por cada nivel */
export function espinasStats(level: number): { damage: number } {
  return { damage: ESPINAS.damage + ESPINAS.damageStep * Math.max(0, level - 1) }
}

export const PENTAGRAMA = { interval: 90, frames: 9, fps: 20, hitFrame: 4 }

/**
 * Reloj de arena en el Pentagrama y la Profecía sangrienta: cada nivel les acorta la espera más que a las otras armas. Con el
 * Reloj al máximo (5, entre el de la partida y el de la Tienda): el Pentagrama a nivel 8 (60 s) queda en 15 s y la Luna (60 s), en 12 s.
 */
export const ERASER_RELOJ_PER_LEVEL = { pentagrama: 0.15, luna: 0.16 }

export function pentagramaStats(level: number): { interval: number; spare: number } {
  const less = (level >= 2 ? 10 : 0) + (level >= 4 ? 10 : 0) + (level >= 6 ? 5 : 0) + (level >= 8 ? 5 : 0)
  return { interval: PENTAGRAMA.interval - less, spare: level >= 7 ? 0.65 : level >= 5 ? 0.45 : level >= 3 ? 0.25 : 0.1 }
}

/**
 * Profecía sangrienta (id `luna`; evolución del Pentagrama, con Sabiduría): cada 60 s mata a todos los enemigos que se ven (sí sueltan sus
 * gemas) y atrae toda la experiencia del mapa. No borra objetos.
 */
export const LUNA = { interval: 60, frames: 12, fps: 17, hitFrame: 8 }

/** Segundos de la animación hasta el borrado */
export const eraseDelay = (id: WeaponId) => (id === 'luna' ? LUNA.hitFrame / LUNA.fps : PENTAGRAMA.hitFrame / PENTAGRAMA.fps)

/** Destello al mejorar un arma: lo que dura en pantalla, en segundos de juego */
export const LEVEL_FLASH_TIME = 0.9

export interface LevelFlash {
  weapon: WeaponId
  /** Reloj del juego cuando se eligió la mejora */
  at: number
}

/**
 * Empujón de cada arma: cuántos píxeles retrocede un enemigo por golpe (se reparte en unas décimas de segundo). Las armas
 * que pegan muy seguido o a muchos a la vez empujan poco; la flecha, que pega de a un golpe fuerte, es la que más empuja.
 */
export const KNOCKBACK: Record<WeaponId, number> = {
  arco: 34,
  tajo: 20,
  rayo: 14,
  kunai: 8,
  sigilo: 40,
  espinas: 30,
  /** Solo el estallido al caer empuja; el fuego del suelo no */
  antorcha: 18,
  alabarda: 26,
  /** Borran: no empujan */
  pentagrama: 0,
  luna: 0,
  sol: 12,
  lunar: 10,
  /** El Eclipse empuja fuerte */
  eclipse: 44,
  compuesto: 40,
  gemelos: 8,
  vampirica: 20,
  /** La tormenta atrae: su golpe casi no empuja */
  tormenta: 4,
  hacha: 24,
  /** Pasa por encima de todos: apenas los mueve */
  calavera: 6,
  guinda: 16,
  platano: 14,
  /** Solo quema */
  camino: 0,
  verdugo: 30,
  /** La Alabarda del rey empuja mucho, con el barrido y con los ecos */
  rey: 70,
  coro: 8,
  juramento: 40,
  averno: 0,
}

export const createWeapon = (id: WeaponId): Weapon => ({ id, level: 1, cooldown: 0, firedAt: -Infinity, swings: [], queue: [], sigil: null, erased: true })

/** ¿Un abanico de radio `radius`, de `from` a `to` grados, alcanza un círculo de radio `r`? `forward` y `down` se miden desde su centro. */
function fanHits(forward: number, down: number, r: number, radius: number, from: number, to: number): boolean {
  const distance = hypot(forward, down)
  if (distance <= r) return true
  if (distance > radius + r) return false
  const angle = (Math.atan2(down, forward) * 180) / Math.PI
  const slack = (Math.asin(r / distance) * 180) / Math.PI
  return angle >= from - slack && angle <= to + slack
}

/** ¿El tajo alcanza un círculo de radio `r`? `forward` y `down` se miden desde el centro del abanico; `size`, el área. */
export function slashHits(forward: number, down: number, r: number, size = 1): boolean {
  return fanHits(forward, down, r, SLASH.radius * size, SLASH.from, SLASH.to)
}

/** ¿El golpe (tajo o alabarda) de un jugador en (`px`, `py`) alcanza un círculo de radio `r` en (`x`, `y`)? */
export function swingHits(swing: Swing, px: number, py: number, x: number, y: number, r: number): boolean {
  if (swing.full) return hypot(x - px, y - (py + SLASH.originY)) <= SLASH.radius * swing.size + r
  if (swing.angle === undefined) {
    return slashHits((x - (px + SLASH.originX * swing.facing)) * swing.facing, y - (py + SLASH.originY), r, swing.size)
  }
  const dx = x - px
  const dy = y - (py + ALABARDA.originY)
  const c = Math.cos(swing.angle)
  const s = Math.sin(swing.angle)
  const from = swing.spread !== undefined ? -swing.spread : ALABARDA.from
  const to = swing.spread !== undefined ? swing.spread : ALABARDA.to
  return fanHits(dx * c + dy * s, -dx * s + dy * c, r, ALABARDA.radius * swing.size, from, to)
}
