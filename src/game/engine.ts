// Simulación del juego: sin React ni DOM, solo datos y reglas. El tiempo del juego (`clock`) solo avanza dentro de
// `step`, así que pausar (no llamar a `step`) congela también los cooldowns.
import { armorFull, bonusOf, wisdomOf, evolutionOf, addPassive, EVOLUTIONS, buildChoices, LUCKY_CHEST, luckyExtras, MASTERY_IDS, MAX_PASSIVES, MAX_WEAPONS, MAXED_LEVEL, offerChoices, PASSIVES, passiveBonus, WEAPONS, type Choice, type Mastery, type MasteryId, type Passive, type PassiveBonus, type PassiveId } from './upgrades'
import { attackSpeedAt, BEER, beerPeriod, growthAt, statsOf } from './characters'
import { ashore, blocked } from './obstacles'
import { inWater, onDock, pondsIn, shoreOf } from './ponds'
import { MAP_RULES, type BossKind, type MapId, type WaveKind } from './maps'
import type { SoundId } from '../lib/audio'
import { sound } from './sound'
import { callMerchant, createMerchant, leaveMerchant, shopperOf, updateMerchant, type Merchant } from './merchant'
import { Grid, hypot } from './grid'
import { type Banana, bananaAt, bananaLead, type Blast, BLAST_TIME, PLATANO, platanoStats, type Stuck, ANTORCHA, antorchaStats, CAMINO, caminoStats, type Flame, espinasStats, fireHits, type Fire, type Torch, createWeapon, KNOCKBACK, ARCO, arcoStats, KUNAI, kunaiStats, LEVEL_FLASH_TIME, RAYO_DELAY, RAYO_TIME, rayoStats, sigilHits, SIGILO, sigiloStats, SLASH, slashStats, swingHits, ALABARDA, alabardaStats, HACHA, hachaStats, VERDUGO, verdugoStats, REY, reyStats, REY_ECHO, MAX_ECHOES, reyEchoPoints, echoRadius, type Axe, CALAVERA, calaveraStats, CORO, JURAMENTO, juramentoStats, AVERNO, moveSkull, GUINDA, guindaStats, type Ball, type Skull, echoHits, type Echo, eraseDelay, ERASER_RELOJ_PER_LEVEL, LUNA, pentagramaStats, SWING_DELAY, ECLIPSE_BURN, isOrbital, COMPUESTO, compuestoStats, gemelosStats, VAMPIRICA, TORMENTA, STORM_FIRST, STORM_SECOND, STORM_TIME, ORBIT_HIT_EVERY, ORBIT_OFFSET_Y, ENEMY_HEAD, ORBITALS, orbHits, orbitalStats, orbPosition, orbScale, type OrbitalId, type Kunai, type LevelFlash, type Sigil, type Strike, type Weapon, type WeaponId } from './weapons'

/** Velocidad base del jugador (la pasiva Botas la multiplica) */
export const PLAYER_SPEED = 230
export const PLAYER_RADIUS = 18
/** Cuánto sobresale el dibujo por arriba y por abajo del centro: no puede salirse del campo */
const PLAYER_TOP = 52
const PLAYER_BOTTOM = 28
/** Vida máxima base (el Amuleto del enamorado la aumenta: usar `maxHealth(player)` para la real) */
export const MAX_HEALTH = 100

/** Velocidad de los enemigos al empezar (la mitad que la del jugador) y cuánto suma por minuto de partida, sin tope */
export const ENEMY_SPEED = 110
export const ENEMY_SPEED_PER_MINUTE = 5
/** Cuervo: el enemigo inicial. Muere de un golpe al empezar y vuela más rápido que los demás: al principio 60 px/s más
 * y, a lo largo de los primeros 4 minutos, va subiendo hasta 110 px/s más */
export const RAVEN_HP = 1
const RAVEN_EXTRA_START = 60
const RAVEN_EXTRA_SPEED = 110
const RAVEN_EXTRA_RAMP = 240
export const ravenExtraSpeed = (clock: number): number => RAVEN_EXTRA_START + (RAVEN_EXTRA_SPEED - RAVEN_EXTRA_START) * Math.min(1, clock / RAVEN_EXTRA_RAMP)
/**
 * Oleadas: cada 90 s entran muchos enemigos juntos por un borde. 25 y +5 por cada oleada que pasó; desde la séptima crecen
 * cada vez más (la 10 trae 78; la 20, 218; la 30, 458). De los que aguantan más vienen menos (`WAVE_SHARE`). Con las que
 * ya hay, no pasan de `WAVE_ROOM` veces el tope de vivos.
 */
export const WAVE_INTERVAL = 90
const WAVE_BASE = 25
const WAVE_GROWTH = 5
const WAVE_SURGE = { from: 6, times: 0.5 }
const WAVE_SHARE = { cuervo: 1, zombie: 0.8, ghost: 0.8, esqueleto: 0.4 }
const WAVE_ROOM = 1.3
export const waveSize = (number: number): number => WAVE_BASE + WAVE_GROWTH * (number - 1) + WAVE_SURGE.times * Math.max(0, number - WAVE_SURGE.from) ** 2
/** De qué es cada oleada: la lista del mapa, dando vueltas */
export const waveKind = (map: MapId, number: number): WaveKind => MAP_RULES[map].waves[(number - 1) % MAP_RULES[map].waves.length]
/** Zombis (y en otros mapas, fantasmas) entran de a poco: nada hasta el minuto 1 y a los 4 minutos son el 60 % de los que aparecen */
const OTHERS_START = 60
const OTHERS_RAMP = 180
const OTHERS_SHARE = 0.6
/** Velocidad de los enemigos a los `clock` segundos de partida */
export const enemySpeed = (clock: number): number => ENEMY_SPEED + (ENEMY_SPEED_PER_MINUTE * clock) / 60
export const ENEMY_HP = 4
export const ENEMY_DAMAGE = 4
/**
 * Lo que saca cada golpe (antes de la Armadura): sube con los minutos y cada vez más rápido. 4 al empezar, 6,6 a los 10
 * minutos, 10 a los 20, 15 a los 30, 24 a los 45 y 36 a los 60; sin tope.
 */
const DAMAGE_PER_MINUTE = 0.2
const DAMAGE_PER_MINUTE_SQUARED = 1 / 180
export const enemyDamage = (clock: number): number => {
  const minutes = clock / 60
  return ENEMY_DAMAGE + DAMAGE_PER_MINUTE * minutes + DAMAGE_PER_MINUTE_SQUARED * minutes * minutes
}
/** Radio de colisión: igual que el del jugador, porque ahora el dibujo de los enemigos mide lo mismo */
export const ENEMY_RADIUS = 18
export const ENEMY_HIT_INTERVAL = 0.85
export const ENEMY_CONTACT = PLAYER_RADIUS + ENEMY_RADIUS
/** Esqueleto con escudo: entra desde este minuto, es esta parte de los que no son cuervos, camina más lento y aguanta más */
const SKELETON = { start: 5 * 60, share: 0.15, hp: 4, speed: 0.7 }
/**
 * Sepulturero, el jefe: llega cada `every` segundos (si el anterior sigue vivo, ese turno se pierde). Al llegar, un cerco
 * de esqueletos rodea la pantalla y no deja salir hasta que el jefe muere; si tarda, llegan más cercos (ver `RING`). `hp`: su vida, en veces la de un zombi de ese
 * minuto, y crece más que ellos con cada visita (a los 10 minutos, 40 zombis; a los 20, 121; a los 30, 232), por cada jugador encerrado; `wall`: la de
 * cada esqueleto del cerco, en veces la de un zombi; `wallDamage`: cuánto pega cada uno (tocan varios a la vez); `xp`: la experiencia, en
 * lo que dan tantos zombis.
 */
export const BOSS = { every: 10 * 60, hp: 40, growth: 1.6, wall: 12, wallDamage: 0.5, speed: 0.8, damage: 3, radius: 55, xp: 25 }
const bossTimes = (clock: number): number => BOSS.hp * Math.max(1, clock / BOSS.every) ** BOSS.growth
/** Rey esqueleto: el jefe del Salón del Castillo (también pasa por el Bosque maldito). `every`: de qué minuto es su ficha; `hp` y `xp`, en veces lo del Sepulturero */
export const KING = { every: 30 * 60, hp: 2, xp: 2, speed: 0.9, radius: 60 }
/** Árbol maldito: el jefe del Bosque maldito (lo mismo que `KING`). Además ataca con raíces, ver `ROOTS` */
export const TREE = { every: 30 * 60, hp: 2.6, xp: 2.6, speed: 0.75, radius: 62 }
/**
 * Raíces del Árbol maldito: cada `every` segundos (`fury` con menos de media vida) marca óvalos de `rx` × `ry` en el suelo,
 * uno en cada jugador a menos de `reach` y `extra` alrededor (`furyExtra` con furia); a los `warn` segundos brotan y le pegan una vez a quien siga
 * adentro (`damage`, en golpes de enemigo común). Quedan a la vista `stay` segundos.
 */
export const ROOTS = { every: 5, fury: 3.4, first: 3, warn: 1.15, stay: 0.95, rx: 85, ry: 38, reach: 1000, extra: 4, furyExtra: 7, near: 120, far: 340, damage: 1.6 }
/** La Llorona: el jefe del Pantano de las Ánimas (lo mismo que `KING`). Flota sobre el agua. Además grita, ver `WAIL`; con menos de `fade` de su vida se vuelve transparente y corre `rush` veces más */
export const LLORONA = { every: 30 * 60, hp: 3.4, xp: 3.4, speed: 0.85, radius: 55, fade: 0.35, rush: 1.45 }
/**
 * Grito de La Llorona: con alguien a menos de `range`, cada `every` segundos (`fury` ya transparente) se planta y marca un óvalo de `rx` × `ry`
 * a sus pies; a los `warn` segundos grita: lastima a quien siga adentro (`damage`, en golpes de enemigo común) y lo deja caminando a `slow` de su
 * velocidad por `slowFor` segundos. Se ve `stay` segundos. Cada `call` segundos llama a `drowned` Ahogados (`callFury` ya transparente).
 */
export const WAIL = { every: 7, fury: 4.8, first: 3, range: 480, warn: 1.4, stay: 0.8, rx: 360, ry: 235, damage: 1.5, slow: 0.5, slowFor: 3, call: 9, callFury: 6, drowned: 6, most: 40 }
const bossTimesOf: Record<BossKind, { hp: number; xp: number }> = { sepulturero: { hp: 1, xp: 1 }, rey: KING, arbol: TREE, llorona: LLORONA }
/**
 * Ahogado: sale del agua de una laguna que se vea, cerca de un jugador (nunca a menos de `near`), y tarda `emerge` segundos en salir: mientras
 * tanto no camina ni pega. Es el único que camina por el agua, más lento (`wade`). `hp`: en veces la de un zombi; `max`: cuántos hay a la vez.
 */
export const DROWNED = { start: 60, hp: 1.6, speed: 0.92, wade: 0.6, emerge: 1.3, near: 170, far: 1100, max: 90 }
/** Los que caminan rodean las lagunas, los arbustos y las rejas; estos no: vuelan, flotan o son del agua */
export const overWater = (kind: EnemyKind): boolean => kind === 'cuervo' || kind === 'ghost' || kind === 'llorona' || kind === 'ahogado' || kind === 'cerco'
/** Los pies, a esta distancia del centro: con eso se mide si alguien pisa el agua; y a cuánto de la orilla queda */
export const FEET = 24
const SHORE = 6
/**
 * Cazador maldito: enemigo a distancia. Camina como los demás, pero a menos de `range` se planta, apunta `aim` segundos y
 * tira una flecha hacia donde está el jugador en ese momento; queda quieto `rest` y sigue. `every`: entre un tiro y otro;
 * `hp`: en veces la de un zombi; `flight`: hasta dónde llega la flecha; `max`: cuántos hay a la vez como mucho.
 */
export const HUNTER = { start: 2 * 60, hp: 1.5, speed: 0.85, range: 580, aim: 0.85, rest: 0.4, every: 3.6, arrow: 300, flight: 860, hit: 10, damage: 1, max: 12 }
/**
 * Mientras el jefe siga vivo, cada `every` segundos aparece otro cerco alrededor de cada jugador: si se escapó, uno entero;
 * si sigue encerrado, uno `shrink` veces más chico (hasta `min`). Cada jugador tiene como mucho `max` a la vez: el más viejo se deshace.
 */
export const RING = { every: 30, shrink: 0.85, min: 0.62, max: 3 }
export const isBoss = (kind: EnemyKind): boolean => kind === 'sepulturero' || kind === 'rey' || kind === 'arbol' || kind === 'llorona'
/** Separación entre los esqueletos del cerco: menos que el ancho del jugador más el de uno, así no se pasa entre medio */
const WALL_GAP = 46
/** Radio del cuerpo de cada tipo */
export const radiusOf = (kind: EnemyKind): number => (kind === 'sepulturero' ? BOSS.radius : kind === 'rey' ? KING.radius : kind === 'arbol' ? TREE.radius : kind === 'llorona' ? LLORONA.radius : ENEMY_RADIUS)
/** Distancia a la que cada tipo toca al jugador */
export const contactOf = (kind: EnemyKind): number => PLAYER_RADIUS + radiusOf(kind)
/** No los mueve nada: ni empujones ni la atracción de la Tormenta */
const heavy = (kind: EnemyKind): boolean => isBoss(kind) || kind === 'cerco'
/** Velocidad de cada tipo a los `clock` segundos de partida (el cerco está quieto) */
export const walkSpeedOf = (kind: EnemyKind, clock: number): number => {
  if (kind === 'cerco') return 0
  const base = enemySpeed(clock)
  if (kind === 'cuervo') return base + ravenExtraSpeed(clock)
  return kind === 'esqueleto' ? base * SKELETON.speed : kind === 'sepulturero' ? base * BOSS.speed : kind === 'rey' ? base * KING.speed : kind === 'arbol' ? base * TREE.speed : kind === 'cazador' ? base * HUNTER.speed : kind === 'ahogado' ? base * DROWNED.speed : kind === 'llorona' ? base * LLORONA.speed : base
}
export const SPAWN_INTERVAL = 1
/**
 * Dificultad por tiempo de partida. Aparición: +11,3 % de frecuencia cada 40 s. Vida: crece cada vez más rápido, 1,5 por
 * minuto más 0,04 por minuto al cuadrado. Las dos se multiplican por `ramp`: igual durante los primeros 30 s y, de ahí, sube
 * hasta el doble a los 2 minutos (a los 10 minutos, unos 10 por segundo con 46 de vida; a los 30, el tope de 1000 vivos
 * con 174 de vida).
 */
const RAMP_START = 30
const RAMP_SECONDS = 90
const RAMP_MAX = 2
const ramp = (clock: number): number => 1 + (RAMP_MAX - 1) * Math.min(1, Math.max(0, (clock - RAMP_START) / RAMP_SECONDS))
/**
 * Tramo final: desde el minuto 27, cada minuto suma un 4 % de vida y de frecuencia de aparición sobre lo que ya crecían
 * (a los 30, 12 % más; a los 45, 72 %; a los 60, 132 %), y el tope de vivos sube de 1000 a 1250 en 10 minutos.
 */
const LATE_START = 27
const LATE_PER_MINUTE = 0.04
const LATE_ENEMIES = 250
const LATE_ENEMIES_MINUTES = 10
const lateMinutes = (clock: number): number => Math.max(0, clock / 60 - LATE_START)
const late = (clock: number): number => 1 + LATE_PER_MINUTE * lateMinutes(clock)
const SPAWN_STEP_SECONDS = 40
const SPAWN_RATE_PER_STEP = 1.113
const HP_PER_MINUTE = 1.5
const HP_PER_MINUTE_SQUARED = 0.04
/** Tope de enemigos vivos a la vez (por rendimiento y por lo que viaja en red): si se llega, no aparecen más hasta que mueran */
const MAX_ENEMIES = 1000
const maxEnemies = (clock: number): number => MAX_ENEMIES + Math.round(LATE_ENEMIES * Math.min(1, lateMinutes(clock) / LATE_ENEMIES_MINUTES))
/** Como mucho tantas apariciones por jugador en un mismo paso (si el paso fue largo, el resto se pierde) */
const MAX_SPAWNS_PER_STEP = 12
/** Vida que gana un enemigo con el tiempo; el cuervo gana la mitad */
const hpGrowth = (clock: number): number => {
  const minutes = clock / 60
  return (HP_PER_MINUTE * minutes + HP_PER_MINUTE_SQUARED * minutes * minutes) * ramp(clock) * late(clock)
}
/** Vida con que aparece un enemigo a los `clock` segundos de partida */
export const enemyHp = (clock: number): number => ENEMY_HP + Math.floor(hpGrowth(clock))
/** Segundos entre apariciones a los `clock` segundos de partida */
export const spawnInterval = (clock: number): number => SPAWN_INTERVAL / SPAWN_RATE_PER_STEP ** Math.floor(clock / SPAWN_STEP_SECONDS) / ramp(clock) / late(clock)
/**
 * Ficha de cada enemigo para el Bestiario: lo que tiene al aparecer en el minuto 0 y cuánto gana con el tiempo de
 * partida (los enemigos no tienen nivel: se hacen más fuertes a medida que pasan los minutos). Sale de las mismas
 * constantes que usa el juego.
 */
export const ENEMY_INFO: Record<Exclude<EnemyKind, 'cerco'>, { name: string; hp: number; damage: number; speed: number; hpPerMinute: number; speedPerMinute: number; note?: string }> = {
  cuervo: {
    name: 'Cuervo',
    hp: RAVEN_HP,
    damage: ENEMY_DAMAGE,
    speed: ENEMY_SPEED + RAVEN_EXTRA_START,
    hpPerMinute: HP_PER_MINUTE / 2,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE,
    note: `Los primeros ${RAVEN_EXTRA_RAMP / 60} minutos acelera además ${(((RAVEN_EXTRA_SPEED - RAVEN_EXTRA_START) * 60) / RAVEN_EXTRA_RAMP).toLocaleString('es-AR')} por minuto. Llega en bandadas.`,
  },
  zombie: { name: 'Zombi', hp: ENEMY_HP, damage: ENEMY_DAMAGE, speed: ENEMY_SPEED, hpPerMinute: HP_PER_MINUTE, speedPerMinute: ENEMY_SPEED_PER_MINUTE, note: 'Su vida sube cada vez más rápido con los minutos.' },
  ghost: { name: 'Fantasma', hp: ENEMY_HP, damage: ENEMY_DAMAGE, speed: ENEMY_SPEED, hpPerMinute: HP_PER_MINUTE, speedPerMinute: ENEMY_SPEED_PER_MINUTE, note: 'Su vida sube cada vez más rápido con los minutos.' },
  esqueleto: {
    name: 'Esqueleto con escudo',
    hp: ENEMY_HP * SKELETON.hp,
    damage: ENEMY_DAMAGE,
    speed: Math.round(ENEMY_SPEED * SKELETON.speed),
    hpPerMinute: HP_PER_MINUTE * SKELETON.hp,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * SKELETON.speed,
    note: `Lento, pero aguanta ${SKELETON.hp} veces más que un zombi. Aparece desde el minuto ${SKELETON.start / 60}.`,
  },
  sepulturero: {
    name: 'Sepulturero',
    hp: enemyHp(BOSS.every) * BOSS.hp,
    damage: ENEMY_DAMAGE * BOSS.damage,
    speed: Math.round(ENEMY_SPEED * BOSS.speed),
    hpPerMinute: 0,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * BOSS.speed,
    note: `Jefe. Esa es su vida en el minuto ${BOSS.every / 60}; crece mucho en cada visita. Llega cada ${BOSS.every / 60} minutos con un cerco de esqueletos que no deja salir hasta que muere; si tardás, llegan más cercos. Suelta un signo de pregunta.`,
  },
  rey: {
    name: 'Rey esqueleto',
    hp: enemyHp(KING.every) * Math.round(bossTimes(KING.every) * KING.hp),
    damage: ENEMY_DAMAGE * BOSS.damage,
    speed: Math.round(ENEMY_SPEED * KING.speed),
    hpPerMinute: 0,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * KING.speed,
    note: `Jefe del Salón del Castillo. Esa es su vida en el minuto ${KING.every / 60}: el doble que la del Sepulturero. Llega cada ${KING.every / 60} minutos en su lugar, con sus mismos cercos; en el Bosque maldito y en el Pantano de las Ánimas aparece antes. Suelta un signo de pregunta.`,
  },
  cazador: {
    name: 'Cazador maldito',
    hp: ENEMY_HP * HUNTER.hp,
    damage: ENEMY_DAMAGE * HUNTER.damage,
    speed: Math.round(ENEMY_SPEED * HUNTER.speed),
    hpPerMinute: HP_PER_MINUTE * HUNTER.hp,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * HUNTER.speed,
    note: `Ataca de lejos: se planta, tensa el arco y tira una flecha. Si te movés, la esquivás. Aparece desde el minuto ${HUNTER.start / 60}.`,
  },
  arbol: {
    name: 'Árbol maldito',
    hp: enemyHp(TREE.every) * Math.round(bossTimes(TREE.every) * TREE.hp),
    damage: ENEMY_DAMAGE * BOSS.damage,
    speed: Math.round(ENEMY_SPEED * TREE.speed),
    hpPerMinute: 0,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * TREE.speed,
    note: `Jefe del Bosque maldito. Esa es su vida en el minuto ${TREE.every / 60}. Marca óvalos en el suelo: salí antes de que broten las raíces. Con menos de media vida ataca más seguido. Trae los mismos cercos que los demás jefes y suelta un signo de pregunta.`,
  },
  ahogado: {
    name: 'Ahogado',
    hp: ENEMY_HP * DROWNED.hp,
    damage: ENEMY_DAMAGE,
    speed: Math.round(ENEMY_SPEED * DROWNED.speed),
    hpPerMinute: HP_PER_MINUTE * DROWNED.hp,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * DROWNED.speed,
    note: `Sale del agua de las lagunas, cerca tuyo. Es el único que camina por el agua, aunque ahí va más lento.`,
  },
  llorona: {
    name: 'La Llorona',
    hp: enemyHp(LLORONA.every) * Math.round(bossTimes(LLORONA.every) * LLORONA.hp),
    damage: ENEMY_DAMAGE * BOSS.damage,
    speed: Math.round(ENEMY_SPEED * LLORONA.speed),
    hpPerMinute: 0,
    speedPerMinute: ENEMY_SPEED_PER_MINUTE * LLORONA.speed,
    note: `Jefa del Pantano de las Ánimas. Esa es su vida en el minuto ${LLORONA.every / 60}. Marca un círculo y grita: si te agarra adentro, te lastima y caminás más lento ${WAIL.slowFor} segundos. Llama a los Ahogados y, con poca vida, se vuelve transparente y corre más. Trae los mismos cercos que los demás jefes y suelta un signo de pregunta.`,
  },
}

/** Los enemigos aparecen justo afuera de lo que se ve, a esta distancia del borde de la pantalla */
export const SPAWN_MARGIN = 40
/** Un enemigo que queda más lejos que esto del jugador (más allá de la pantalla) desaparece */
const DESPAWN_EXTRA = 300

/** El mapa mide esto veces el tamaño de la pantalla al empezar la partida, a lo ancho y a lo alto */
export const WORLD_SCALE = 10

/** Gemas de experiencia: la mata suelta una que vale GEM_VALUE por cada punto de vida máxima del enemigo; el jugador la atrae al acercarse y la recoge al tocarla */
export const GEM_VALUE = 1
/** Tope de gemas sueltas en el mapa: pasado esto, cada gema nueva se queda con el valor de la más vieja que no se ve
 * (en partidas largas se juntaban miles por todo el mapa y frenaban el juego) */
const MAX_GEMS = 400
/** Gemas azules en la pantalla de un jugador a partir de las cuales la experiencia de lo que muere ahí se junta en una sola
 * gema roja (muchas gemas dibujadas a la vez bajaban los cuadros por segundo) */
const SCREEN_GEMS = 120
/** Radio base con que se atraen las gemas (la pasiva Imán lo multiplica) */
export const GEM_MAGNET = 90
export const GEM_SPEED = 340
/** Velocidad de las gemas que atrae la Profecía sangrienta */
const GEM_PULL_SPEED = 1300
export const GEM_PICKUP = PLAYER_RADIUS
/**
 * Experiencia que hace falta para pasar del nivel `level` al siguiente: sube cada vez más (nivel 1: 9; nivel 2: 27;
 * nivel 3: 54; nivel 4: 90; nivel 5: 135…). `XP_PACE` es el ritmo: la experiencia que se junta crece con el tiempo, así que
 * para subir un 15 % más lento que con 1 cada nivel tiene que pedir un 50 % más (con 1,15 apenas se nota: un 5 a 8 %).
 */
const XP_PACE = 1.5
export const xpForNext = (level: number) => Math.round(3 * XP_PACE * level * (level + 1))

/** Empujón: la velocidad del retroceso se apaga a este ritmo (por segundo); el recorrido total es fuerza / ritmo */
const KNOCK_DECAY = 12
/** Velocidad (px/s) con que el sigilo echa hacia afuera a quien lo toca, entre golpe y golpe: menos que la de los
 * enemigos (110), así frena su avance sin hacer de pared */
const SIGIL_REPEL = 60
/** Cuándo golpeó el sigilo a cada enemigo por última vez (por sigilo lanzado; no viaja en red) */
const sigilHitAt = new WeakMap<Sigil, WeakMap<Enemy, number>>()
/** Lo que dura el destello rojo al recibir un golpe: el jugador lo nota bien, los enemigos (que reciben muchos) apenas */
export const PLAYER_HURT_TIME = 0.28
export const ENEMY_HURT_TIME = 0.1
/** Lo que se sigue viendo, en rojo y apagándose, un enemigo que murió de un golpe (si no, el de un solo golpe nunca se pone rojo) */
export const DEATH_TIME = 0.16
/** Lo que duran las partículas que suelta un enemigo al morir (el muerto queda en la lista hasta entonces) */
export const BURST_TIME = 0.45
/** Lo que se ve cada golpe (número de daño y destello del crítico) y cuántos se guardan como mucho */
export const HIT_TIME = 0.8
const MAX_HITS = 300
/** Un golpe a un enemigo, para dibujar su número de daño y, si fue crítico, su destello */
export interface Hit {
  x: number
  y: number
  amount: number
  crit: boolean
  at: number
  /** A qué enemigo, para juntar sus números (no viaja en red) */
  who?: number
  /** Ya tiene su número en pantalla (lo anota el dibujo) */
  shown?: boolean
}

/** Enemigo que acaba de morir: solo para dibujarlo un instante en rojo */
export interface Dying {
  kind: EnemyKind
  x: number
  y: number
  phase: number
  /** Reloj del juego en que murió */
  at: number
}
/** Un crítico pega esto veces más */
export const CRIT_MULTIPLIER = 2
/** Ejecutor: cuenta contra enemigos con esta parte de su vida o menos; Rabia: empieza con esta parte de la vida o menos */
const EXECUTE_BELOW = 0.5
const RAGE_BELOW = 0.5
/** Tumba bendita: con cuánta vida se levanta y cuántos segundos no recibe daño */
const GRAVE_HEALTH = 0.5
const GRAVE_SHIELD = 2

/** Signos de pregunta: los sueltan los jefes. Dan un nivel de un arma o pasiva que ya se tenga en la partida (ver `openChest`) */
export const CHEST_PICKUP = PLAYER_RADIUS + 22
/** Cuánto se ve sobre el jugador lo que le dio un signo de pregunta, y cuánto se ve la primera parte (el signo que gira y se abre) */
export const FIND_TIME = 2.6
export const FIND_OPEN = 0.7

export interface Chest {
  x: number
  y: number
}

/** Lo que dio un signo de pregunta: un arma o pasiva y a qué nivel llegó, o monedas si ya no quedaba nada para subir */
export interface Find {
  id: WeaponId | PassiveId | 'monedas'
  level: number
  at: number
  /** Es una de Maestría recién juntada (`level`: cuántas de esa lleva en la partida) */
  mastery?: boolean
  /** Era de Armadura, pero ya estaba al máximo: esta se dio en su lugar */
  full?: boolean
}
/** Cuánto se ve el aviso de una de Maestría (más si hay que leer que la de Armadura está al máximo) */
export const masteryFind = (find: Pick<Find, 'full'>): number => (find.full ? 2.6 : 1.3)

/**
 * Maestría: siempre hay `RELICS` pasivas repartidas por el mapa. Se juntan solo tocándolas (ni el Imán ni ningún arma las acerca), no
 * cambian la partida en curso y quedan guardadas en el personaje: cada una suma un poco (ver `MASTERY_GAIN`).
 */
export const RELICS = 10
export const RELIC_PICKUP = PLAYER_RADIUS + 20
export interface Relic {
  x: number
  y: number
  id: MasteryId
}
/** La nueva cae lejos de los jugadores y de las demás, si encuentra lugar */
const RELIC_AWAY = 1300
const RELIC_APART = 1000
const RELIC_EDGE = 140

export interface Gem {
  x: number
  y: number
  value: number
  /** La Profecía sangrienta la atrae: va hacia el jugador en pie más cercano esté donde esté */
  pull?: boolean
  /** Gema roja: junta la experiencia de lo que muere mientras hay demasiadas gemas azules en esa pantalla */
  red?: boolean
}

/** Manzana: la suelta muy de vez en cuando un enemigo al morir; cura al que la toca */
export interface Apple {
  x: number
  y: number
  /** El Eclipse la tocó: va hacia el jugador en pie más cercano */
  pull?: boolean
}
/** Probabilidad de que un enemigo suelte una manzana al morir */
export const APPLE_CHANCE = 0.003
/** Parte de la vida máxima que cura la manzana */
export const APPLE_HEAL = 0.8
/** Imán del suelo: cae como la manzana y, al tocarlo, toda la experiencia del mapa va hacia los jugadores */
export const MAGNET_CHANCE = 0.00075
/** Como mucho una manzana cada tanto (s) y un imán cada tanto; en el mapa, a lo sumo tantas: si cae otra, se va la más vieja */
const APPLE_EVERY = 15
const MAGNET_EVERY = 45
const MAX_APPLES = 15
const MAX_MAGNETS = 5
/** Las manzanas se juntan con tocarlas con cualquier parte del cuerpo (la cabeza incluida): hasta acá del centro a los
 * costados, y hasta acá por arriba y por abajo (el dibujo del personaje sobresale PLAYER_TOP por arriba) */
const APPLE_REACH_X = PLAYER_RADIUS + 16
const APPLE_REACH_UP = PLAYER_TOP + 14
const APPLE_REACH_DOWN = PLAYER_BOTTOM + 12
/** Monedas: las suelta esta parte de los enemigos al morir; se juntan como las gemas y se suman a la cuenta al terminar */
export const COIN_CHANCE = 0.035
/** Monedas que suelta un jefe, y las de los que llegan cada 30 minutos */
const BOSS_COINS = 50
/**
 * Élites: un enemigo común con aura y mejores números. Llega uno por jugador en pie cada `every` segundos (desde `start`;
 * cada `least` como mínimo, a medida que pasan los minutos), con `max` a la vez. Al morir suelta `coins` monedas, y su
 * experiencia sale de su vida, como la de todos.
 */
export const ELITE = { start: 120, every: 40, least: 20, faster: 0.7, max: 6, hp: 6, damage: 1.6, speed: 1.15, knock: 0.5, coins: 3, size: 1.35 }
const KING_COINS = 100

/** Flecha en vuelo */
export interface Projectile {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  /** Daño que le queda: cada golpe gasta lo que le saca al enemigo y, al agotarse, la flecha desaparece */
  damage: number
  /** Ya golpeados: no los golpea dos veces */
  hit: Enemy[]
  /** Flecha del Arco compuesto (siempre crítico) */
  compuesto?: boolean
  /** Enemigos que todavía atraviesa sin gastar daño (Punta de obsidiana) */
  pierce: number
}

/** `cerco`: los esqueletos que encierran al jugador mientras vive el jefe; no caminan y no tienen ficha en el Bestiario */
export type EnemyKind = 'zombie' | 'ghost' | 'cuervo' | 'esqueleto' | 'sepulturero' | 'cerco' | 'rey' | 'cazador' | 'arbol' | 'ahogado' | 'llorona'

/** Cerco del jefe: una elipse alrededor de los jugadores encerrados */
export interface Arena {
  id: number
  /** El jefe que encierra (su `arena`): al morir, se abren todos sus cercos */
  boss: number
  /** Tamaño respecto del primero (1) */
  scale: number
  x: number
  y: number
  rx: number
  ry: number
}

export interface Enemy {
  /** Único en la partida (en red, para seguir a cada enemigo entre una foto y la siguiente) */
  id: number
  /** Monedas que suelta al morir (los jefes) */
  coins?: number
  kind: EnemyKind
  /** Jefe: cuándo llegó (no viaja en red) */
  bornAt?: number
  /** Élite (ver `ELITE`) */
  elite?: boolean
  x: number
  y: number
  hp: number
  /** Vida con la que apareció (para la barra) */
  maxHp: number
  /** Segundos de juego que faltan para que este enemigo pueda volver a golpear */
  hitCooldown: number
  /** Entre 0 y 1: desfasa su animación para que no caminen todos al mismo paso */
  phase: number
  /** Velocidad del empujón que está recibiendo (px/s); se apaga sola */
  kx: number
  ky: number
  /** Reloj del juego del último golpe recibido (para el destello rojo) */
  hurtAt: number
  /** Jefe y cerco: a qué encierro pertenecen (no viaja en red) */
  arena?: number
  /** Quemadura del Eclipse: cuánto pega, cuándo pega la próxima, hasta cuándo dura y quién la dejó (no viaja en red) */
  /** Daño que sigue con el tiempo (quemadura del Eclipse, sangrado de la Espada vampírica): `damage` cada `every` segundos */
  dot?: { damage: number; next: number; every: number; until: number; by: Player; weapon: WeaponId }
  /** Frenado (Juramento eterno, Senda del averno): camina a `slow` de su velocidad hasta `slowUntil` (no viaja en red) */
  slow?: number
  slowUntil?: number
  /**
   * Resistencia a empujones y frenados (0 a `RESIST.max`): sube mientras lo empujan o lo frenan y baja cuando lo dejan
   * en paz, así nadie queda encerrado para siempre. Empujes y frenos rinden `1 - resist` (no viaja en red).
   */
  resist?: number
  /** Ahogado: cuándo empezó a salir del agua. La Llorona: cuándo empezó a gritar. Cazador: cuándo empezó a apuntar (viaja en red), si ya soltó esa flecha y desde cuándo puede volver a tirar */
  aimAt?: number
  loosed?: boolean
  nextShot?: number
  /** Árbol maldito y La Llorona: cuándo vuelven a atacar; y ella, cuándo llama a los Ahogados */
  castAt?: number
  callAt?: number
  /** Kunais clavados (viajan en red sin el dueño) */
  stuck?: Stuck[]
}

/** Flecha de un cazador: sale de (x, y) en `at` y va siempre derecho, así que dónde está sale del reloj */
export interface Shot {
  x: number
  y: number
  vx: number
  vy: number
  at: number
}
export const shotAt = (s: Shot, clock: number): { x: number; y: number } => ({ x: s.x + s.vx * (clock - s.at), y: s.y + s.vy * (clock - s.at) })

/** Raíces del Árbol maldito: el centro del óvalo en el suelo y cuándo brotan (`done`: ya pegaron) */
export interface Root {
  x: number
  y: number
  at: number
  done?: boolean
}

/** Grito de La Llorona: el centro del óvalo y cuándo suena */
export type Wail = Root

/** Resistencia a empujones y frenados: cuánto sube por segundo bajo control, cuánto baja por segundo libre, y su tope */
const RESIST = { gain: 0.12, fade: 0.08, max: 0.8 }

/** Frena al enemigo a `factor` de su velocidad por `time` segundos; si ya estaba frenado, queda el freno más fuerte. */
function slowDown(game: Game, enemy: Enemy, factor: number, time: number): void {
  const active = enemy.slowUntil !== undefined && enemy.slowUntil > game.clock
  enemy.slow = active ? Math.min(enemy.slow ?? 1, factor) : factor
  enemy.slowUntil = Math.max(active ? enemy.slowUntil! : 0, game.clock + time)
}

/** Lo que ve un jugador: la esquina superior izquierda (en coordenadas del mapa) y el tamaño de su pantalla */
export interface View {
  x: number
  y: number
  width: number
  height: number
}

/** Con quién se arma la partida: uno solo, o los de la sala en el orden en que entraron */
export interface PlayerSeed {
  id: string
  name: string
  character: string
  color: string
  /** Pasivas compradas en la tienda (ver `withShop`) */
  shop?: Passive[]
  /** Pasivas de maestría que juntó con ese personaje en otras partidas */
  mastery?: Mastery
}

/** Valor de `beerAt` de quien todavía no tomó ninguna: muy atrás, para que no cuente como borrachera */
const NO_BEER = -1000

export interface Player {
  id: string
  name: string
  /** Color del personaje (ver `color.ts`) */
  color: string
  x: number
  y: number
  health: number
  /** Experiencia hacia el próximo nivel (compartida: todos los jugadores tienen la misma) */
  xp: number
  level: number
  facing: 1 | -1
  /** Última dirección en que caminó (normalizada) */
  dirX: number
  dirY: number
  /** Si caminó en el último paso (para animarlo) */
  moving: boolean
  weapons: Weapon[]
  passives: Passive[]
  /** Id del personaje: de él salen las estadísticas base (ver `characters.ts`) */
  character: string
  /** Reloj del juego del último golpe recibido (para el destello rojo) */
  hurtAt: number
  /** Lo que ve en su pantalla (de esto salen dónde aparecen los enemigos y a quién apuntan sus armas) */
  view: View
  /** Dirección pedida con el teclado (−1, 0 o 1) */
  input: { dx: number; dy: number }
  /** En red: un invitado se mueve en su propio navegador y avisa dónde está; el anfitrión no lo mueve */
  remote: boolean
  /** Destino de un clic (movimiento con el mouse); las teclas lo cancelan */
  target: { x: number; y: number } | null
  /** Lo que lanzó y sigue en el aire o en el suelo */
  projectiles: Projectile[]
  kunais: Kunai[]
  /** Ecos de la alabarda en vuelo */
  echoes: Echo[]
  /** Hachas en el aire */
  axes: Axe[]
  /** Calaveras rebotando */
  skulls: Skull[]
  /** Pelotas de la Guinda en el aire */
  balls: Ball[]
  /** Plátanos en el aire */
  bananas: Banana[]
  /** Estallidos de kunais que se están viendo */
  blasts: Blast[]
  strikes: Strike[]
  torches: Torch[]
  fires: Fire[]
  /** Camino infernal: las llamas que va dejando, de la más vieja a la más nueva */
  trail: Flame[]
  /** Destellos de armas recién mejoradas, del más viejo al más nuevo */
  flashes: LevelFlash[]
  /** Niveles subidos que todavía no eligió */
  pendingLevels: number
  /** Opciones en su pantalla: mientras alguien tenga, la partida queda quieta para todos */
  choices: Choice[] | null
  /** Mejoras descartadas en esta partida (no vuelven a salir) */
  banned: string[]
  /** Probabilidad de crítico de este paso (sale del personaje, su nivel y el Ojo de águila) */
  crit: number
  /** Lo que le dan sus pasivas en este paso (ver `passiveBonus`) */
  mods: PassiveBonus
  /** Tumba bendita: resurrecciones ya usadas */
  gravesUsed: number
  /** Reloj hasta el que no recibe daño (al resucitar) */
  shieldUntil: number
  /** Reloj en el que Manatitood empezó su última cerveza (`NO_BEER` si todavía no tomó) */
  beerAt: number
  /** Menú de desarrollo: no recibe daño */
  god?: boolean
  /** Enemigos que mató y daño que hizo (sin contar lo que sobra al matar: sirve para el DPS) */
  kills: number
  damageDone: number
  /** Daño hecho con cada arma (para el final de partida) */
  weaponDamage: Partial<Record<WeaponId, number>>
  /** Enemigos que mató, por tipo */
  killsByKind: Partial<Record<EnemyKind, number>>
  /** Jefes que cayeron en la partida estando él (los cuenta todo el grupo, lo mate quien lo mate) */
  bosses: Partial<Record<EnemyKind, number>>
  /** Lo que tardó en caer el más rápido de cada tipo (segundos desde que llegó) */
  bossTimes?: Partial<Record<EnemyKind, number>>
  /** Compañeros que revivió (para los logros) */
  revives: number
  /** Para las tareas de los colores: vida curada, daño hecho con críticos, manzanas comidas y signos de pregunta abiertos */
  healed: number
  critDamage: number
  apples: number
  chests: number
  /** Con la Criatura: si la encontró, niveles comprados en la partida, y monedas gastadas en esta visita y en la mejor */
  met: boolean
  bought: number
  visit: number
  bestVisit: number
  /** Monedas que juntó en esta partida */
  coins: number
  /** Vida curada con robo de vida (Colmillo, Espada vampírica), para los logros */
  stolen: number
  /** Más segundos seguidos sin recibir daño (sin contar el tramo en curso: ver `calmNow`), para los logros */
  calmBest: number
  /** Pasivas compradas en la tienda: no ocupan casillero y se suman a las de la partida (ver `withShop`) */
  shop: Passive[]
  /** Maestría con la que empezó, y la que juntó en esta partida (recién cuenta en la próxima) */
  mastery: Mastery
  relics: Mastery
  /** Lo que le dieron los signos de pregunta hace un momento (para mostrarlo) */
  finds: Find[]
  /** Hasta cuándo camina más lento, por el grito de La Llorona */
  slowUntil: number
  /** Caído: sin vida, quieto y sin atacar hasta que un compañero lo reviva */
  down: boolean
  /** Cuánto lleva de revivir (0 a 1); no baja si el compañero se aleja */
  revive: number
  /** Reloj del juego en que cayó (a los `AUTO_REVIVE` segundos se levanta solo) */
  downAt: number
  /** Vida que le sacó cada tipo de enemigo y el último golpe que recibió (para el final de partida) */
  takenByKind: Partial<Record<EnemyKind, number>>
  lastHit: { kind: EnemyKind; damage: number } | null
  /** Niveles subidos sin nada para elegir (todo al máximo): dan monedas y vida (ver `offerChoices`) */
  maxedLevels: number
  /** Sonidos de este jugador en este paso (sus armas, sus golpes, su daño): solo los escucha él */
  sounds: SoundId[]
}

/** Lo más que estuvo sin recibir daño hasta ahora, contando el tramo en curso */
export const calmNow = (p: Player, clock: number): number => Math.max(p.calmBest ?? 0, clock - Math.max(0, p.hurtAt))

/** Cura al jugador hasta su vida máxima y anota lo que de verdad curó */
export function heal(p: Player, amount: number): void {
  // Un golpe que deja la vida en cero mata: nada de lo que cure en ese mismo paso lo salva (solo la Tumba bendita)
  if (p.health <= 0) return
  const before = p.health
  p.health = Math.min(maxHealth(p), p.health + amount)
  if (p.health > before) p.healed += p.health - before
}

/**
 * Colmillo de vampiro: como mucho roba por segundo esta parte de la vida máxima por cada 1 % de robo (al nivel 5, un 10 %);
 * con la Espada vampírica, el doble. Sin tope, con las evoluciones se curaban cientos de puntos por segundo y no se podía morir.
 */
const STEAL_CAP = 2
/** Lo que cada jugador todavía puede robar (se recarga con el tiempo, hasta lo de un segundo; no viaja en red) */
const stealLeft = new WeakMap<Player, number>()
const stealCap = (p: Player): number => maxHealth(p) * p.mods.steal * STEAL_CAP * (p.weapons.some((w) => w.id === 'vampirica') ? VAMPIRICA.steal : 1)

/** Vida máxima del jugador: la base, lo que suma su personaje y lo que suma el Amuleto del enamorado. */
export const maxHealth = (player: Player): number =>
  MAX_HEALTH + statsOf(player.character).health + growthAt(player.character, player.level).health + bonusOf(player).health

/** Para revivir a un compañero caído hay que quedarse quieto a esta distancia, durante tantos segundos; vuelve con esta parte de la vida */
export const REVIVE_RADIUS = 70
export const REVIVE_TIME = 3
/** Segundos caído hasta levantarse solo */
export const AUTO_REVIVE = 150
/** Marcas en el mapa (multijugador): cuánto duran y cuántas puede tener cada jugador a la vez */
export const MARK_TIME = 5
const MARKS_PER_PLAYER = 3
/** Una marca en el mapa (el signo de exclamación de la rueda del mouse) */
export interface Mark {
  x: number
  y: number
  /** Id del jugador que la puso */
  by: string
  at: number
}
/** Mensajes rápidos (multijugador): cuánto se ven y qué dicen */
export const SAY_TIME = 3
export type SayKind = 'ayuda' | 'veni' | 'cuidado'
export const SAYINGS: Record<SayKind, string> = { ayuda: '¡Ayuda!', veni: '¡Vení!', cuidado: '¡Cuidado!' }
export interface Say {
  kind: SayKind
  /** Id de quien lo dijo */
  by: string
  at: number
}
const REVIVE_HEALTH = 0.5

export interface Game {
  /** Qué mapa (su dibujo y sus reglas, ver `maps.ts`) */
  map: MapId
  /** Tamaño del mapa */
  worldWidth: number
  worldHeight: number
  clock: number
  /** Todos los jugadores; `player` es el de esta pantalla (el que se sigue con la cámara y el HUD) */
  players: Player[]
  player: Player
  enemies: Enemy[]
  gems: Gem[]
  apples: Apple[]
  /** Cuándo cayó la última manzana y el último imán (ver APPLE_EVERY y MAGNET_EVERY) */
  appleAt: number
  magnetAt: number
  /** Imanes del suelo (mismo formato que las manzanas) */
  magnets: Apple[]
  /** Monedas del suelo (mismo formato que las manzanas) */
  coins: Apple[]
  /** Monedas del grupo gastadas con la Criatura */
  spent: number
  /** La Criatura, el comerciante; null si el mapa no la tiene o ya se fue */
  merchant: Merchant | null
  /** Quién tiene abierta su propia tienda (el personaje Criatura) */
  stall: string | null
  spawnTimer: number
  /** Reloj en que cae la próxima oleada, y por qué borde de la pantalla (0 izquierda, 1 derecha, 2 arriba, 3 abajo) */
  nextWave: number
  waveEdge: number
  /** Signos de pregunta que todavía no se tocaron */
  chests: Chest[]
  /** Enemigos recién muertos, del más viejo al más nuevo (ver `DEATH_TIME`) */
  dying: Dying[]
  /** Flechas de los cazadores y raíces del Árbol maldito */
  shots: Shot[]
  roots: Root[]
  wails: Wail[]
  /** Pasivas de maestría repartidas por el mapa */
  relics: Relic[]
  /** Golpes recientes, del más viejo al más nuevo (ver `HIT_TIME`) */
  hits: Hit[]
  /** Marcas en el mapa de los jugadores (multijugador) */
  marks: Mark[]
  says: Say[]
  /** Tipos de enemigo que ya aparecieron en esta partida (para el Bestiario) */
  seen: Set<EnemyKind>
  /** Cuándo llega el próximo jefe y encierros en curso (no viajan en red) */
  nextBoss: number
  /** Cuándo llega el próximo élite (no viaja en red) */
  nextElite: number
  nextRing: number
  /** Velocidad de la partida (1, 2 o 3): cuántos pasos se dan por cuadro. La maneja el anfitrión */
  speed: number
  arenas: Arena[]
  /** Id del próximo enemigo */
  nextEnemyId: number
  /** Sube cada vez que cambian las armas o pasivas fuera de la elección de mejora (para refrescar el HUD) */
  revision: number
  /** Sonidos de la partida que escuchan todos (oleadas, nivel, derrota); los de cada jugador van en `player.sounds` */
  sounds: SoundId[]
  over: boolean
  /** Se usaron las teclas de desarrollo (0 o 9): la partida no cuenta para el récord ni el ranking */
  dev: boolean
  rng: () => number
}

function createPlayer(seed: PlayerSeed, x: number, y: number, width: number, height: number): Player {
  const stats = statsOf(seed.character)
  return {
    id: seed.id,
    name: seed.name,
    color: seed.color,
    x,
    y,
    health: MAX_HEALTH + stats.health,
    xp: 0,
    level: 1,
    facing: 1,
    dirX: 1,
    dirY: 0,
    moving: false,
    weapons: stats.weapon ? [createWeapon(stats.weapon)] : [],
    passives: stats.passive ? [{ id: stats.passive, level: 1 }] : [],
    shop: seed.shop ?? [],
    mastery: seed.mastery ?? {},
    relics: {},
    finds: [],
    slowUntil: 0,
    coins: 0,
    stolen: 0,
    calmBest: 0,
    character: seed.character,
    hurtAt: -Infinity,
    view: { x: 0, y: 0, width, height },
    input: { dx: 0, dy: 0 },
    remote: false,
    target: null,
    projectiles: [],
    kunais: [],
    echoes: [],
    axes: [],
    skulls: [],
    balls: [],
    bananas: [],
    blasts: [],
    strikes: [],
    torches: [],
    fires: [],
    trail: [],
    bosses: {},
    bossTimes: {},
    flashes: [],
    pendingLevels: 0,
    choices: null,
    banned: [],
    crit: 0,
    mods: passiveBonus([]),
    gravesUsed: 0,
    shieldUntil: 0,
    beerAt: NO_BEER,
    kills: 0,
    damageDone: 0,
    weaponDamage: {},
    killsByKind: {},
    takenByKind: {},
    lastHit: null,
    maxedLevels: 0,
    revives: 0,
    healed: 0,
    critDamage: 0,
    apples: 0,
    chests: 0,
    met: false,
    bought: 0,
    visit: 0,
    bestVisit: 0,
    down: false,
    revive: 0,
    downAt: 0,
    sounds: [],
  }
}

/**
 * Arma la partida. El mapa sale del tamaño de la pantalla de quien la arma; todos empiezan en el centro, un poco
 * separados. `localId` es el jugador de esta pantalla (si no se da, el primero).
 */
export function createGame(seeds: PlayerSeed[], width: number, height: number, rng: () => number = Math.random, localId?: string, map: MapId = 'pradera'): Game {
  const worldWidth = width * WORLD_SCALE
  const worldHeight = height * WORLD_SCALE
  const players = seeds.map((seed, i) => {
    const angle = (i / seeds.length) * Math.PI * 2
    const spread = seeds.length > 1 ? 50 : 0
    return createPlayer(seed, worldWidth / 2 + Math.cos(angle) * spread, worldHeight / 2 + Math.sin(angle) * spread, width, height)
  })
  const game: Game = {
    worldWidth,
    worldHeight,
    clock: 0,
    players,
    player: players.find((p) => p.id === localId) ?? players[0],
    enemies: [],
    gems: [],
    apples: [],
    appleAt: -Infinity,
    magnetAt: -Infinity,
    magnets: [],
    coins: [],
    spent: 0,
    merchant: null,
    stall: null,
    spawnTimer: SPAWN_INTERVAL,
    nextWave: WAVE_INTERVAL,
    waveEdge: 0,
    nextBoss: BOSS.every,
    nextElite: ELITE.start,
    nextRing: Infinity,
    speed: 1,
    arenas: [],
    chests: [],
    dying: [],
    shots: [],
    roots: [],
    wails: [],
    relics: [],
    hits: [],
    marks: [],
    says: [],
    seen: new Set(),
    nextEnemyId: 1,
    revision: 0,
    sounds: [],
    map,
    over: false,
    dev: false,
    rng,
  }
  // Quien no tiene arma propia (Criatura) empieza con una de estas dos, al azar
  for (const p of players) if (!p.weapons.length) p.weapons.push(createWeapon(STARTERS[Math.floor(game.rng() * STARTERS.length)]))
  fillRelics(game)
  game.waveEdge = Math.floor(rng() * 4)
  if (MAP_RULES[map].merchant) game.merchant = createMerchant(game)
  for (const p of players) {
    // Con la vida comprada en la tienda, la barra arranca llena
    p.health = maxHealth(p)
    updateCamera(game, p)
  }
  return game
}

/** Saca de la partida a un jugador que se fue (en red). Si era el último en pie, termina. */
export function removePlayer(game: Game, id: string): void {
  const index = game.players.findIndex((p) => p.id === id)
  if (index < 0 || game.players[index] === game.player) return
  game.players.splice(index, 1)
  leaveMerchant(game, id)
  if (game.players.every((p) => p.down)) game.over = true
}

const STARTERS: WeaponId[] = ['kunai', 'sigilo']

/** Completa las pasivas de maestría del mapa: siempre hay `RELICS`. Nunca donde no se puede pisar, y lejos de los jugadores y de las otras */
function fillRelics(game: Game): void {
  while (game.relics.length < RELICS) {
    let best: Relic | null = null
    let most = -Infinity
    for (let i = 0; i < 40; i++) {
      const x = RELIC_EDGE + game.rng() * (game.worldWidth - RELIC_EDGE * 2)
      const y = RELIC_EDGE + game.rng() * (game.worldHeight - RELIC_EDGE * 2)
      if (blocked(game, x, y, 70)) continue
      const away = Math.min(...game.players.map((p) => hypot(p.x - x, p.y - y))) / RELIC_AWAY
      const apart = game.relics.reduce((min, r) => Math.min(min, hypot(r.x - x, r.y - y)), Infinity) / RELIC_APART
      const room = Math.min(1, away, apart)
      if (room <= most) continue
      most = room
      best = { x, y, id: MASTERY_IDS[Math.floor(game.rng() * MASTERY_IDS.length)] }
      if (room >= 1) break
    }
    if (!best) return
    game.relics.push(best)
  }
}

/** Las junta quien las toca, y en su lugar aparece otra en otra parte */
function pickRelics(game: Game, alive: Player[]): void {
  for (let i = game.relics.length - 1; i >= 0; i--) {
    const relic = game.relics[i]
    const p = alive.find((q) => hypot(q.x - relic.x, q.y - relic.y) <= RELIC_PICKUP)
    if (!p) continue
    game.relics.splice(i, 1)
    // Con la reducción de daño al máximo, la de Armadura ya no sirve: se avisa y se da otra en su lugar
    const full = relic.id === 'armadura' && armorFull(p)
    const others = MASTERY_IDS.filter((id) => id !== 'armadura')
    const id = full ? others[Math.floor(game.rng() * others.length)] : relic.id
    p.relics[id] = (p.relics[id] ?? 0) + 1
    p.finds.push({ id, level: p.relics[id]!, at: game.clock, mastery: true, ...(full ? { full } : {}) })
    sound(p, 'maestria')
  }
  fillRelics(game)
}

/**
 * Signo de pregunta: sube un nivel de un arma o pasiva que ya se tenga en la partida. Solo si todo lo que tiene está al máximo y le queda
 * un casillero, le da algo nuevo; y si no hay nada para subir, monedas.
 */
function openChest(game: Game, p: Player): void {
  // Trébol: con suerte, da hasta LUCKY_CHEST mejoras más
  p.chests++
  const times = 1 + luckyExtras(p.mods.luck, LUCKY_CHEST, game.rng)
  for (let i = 0; i < times; i++) openChestOnce(game, p, game.clock + i * FIND_TIME)
  sound(p, 'cofre')
}

function openChestOnce(game: Game, p: Player, at: number): void {
  const owned = [...p.weapons.filter((w) => w.level < WEAPONS[w.id].maxLevel), ...p.passives.filter((x) => x.level < PASSIVES[x.id].maxLevel)]
  const fresh = owned.length ? [] : buildChoices(game, p, true).filter((c) => !(c.id in EVOLUTIONS))
  const id = owned.length ? owned[Math.floor(game.rng() * owned.length)].id : fresh[Math.floor(game.rng() * fresh.length)]?.id
  let level = 1
  if (!id) {
    p.coins += MAXED_LEVEL.coins * 5
    p.finds.push({ id: 'monedas', level: MAXED_LEVEL.coins * 5, at })
    return
  }
  if (id in PASSIVES) {
    addPassive(p, id as PassiveId)
    level = p.passives.find((x) => x.id === id)!.level
  } else {
    const weapon = p.weapons.find((w) => w.id === id)
    if (weapon) {
      level = ++weapon.level
      // El Pentagrama, al subir de nivel, se activa en el momento
      if (weapon.id === 'pentagrama') weapon.firedAt = -Infinity
    } else p.weapons.push(createWeapon(id as WeaponId))
  }
  p.finds.push({ id: id as Find['id'], level, at })
  game.revision++
}

/**
 * Daña a un enemigo: tira el crítico, marca el destello rojo y lo empuja `knock` píxeles en la dirección (`dirX`, `dirY`)
 * (no hace falta que venga normalizada). Devuelve el daño hecho.
 */
/** `rolled`: el crítico ya se tiró afuera (Arco compuesto, que necesita saberlo antes) y, si sale, pega `bonus` más */
function hurt(game: Game, p: Player, enemy: Enemy, damage: number, dirX: number, dirY: number, knock: number, weapon: WeaponId, rolled?: { crit: boolean; bonus: number }): number {
  const m = p.mods
  const crit = rolled ? rolled.crit : p.crit > 0 && game.rng() < p.crit
  // Garra de cuervo: los críticos pegan más
  let dealt = crit ? damage * (CRIT_MULTIPLIER + m.critDamage + (rolled?.bonus ?? 0)) : damage
  // Ejecutor: más daño a los que tienen la mitad de vida o menos
  if (m.execute > 0 && enemy.hp > 0 && enemy.hp <= enemy.maxHp * EXECUTE_BELOW) dealt *= 1 + m.execute
  // Rabia: más daño cuanta menos vida queda, desde la mitad (todo el extra con la vida en cero)
  if (m.rage > 0) {
    const missing = (RAGE_BELOW - p.health / maxHealth(p)) / RAGE_BELOW
    if (missing > 0) dealt *= 1 + m.rage * Math.min(1, missing)
  }
  // Maestría: puntos fijos por golpe, sin que nada los multiplique
  dealt += m.hit
  knock *= heavy(enemy.kind) ? 0 : m.knock * (enemy.elite ? ELITE.knock : 1)
  if (enemy.hp > 0) {
    const done = Math.min(dealt, enemy.hp)
    p.damageDone += done
    p.weaponDamage[weapon] = (p.weaponDamage[weapon] ?? 0) + done
    // Colmillo de vampiro: cura parte del daño, con un tope por segundo (ver `STEAL_CAP`)
    // (la Espada vampírica cura el doble)
    if (m.steal > 0 && !p.down) {
      const before = p.health
      const left = stealLeft.get(p) ?? 0
      heal(p, Math.min(left, done * m.steal * (weapon === 'vampirica' ? VAMPIRICA.steal : 1)))
      p.stolen += p.health - before
      stealLeft.set(p, left - (p.health - before))
    }
    if (crit) p.critDamage += done
    game.hits.push({ x: enemy.x, y: enemy.y - Math.max(ENEMY_HEAD, radiusOf(enemy.kind) * 1.6) * 0.7, amount: done, crit, at: game.clock, who: enemy.id })
    if (game.hits.length > MAX_HITS * 1.5) game.hits.splice(0, game.hits.length - MAX_HITS)
  }
  enemy.hp -= dealt
  sound(p, crit ? 'critico' : 'golpe')
  enemy.hurtAt = game.clock
  const length = hypot(dirX, dirY)
  if (knock > 0 && length > 0) {
    const push = (knock * KNOCK_DECAY * (1 - (enemy.resist ?? 0))) / length
    enemy.kx += dirX * push
    enemy.ky += dirY * push
  }
  return dealt
}

/** Cambia el tamaño de lo que ve un jugador (su pantalla); el mapa no cambia. */
export function resizeGame(game: Game, p: Player, width: number, height: number): void {
  p.view.width = width
  p.view.height = height
  clampPlayer(game, p)
  updateCamera(game, p)
}

function clampPlayer(game: Game, p: Player): void {
  p.x = Math.max(PLAYER_RADIUS, Math.min(game.worldWidth - PLAYER_RADIUS, p.x))
  p.y = Math.max(PLAYER_TOP, Math.min(game.worldHeight - PLAYER_BOTTOM, p.y))
  ashore(game, p, FEET, SHORE)
}

/** Recentra la cámara de un jugador (en red, el invitado la sigue mientras suaviza el movimiento). */
export const followCamera = (game: Game, p: Player): void => updateCamera(game, p)

/** La cámara de cada jugador lo sigue y solo se descentra al llegar a un límite del mapa. */
function updateCamera(game: Game, p: Player): void {
  const v = p.view
  v.x = Math.max(0, Math.min(Math.max(0, game.worldWidth - v.width), p.x - v.width / 2))
  v.y = Math.max(0, Math.min(Math.max(0, game.worldHeight - v.height), p.y - v.height / 2))
}

/** Un enemigo aparece en un borde de la pantalla, por afuera, y camina hacia el jugador. Se descartan los bordes que caen fuera del mapa. */
function spawnEnemy(game: Game, p: Player): void {
  const m = SPAWN_MARGIN
  const { x: cx, y: cy } = p.view
  const first = Math.floor(game.rng() * 4)
  for (let i = 0; i < 4; i++) {
    const edge = (first + i) % 4
    const x = edge < 2 ? (edge === 0 ? cx - m : cx + p.view.width + m) : cx + game.rng() * p.view.width
    const y = edge >= 2 ? (edge === 2 ? cy - m : cy + p.view.height + m) : cy + game.rng() * p.view.height
    if (x < 0 || y < 0 || x > game.worldWidth || y > game.worldHeight) continue
    const kind = pickKind(game)
    // Los Ahogados salen del agua: si no hay ninguna laguna a la vista, va un zombi
    if (kind !== 'ahogado') addEnemy(game, kind, x, y)
    else if (!surface(game, p)) addEnemy(game, 'zombie', x, y)
    return
  }
}

/** El último enemigo que apareció pasa a ser élite. Los cuervos no corren más: alcanzarían siempre al jugador */
function crown(game: Game): void {
  const e = game.enemies[game.enemies.length - 1]
  e.elite = true
  e.hp = e.maxHp = Math.round(e.maxHp * ELITE.hp)
}
const eliteSpeed = (e: Pick<Enemy, 'kind' | 'elite'>): number => (e.elite && e.kind !== 'cuervo' ? ELITE.speed : 1)

/** Cuánto se abren al perseguir: apuntan a un costado del jugador, hasta `most` px, y menos cuanto más cerca están. Entra de a poco (de `from` a `full` segundos): al empezar son pocos y no hace falta */
const SPREAD = { share: 0.4, most: 120, from: 60, full: 300 }
/** Lado de cada celda (px) en la que cabe un solo enemigo sin que lo empujen, y con qué fuerza (px/s) */
const APART = { cell: 30, push: 60 }
const crowd = new Map<number, Enemy>()

/**
 * Hacia dónde camina un enemigo que tiene al jugador a (`dx`, `dy`): los comunes se abren, cada uno siempre para el mismo
 * lado, así no terminan todos en fila detrás del que escapa. Devuelve cuánto avanza en cada eje, ya con su velocidad.
 */
export function heading(e: Pick<Enemy, 'id' | 'kind' | 'elite'>, dx: number, dy: number, distance: number, clock: number): { x: number; y: number } {
  const speed = eliteSpeed(e)
  if (heavy(e.kind)) return { x: dx / distance, y: dy / distance }
  // (en red viajan los 16 bits de abajo del id: el invitado calcula lo mismo)
  const side = (((e.id & 0xffff) * 0.618034) % 1) * 2 - 1
  const grown = Math.min(1, Math.max(0, (clock - SPREAD.from) / (SPREAD.full - SPREAD.from)))
  const off = (side * grown * Math.min(SPREAD.most, Math.max(0, distance - contactOf(e.kind)) * SPREAD.share)) / distance
  const long = Math.sqrt(1 + off * off) * distance
  return { x: ((dx - dy * off) / long) * speed, y: ((dy + dx * off) / long) * speed }
}

/** Si otro ya ocupa su lugar, se corre un poco: así la horda no se encima en un solo punto (`crowd` se vacía en cada paso) */
function makeRoom(e: Enemy, dt: number): void {
  const key = (Math.floor(e.x / APART.cell) + 4096) * 65536 + Math.floor(e.y / APART.cell) + 4096
  const other = crowd.get(key)
  if (!other) {
    crowd.set(key, e)
    return
  }
  const angle = e.id * 2.4
  const dx = e.x - other.x || Math.cos(angle)
  const dy = e.y - other.y || Math.sin(angle)
  const d = hypot(dx, dy)
  const push = (APART.push * dt * Math.max(0, 1 - d / (APART.cell * 1.42))) / d
  e.x += dx * push
  e.y += dy * push
}

/** Qué enemigo toca: al empezar solo cuervos; desde el minuto 1 van entrando los demás del mapa (en la pradera, zombis; en Teodelina, zombis y fantasmas). */
function pickKind(game: Game): EnemyKind {
  const own = MAP_RULES[game.map].skeletons
  const ramp = Math.min(1, Math.max(0, (game.clock - OTHERS_START) / OTHERS_RAMP))
  if (game.rng() >= ramp * (own?.others ?? OTHERS_SHARE)) return 'cuervo'
  // Los esqueletos: en el castillo son la mayoría y entran de a poco
  const bones = own ? own.share * Math.min(1, Math.max(0, (game.clock - own.start) / own.ramp)) : game.clock >= SKELETON.start ? SKELETON.share : 0
  if (game.rng() < bones) return 'esqueleto'
  const { mix } = MAP_RULES[game.map]
  if (mix) {
    let roll = game.rng() * Object.values(mix).reduce((a, b) => a + b, 0)
    const kind = (Object.keys(mix) as (keyof typeof mix)[]).find((k) => (roll -= mix[k]!) < 0) ?? 'zombie'
    // Los cazadores entran más tarde y son pocos a la vez: si no toca, va un fantasma
    const early = kind === 'cazador' && (game.clock < HUNTER.start || game.enemies.reduce((n, e) => n + (e.kind === 'cazador' ? 1 : 0), 0) >= HUNTER.max)
    return early ? 'ghost' : kind
  }
  const others = MAP_RULES[game.map].enemies.filter((kind) => kind === 'zombie' || kind === 'ghost')
  return others[Math.floor(game.rng() * others.length)] ?? 'cuervo'
}

/** Un Ahogado empieza a salir de una de las lagunas que ve ese jugador, cerca de la orilla de su lado. Devuelve si encontró dónde */
function surface(game: Game, p: Player): boolean {
  if (game.enemies.reduce((n, e) => n + (e.kind === 'ahogado' ? 1 : 0), 0) >= DROWNED.max) return false
  const v = p.view
  const ponds = pondsIn(game, v.x, v.y, v.width, v.height)
  for (let i = 0; i < 6 && ponds.length; i++) {
    const pond = ponds[Math.floor(game.rng() * ponds.length)]
    const angle = Math.atan2(p.y - pond.y, p.x - pond.x) + (game.rng() - 0.5) * 2.2
    const r = shoreOf(pond, angle) - 30 - game.rng() * 40
    const x = pond.x + Math.cos(angle) * r
    const y = pond.y + Math.sin(angle) * r - FEET
    const far = hypot(p.x - x, p.y - y)
    if (far < DROWNED.near || far > DROWNED.far || x < v.x || y < v.y || x > v.x + v.width || y > v.y + v.height) continue
    // Ni a través de un muelle ni pegado a él
    if ([-45, 0, 45].some((side) => [-12, 16].some((down) => onDock(game, x + side, y + FEET + down)))) continue
    emerge(game, x, y)
    return true
  }
  return false
}

function emerge(game: Game, x: number, y: number): void {
  addEnemy(game, 'ahogado', x, y)
  game.enemies[game.enemies.length - 1].aimAt = game.clock
  sound(game, 'ahogado')
}

/** Factor de dificultad del mapa: multiplica la vida, el golpe y la cantidad de enemigos */
const factorOf = (game: Game): number => MAP_RULES[game.map].difficulty.factor

function addEnemy(game: Game, kind: EnemyKind, x: number, y: number, times = 1, arena?: number): void {
  const own = kind === 'cuervo' ? RAVEN_HP + Math.floor(hpGrowth(game.clock) / 2) : enemyHp(game.clock)
  const hp = Math.round(own * times * factorOf(game) * (kind === 'esqueleto' ? SKELETON.hp : kind === 'cazador' ? HUNTER.hp : kind === 'ahogado' ? DROWNED.hp : 1))
  // Los que caminan no aparecen en el agua
  const at = { x, y }
  if (!overWater(kind)) ashore(game, at, FEET, SHORE)
  game.enemies.push({ id: game.nextEnemyId++, kind, x: at.x, y: at.y, hp, maxHp: hp, hitCooldown: 0, phase: game.rng(), kx: 0, ky: 0, hurtAt: -Infinity, ...(arena === undefined ? {} : { arena }), ...(isBoss(kind) ? { bornAt: game.clock } : {}) })
  if (kind !== 'cerco') game.seen.add(kind)
}

const insideArena = (a: Arena, p: { x: number; y: number }): boolean => ((p.x - a.x) / a.rx) ** 2 + ((p.y - a.y) / a.ry) ** 2 <= 1

/**
 * Llega el jefe: cada jugador en pie que no haya quedado dentro del cerco de otro tiene el suyo, con su jefe. El
 * cerco es una elipse de esqueletos a la medida de su pantalla, con él en el medio; lo que cae fuera del mapa no hace falta.
 */
function spawnBoss(game: Game, alive: Player[], kind: BossKind): void {
  sound(game, 'oleada')
  game.nextRing = game.clock + RING.every
  for (const p of alive) {
    if (game.arenas.some((a) => insideArena(a, p))) continue
    const boss = game.nextEnemyId++
    const arena = placeRing(game, p, boss, 1)
    const inside = alive.filter((q) => insideArena(arena, q)).length
    // Aparece de espaldas al jugador, o del otro lado si ahí se termina el mapa
    const side = p.x - arena.rx * 0.7 * p.facing
    const x = side > BOSS.radius && side < game.worldWidth - BOSS.radius ? side : p.x + arena.rx * 0.7 * p.facing
    addEnemy(game, kind, x, p.y, bossTimes(game.clock) * bossTimesOf[kind].hp * inside, boss)
    const added = game.enemies[game.enemies.length - 1]
    if (kind === 'arbol') added.castAt = game.clock + ROOTS.first
    if (kind === 'llorona') {
      added.castAt = game.clock + WAIL.first
      added.callAt = game.clock + WAIL.first * 2
    }
    added.coins = kind !== 'sepulturero' || Math.floor(game.clock / BOSS.every) % (KING.every / BOSS.every) === 0 ? KING_COINS : BOSS_COINS
  }
}

/** Pone un cerco de esqueletos alrededor del jugador, a la medida de su pantalla (`scale`: más chico) */
function placeRing(game: Game, p: Player, boss: number, scale: number): Arena {
  const arena: Arena = { id: game.nextEnemyId++, boss, scale, x: p.x, y: p.y, rx: p.view.width * 0.43 * scale, ry: p.view.height * 0.41 * scale }
  game.arenas.push(arena)
  // Los esqueletos van a la misma distancia uno del otro a lo largo de la elipse
  const at = (t: number) => ({ x: arena.x + Math.cos(t) * arena.rx, y: arena.y + Math.sin(t) * arena.ry })
  const STEPS = 2000
  let walked = WALL_GAP
  let last = at(0)
  for (let i = 0; i < STEPS; i++) {
    const point = at((i / STEPS) * Math.PI * 2)
    walked += hypot(point.x - last.x, point.y - last.y)
    last = point
    if (walked < WALL_GAP) continue
    walked = 0
    if (point.x < 0 || point.y < 0 || point.x > game.worldWidth || point.y > game.worldHeight) continue
    // Agua adentro no hacen falta: la laguna ya cierra el paso
    if (inWater(game, point.x, point.y + FEET, -WALL_GAP)) continue
    addEnemy(game, 'cerco', point.x, point.y, BOSS.wall, arena.id)
  }
  return arena
}

/** El jefe sigue vivo: otro cerco para cada jugador en pie (ver `RING`), salvo que ya haya quedado dentro del nuevo de otro */
function closeRings(game: Game, alive: Player[]): void {
  const bosses = game.enemies.filter((e) => isBoss(e.kind) && e.hp > 0)
  if (!bosses.length) {
    game.nextRing = Infinity
    return
  }
  game.nextRing = game.clock + RING.every
  sound(game, 'oleada')
  const fresh: Arena[] = []
  for (const p of alive) {
    if (fresh.some((a) => insideArena(a, p))) continue
    const mine = game.arenas.filter((a) => insideArena(a, p))
    if (mine.length >= RING.max) game.arenas = game.arenas.filter((a) => a !== mine[0])
    const boss = bosses.reduce((a, b) => (hypot(b.x - p.x, b.y - p.y) < hypot(a.x - p.x, a.y - p.y) ? b : a))
    fresh.push(placeRing(game, p, boss.arena ?? 0, mine.length ? Math.max(RING.min, Math.min(...mine.map((a) => a.scale)) * RING.shrink) : 1))
  }
}

/** Un golpe al jugador (la Armadura le resta una parte) */
function wound(game: Game, p: Player, kind: EnemyKind, damage: number): void {
  const before = p.health
  const hit = damage * p.mods.armor
  p.health = Math.max(0, p.health - hit)
  if (before > 0) {
    p.takenByKind[kind] = (p.takenByKind[kind] ?? 0) + before - p.health
    p.lastHit = { kind, damage: hit }
  }
  p.calmBest = calmNow(p, game.clock)
  p.hurtAt = game.clock
  sound(p, statsOf(p.character).voice === 'mujer' ? 'jugadora-herida' : 'jugador-herido')
}

/** El cazador apunta y tira (ver `HUNTER`). Devuelve si está plantado */
function hunt(game: Game, e: Enemy, p: Player, distance: number): boolean {
  const { clock } = game
  if (e.aimAt === undefined) {
    const v = p.view
    if (clock < (e.nextShot ?? 0) || distance > HUNTER.range || e.x < v.x || e.x > v.x + v.width || e.y < v.y || e.y > v.y + v.height) return false
    e.aimAt = clock
    return true
  }
  if (!e.loosed && clock >= e.aimAt + HUNTER.aim) {
    e.loosed = true
    // Sale del arco, del lado para el que mira
    const x = e.x + (p.x < e.x ? -22 : 22)
    const y = e.y - 12
    const d = hypot(p.x - x, p.y - y) || 1
    game.shots.push({ x, y, vx: ((p.x - x) / d) * HUNTER.arrow, vy: ((p.y - y) / d) * HUNTER.arrow, at: clock })
    sound(p, 'flecha-maldita')
  }
  if (clock < e.aimAt + HUNTER.aim + HUNTER.rest) return true
  e.aimAt = undefined
  e.loosed = undefined
  e.nextShot = clock + HUNTER.every * (0.8 + e.phase * 0.4)
  return false
}

/** Las flechas le pegan al primer jugador que tocan */
function updateShots(game: Game, alive: Player[], damage: number): void {
  if (!game.shots.length) return
  const reach = PLAYER_RADIUS + HUNTER.hit
  game.shots = game.shots.filter((s) => {
    if ((game.clock - s.at) * HUNTER.arrow > HUNTER.flight) return false
    const { x, y } = shotAt(s, game.clock)
    const p = alive.find((q) => hypot(q.x - x, q.y - y) < reach)
    if (!p) return true
    if (!untouchable(p, game.clock)) wound(game, p, 'cazador', damage * HUNTER.damage)
    return false
  })
}

/** Los pies del jugador, a esta distancia de su centro: ahí se mide si pisa las raíces */
const ROOT_FEET = 24

/** El Árbol maldito marca dónde van a brotar las raíces (ver `ROOTS`) */
function callRoots(game: Game, e: Enemy, alive: Player[]): void {
  if (game.clock < (e.castAt ??= game.clock + ROOTS.first)) return
  const fury = e.hp < e.maxHp / 2
  e.castAt = game.clock + (fury ? ROOTS.fury : ROOTS.every)
  const at = game.clock + ROOTS.warn
  for (const p of alive) {
    if (hypot(p.x - e.x, p.y - e.y) > ROOTS.reach) continue
    game.roots.push({ x: p.x, y: p.y + ROOT_FEET, at })
    const extra = fury ? ROOTS.furyExtra : ROOTS.extra
    const turn = game.rng() * Math.PI * 2
    for (let i = 0; i < extra; i++) {
      // Repartidas alrededor, para que quede por dónde salir
      const angle = turn + ((i + game.rng() * 0.6) / extra) * Math.PI * 2
      const far = ROOTS.near + game.rng() * (ROOTS.far - ROOTS.near)
      game.roots.push({ x: p.x + Math.cos(angle) * far, y: p.y + ROOT_FEET + Math.sin(angle) * far * 0.75, at })
    }
  }
  sound(game, 'raices-aviso')
}

function updateRoots(game: Game, alive: Player[], damage: number): void {
  if (!game.roots.length) return
  // Muerto el Árbol, lo que todavía no brotó se deshace
  const alone = !game.enemies.some((e) => e.kind === 'arbol' && e.hp > 0)
  game.roots = game.roots.filter((r) => game.clock < r.at + ROOTS.stay && (r.done || !alone))
  let burst = false
  const struck = new Set<Player>()
  for (const r of game.roots) {
    if (r.done || game.clock < r.at) continue
    r.done = burst = true
    for (const p of alive) {
      // Dos óvalos encimados pegan una sola vez
      if (struck.has(p) || untouchable(p, game.clock)) continue
      if (((p.x - r.x) / ROOTS.rx) ** 2 + ((p.y + ROOT_FEET - r.y) / ROOTS.ry) ** 2 > 1) continue
      struck.add(p)
      wound(game, p, 'arbol', damage * ROOTS.damage)
    }
  }
  if (burst) sound(game, 'raices')
}

/** ¿La Llorona ya está transparente? (también para dibujarla) */
export const faded = (e: Enemy): boolean => e.kind === 'llorona' && e.hp < e.maxHp * LLORONA.fade

/** La Llorona grita y llama a los Ahogados (ver `WAIL`). Devuelve si está plantada */
function weep(game: Game, e: Enemy, alive: Player[], distance: number): boolean {
  const { clock } = game
  const fury = faded(e)
  if (clock >= (e.callAt ??= clock + WAIL.first)) {
    e.callAt = clock + (fury ? WAIL.callFury : WAIL.call)
    const p = alive[Math.floor(game.rng() * alive.length)]
    const room = Math.min(WAIL.drowned, WAIL.most - game.enemies.reduce((n, x) => n + (x.kind === 'ahogado' ? 1 : 0), 0))
    for (let i = 0; i < room; i++) {
      // Sin una laguna a la vista, salen de la tierra mojada a su alrededor
      if (p && surface(game, p)) continue
      const angle = ((i + game.rng() * 0.7) / WAIL.drowned) * Math.PI * 2
      emerge(game, Math.max(40, Math.min(game.worldWidth - 40, e.x + Math.cos(angle) * 190)), Math.max(60, Math.min(game.worldHeight - 40, e.y + Math.sin(angle) * 130)))
    }
  }
  if (e.aimAt === undefined) {
    if (clock < (e.castAt ??= clock + WAIL.first) || distance > WAIL.range) return false
    e.aimAt = clock
    game.wails.push({ x: e.x, y: e.y + ROOT_FEET, at: clock + WAIL.warn })
    sound(game, 'llorona-aviso')
    return true
  }
  if (clock < e.aimAt + WAIL.warn + WAIL.stay) return true
  e.aimAt = undefined
  e.castAt = clock + (fury ? WAIL.fury : WAIL.every)
  return false
}

function updateWails(game: Game, alive: Player[], damage: number): void {
  if (!game.wails.length) return
  // Muerta La Llorona, el grito que no llegó a salir se deshace
  const alone = !game.enemies.some((e) => e.kind === 'llorona' && e.hp > 0)
  game.wails = game.wails.filter((w) => game.clock < w.at + WAIL.stay && (w.done || !alone))
  for (const w of game.wails) {
    if (w.done || game.clock < w.at) continue
    w.done = true
    sound(game, 'llorona')
    for (const p of alive) {
      if (untouchable(p, game.clock) || ((p.x - w.x) / WAIL.rx) ** 2 + ((p.y + ROOT_FEET - w.y) / WAIL.ry) ** 2 > 1) continue
      p.slowUntil = game.clock + WAIL.slowFor
      wound(game, p, 'llorona', damage * WAIL.damage)
    }
  }
}

/** Por dónde cae la próxima oleada en la pantalla de ese jugador: el borde que tocó o, si cae fuera del mapa, el siguiente */
export function waveSide(game: Game, p: Player): { edge: number; line: number } | null {
  const { x: cx, y: cy } = p.view
  for (let i = 0; i < 4; i++) {
    const edge = (game.waveEdge + i) % 4
    const line = edge === 0 ? cx - SPAWN_MARGIN : edge === 1 ? cx + p.view.width + SPAWN_MARGIN : edge === 2 ? cy - SPAWN_MARGIN : cy + p.view.height + SPAWN_MARGIN
    if (line >= 0 && line <= (edge >= 2 ? game.worldHeight : game.worldWidth)) return { edge, line }
  }
  return null
}

/** Oleada: muchos enemigos del mismo tipo aparecen juntos, repartidos a lo largo de un borde de la pantalla, por afuera. */
function spawnWave(game: Game, number: number, p: Player): void {
  const side = waveSide(game, p)
  if (!side) return
  const { edge, line } = side
  const kind = waveKind(game.map, number)
  const room = Math.max(0, Math.round(maxEnemies(game.clock) * WAVE_ROOM) - game.enemies.length)
  const count = Math.min(room, Math.round(waveSize(number) * WAVE_SHARE[kind] * factorOf(game)))
  const { x: cx, y: cy } = p.view
  const horizontal = edge >= 2 // arriba o abajo: se reparten a lo ancho
  // Se escalonan hacia afuera: cuantos más son, más atrás llega la fila
  const deep = Math.max(70, count) * (edge % 2 === 0 ? -1 : 1)
  for (let k = 0; k < count; k++) {
    const along = ((k + game.rng()) / count) * (horizontal ? p.view.width : p.view.height)
    const depth = game.rng() * deep
    const x = horizontal ? cx + along : line + depth
    const y = horizontal ? line + depth : cy + along
    addEnemy(game, kind, Math.max(0, Math.min(game.worldWidth, x)), Math.max(0, Math.min(game.worldHeight, y)))
  }
}

/** ¿El punto está dentro de la pantalla del jugador (sin margen)? */
function onScreen(p: Player, x: number, y: number): boolean {
  const { x: left, y: top } = p.view
  return x >= left && x <= left + p.view.width && y >= top && y <= top + p.view.height
}

/** ¿El punto ya salió de lo que se ve (con un margen)? */
function outOfView(p: Player, x: number, y: number): boolean {
  const { x: left, y: top } = p.view
  return x < left - SPAWN_MARGIN || x > left + p.view.width + SPAWN_MARGIN || y < top - SPAWN_MARGIN || y > top + p.view.height + SPAWN_MARGIN
}

/** Deja una manzana o un imán; si ya hay `max` en el mapa, se va el más viejo */
function dropPickup(game: Game, list: Apple[], x: number, y: number, max: number): void {
  if (list.length >= max) list.splice(0, list.length - max + 1)
  list.push(dry(game, x, y))
}

/** Lo que se suelta no puede quedar en el agua ni adentro de un arbusto o una reja: ahí nadie lo alcanza */
function dry(game: Game, x: number, y: number): { x: number; y: number } {
  const at = { x, y }
  // (detrás de las arboledas y las piedras, más lejos: si no, las copas lo taparían)
  ashore(game, at, FEET, game.map === 'bosque' ? 64 : 20)
  return at
}

/** ¿La manzana toca el cuerpo de algún jugador en pie (de la cabeza a los pies)? */
function touchingBody(game: Game, x: number, y: number): Player | null {
  for (const p of game.players) {
    if (p.down) continue
    const dy = y - p.y
    if (Math.abs(x - p.x) <= APPLE_REACH_X && dy >= -APPLE_REACH_UP && dy <= APPLE_REACH_DOWN) return p
  }
  return null
}

/**
 * Lo que se junta del suelo al tocarlo (manzanas, imanes y monedas): el Eclipse lo trae hacia el jugador en pie más
 * cercano. Con `body`, alcanza con tocarlo con cualquier parte del cuerpo (manzanas).
 */
function pickUp(game: Game, list: Apple[], dt: number, take: (p: Player) => void, magnet?: (p: Player) => number, body = false): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i]
    const toucher = body ? touchingBody(game, item.x, item.y) : null
    if (toucher) {
      list.splice(i, 1)
      take(toucher)
      continue
    }
    const near = nearestAlive(game, item.x, item.y)
    if (!near) continue
    if (near.distance <= GEM_PICKUP + 8) {
      list.splice(i, 1)
      take(near.player)
      continue
    }
    const drawn = !item.pull && magnet && near.distance <= magnet(near.player)
    if (item.pull || drawn) {
      const move = Math.min(near.distance, (item.pull ? GEM_PULL_SPEED : GEM_SPEED) * dt)
      item.x += ((near.player.x - item.x) / near.distance) * move
      item.y += ((near.player.y - item.y) / near.distance) * move
    }
  }
}

/** Grilla de enemigos de cada partida: se arma una vez por paso, después de que se mueven (ver `step`) */
const enemyGrids = new WeakMap<Game, Grid<Enemy>>()

/** Los enemigos que pueden estar a `r` de un punto (algunos más; cada arma mide si golpea). Fuera del paso, todos. */
function enemiesNear(game: Game, x: number, y: number, r: number): Enemy[] {
  const grid = enemyGrids.get(game)
  return grid && grid.builtAt === game.clock ? grid.near(x, y, r) : game.enemies
}

/** Igual que `enemiesNear`, para un rectángulo */
function enemiesInRect(game: Game, x0: number, y0: number, x1: number, y1: number): Enemy[] {
  const grid = enemyGrids.get(game)
  return grid && grid.builtAt === game.clock ? grid.inRect(x0, y0, x1, y1) : game.enemies
}

/** Saca de la partida a los enemigos sin vida y suelta sus gemas. */
function reap(game: Game, p: Player): void {
  const enemies = game.enemies
  // Se llama después de cada arma y casi siempre no murió nadie: ahí no hay nada que hacer
  let dead = 0
  while (dead < enemies.length && enemies[dead].hp > 0) dead++
  if (dead === enemies.length) return
  // Muere un jefe: se abre su cerco y deja un signo de pregunta
  for (const enemy of enemies) {
    if (enemy.hp > 0 || !isBoss(enemy.kind)) continue
    game.arenas = game.arenas.filter((a) => a.boss !== enemy.arena)
    for (const q of game.players) {
      q.bosses[enemy.kind] = (q.bosses[enemy.kind] ?? 0) + 1
      if (enemy.bornAt !== undefined) (q.bossTimes ??= {})[enemy.kind] = Math.min(q.bossTimes?.[enemy.kind] ?? Infinity, Math.round((game.clock - enemy.bornAt) * 10) / 10)
    }
    game.chests.push(dry(game, enemy.x, enemy.y))
    // Sus monedas quedan desparramadas alrededor
    for (let i = 0; i < (enemy.coins ?? BOSS_COINS); i++) {
      const angle = game.rng() * Math.PI * 2
      const far = 50 + Math.sqrt(game.rng()) * 170
      game.coins.push(dry(game, Math.min(game.worldWidth - 20, Math.max(20, enemy.x + Math.cos(angle) * far)), Math.min(game.worldHeight - 20, Math.max(20, enemy.y + Math.sin(angle) * far * 0.7))))
    }
    sound(game, 'jefe-muere')
  }
  let kept = 0
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i]
    if (enemy.hp > 0) {
      if (enemy.kind === 'cerco' && !game.arenas.some((a) => a.id === enemy.arena)) game.dying.push({ kind: enemy.kind, x: enemy.x, y: enemy.y, phase: enemy.phase, at: game.clock })
      else enemies[kept++] = enemy
    } else {
      p.kills++
      // Los del cerco cuentan como esqueletos
      const kind = enemy.kind === 'cerco' ? 'esqueleto' : enemy.kind
      p.killsByKind[kind] = (p.killsByKind[kind] ?? 0) + 1
      dropGem(game, enemy.x, enemy.y, (GEM_VALUE * (isBoss(enemy.kind) ? enemyHp(game.clock) * BOSS.xp * bossTimesOf[enemy.kind as BossKind].xp : enemy.kind === 'cerco' ? enemyHp(game.clock) : enemy.maxHp / factorOf(game))) / game.players.length)
      if (game.rng() < APPLE_CHANCE) {
        if (game.clock - game.appleAt >= APPLE_EVERY) {
          dropPickup(game, game.apples, enemy.x, enemy.y, MAX_APPLES)
          game.appleAt = game.clock
        }
      } else if (game.rng() < MAGNET_CHANCE && game.clock - game.magnetAt >= MAGNET_EVERY) {
        dropPickup(game, game.magnets, enemy.x, enemy.y, MAX_MAGNETS)
        game.magnetAt = game.clock
      }
      if (enemy.elite) for (let i = 0; i < ELITE.coins; i++) game.coins.push(dry(game, enemy.x + (i - 1) * 22, enemy.y + 10 - (i % 2) * 16))
      if (game.rng() < COIN_CHANCE) game.coins.push(dry(game, enemy.x + 8, enemy.y + 4))
      game.dying.push({ kind: enemy.kind, x: enemy.x, y: enemy.y, phase: enemy.phase, at: game.clock })
    }
  }
  enemies.length = kept
}

/**
 * Deja una gema. Si en la pantalla de alguien que la ve ya hay SCREEN_GEMS azules, su experiencia va a la gema roja de esa
 * pantalla (o nace una). Si en el mapa ya hay demasiadas, absorbe el valor de la más vieja que nadie tiene en pantalla.
 * La experiencia nunca se pierde.
 */
function dropGem(game: Game, deadX: number, deadY: number, value: number): void {
  const { x, y } = dry(game, deadX, deadY)
  const gems = game.gems
  for (const q of game.players) {
    if (!onScreen(q, x, y)) continue
    let blue = 0
    let red: Gem | undefined
    for (const g of gems) {
      if (!onScreen(q, g.x, g.y)) continue
      if (!g.red) blue++
      else if (!g.pull && !red) red = g
    }
    if (blue < SCREEN_GEMS) continue
    if (red) red.value += value
    else gems.push({ x, y, value, red: true })
    return
  }
  if (gems.length >= MAX_GEMS) {
    for (let i = 0; i < gems.length; i++) {
      const old = gems[i]
      if (old.pull || game.players.some((q) => !outOfView(q, old.x, old.y))) continue
      value += old.value
      gems.splice(i, 1)
      break
    }
  }
  gems.push({ x, y, value })
}

/** Lo que las pasivas le dan a las armas (ver `passiveBonus`) */
type Bonus = { damage: number; cooldown: number; extra: number; shot: number; size: number }

/** Dispara el arma. Devuelve false si no tenía a quién apuntar (y entonces queda lista para cuando aparezca alguien). */
function fire(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  if (weapon.id === 'arco' || weapon.id === 'compuesto') return fireArco(game, p, weapon, bonus)
  if (weapon.id === 'rayo' || weapon.id === 'tormenta') return fireRayo(game, p, weapon, bonus)
  if (weapon.id === 'kunai' || weapon.id === 'gemelos') return fireKunai(game, p, weapon, bonus)
  if (weapon.id === 'sigilo' || weapon.id === 'juramento') return castSigil(game, p, weapon, bonus)
  if (weapon.id === 'antorcha') return throwTorch(game, p, weapon, bonus)
  if (weapon.id === 'alabarda' || weapon.id === 'rey') return swingHalberd(game, p, weapon, bonus)
  if (weapon.id === 'hacha' || weapon.id === 'verdugo') return throwAxes(game, p, weapon, bonus)
  if (weapon.id === 'platano') return throwBananas(game, p, weapon, bonus)
  if (weapon.id === 'guinda') return kickBalls(game, p, weapon, bonus)
  if (weapon.id === 'calavera' || weapon.id === 'coro') return throwSkulls(game, p, weapon, bonus)
  if (isOrbital(weapon.id)) return launchOrbit(game, p, weapon, weapon.id, bonus)
  if (weapon.id === 'pentagrama' || weapon.id === 'luna') {
    // Solo los afecta la espera entre ataques (ver `eraserWait`); el borrado se hace al llegar la animación a su cuadro más brillante
    weapon.firedAt = game.clock
    weapon.erased = false
    sound(p, weapon.id === 'luna' ? 'luna' : 'pentagrama')
    return true
  }
  // Espada de combate o Espada vampírica (que golpea como la espada al máximo)
  const stats = slashStats(weapon.id === 'vampirica' ? 8 : weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  // Un golpe al frente; con el Lente partido, un golpe más por nivel en cadena rápida, alternando atrás y adelante.
  // La Espada vampírica da vueltas enteras (las de más, girando para el otro lado)
  const full = weapon.id === 'vampirica'
  for (let i = 0; i <= bonus.extra; i++) {
    weapon.swings.push({ at: game.clock + i * SWING_DELAY, facing: i % 2 === 0 ? p.facing : (-p.facing as 1 | -1), damage: stats.damage * bonus.damage * (full ? VAMPIRICA.damage : 1), size: bonus.size * (full ? VAMPIRICA.size : 1), done: false, full: full || undefined })
  }
  return true
}

/** Alabarda: hacia donde mira el jugador (la última dirección en que caminó) */
const halberdAim = (p: Player): number => Math.atan2(p.dirY, p.dirX)

/**
 * Alabarda: aparece apuntando hacia donde mira el jugador y, `ALABARDA.windup` segundos después, barre (mientras tanto
 * sigue su mirada). El eco sale al terminar el barrido (ver `updateSwings`). Ataca haya o no enemigos.
 */
function swingHalberd(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const angle = halberdAim(p)
  const rey = weapon.id === 'rey'
  const stats = rey ? reyStats() : alabardaStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  weapon.swings.push({
    at: game.clock + ALABARDA.windup,
    facing: Math.cos(angle) < 0 ? -1 : 1,
    angle,
    spread: rey ? REY.spread : undefined,
    damage: stats.damage * bonus.damage,
    size: bonus.size,
    // La velocidad de proyectil hace que el eco vaya más rápido y más lejos
    echo: { count: 1 + bonus.extra, speed: ALABARDA.echoSpeed * bonus.shot, range: stats.range * bonus.shot, bounce: rey },
    done: false,
  })
  return true
}

/**
 * Hacha: salen hacia arriba (una sola, hacia adelante; con más, abiertas en abanico de atrás hacia adelante) y caen.
 * Hacha del verdugo: salen en círculo, en todas las direcciones, y se tuercen en espiral.
 */
function throwAxes(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const verdugo = weapon.id === 'verdugo'
  const stats = verdugo ? { ...verdugoStats(), pierce: -1 } : hachaStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const y = p.y + SLASH.originY - 10
  if (verdugo) {
    const count = stats.count + 2 * bonus.extra
    const turn = game.rng() * Math.PI * 2
    for (let i = 0; i < count; i++) {
      const a = turn + (i * Math.PI * 2) / count
      const speed = VERDUGO.speed * bonus.shot
      p.axes.push({ weapon: 'verdugo', x: p.x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, gravity: 0, curl: VERDUGO.curl * bonus.shot, angle: a, spin: VERDUGO.spin, damage: stats.damage * bonus.damage, radius: VERDUGO.radius * bonus.size, left: -1, age: 0, hit: [] })
    }
  } else {
    const count = stats.count + bonus.extra
    // La Pluma acelera todo el vuelo: el mismo arco, recorrido antes
    const shot = bonus.shot
    const up = Math.sqrt(2 * HACHA.gravity * Math.max(HACHA.minRise, (y - p.view.y) * HACHA.rise))
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.35 + game.rng() * 0.65 : -0.45 + (1.45 * i) / (count - 1)
      const vx = p.facing * HACHA.side * t * shot
      const vy = -up * (0.96 + game.rng() * 0.08) * shot
      p.axes.push({ weapon: 'hacha', x: p.x, y, vx, vy, gravity: HACHA.gravity * shot * shot, curl: 0, angle: 0, spin: HACHA.spin * (vx >= 0 ? 1 : -1), damage: stats.damage * bonus.damage, radius: HACHA.radius * bonus.size, left: stats.pierce + p.mods.pierce, age: 0, hit: [] })
    }
  }
  sound(p, verdugo ? 'verdugo' : 'hacha')
  return true
}

/** Mueve las hachas: cada una pega una vez a cada enemigo que toca; se van al gastar sus golpes o al salir de la pantalla. */
function updateAxes(game: Game, p: Player, dt: number): void {
  let kept = 0
  for (const axe of p.axes) {
    axe.age += dt
    if (axe.curl) {
      const c = Math.cos(axe.curl * dt)
      const s = Math.sin(axe.curl * dt)
      const vx = axe.vx * c - axe.vy * s
      axe.vy = axe.vx * s + axe.vy * c
      axe.vx = vx
    }
    axe.vy += axe.gravity * dt
    axe.x += axe.vx * dt
    axe.y += axe.vy * dt
    axe.angle += axe.spin * dt
    for (const enemy of enemiesNear(game, axe.x, axe.y, axe.radius + ENEMY_RADIUS)) {
      if (axe.left === 0) break
      if (enemy.hp <= 0 || axe.hit.includes(enemy) || !orbHits(axe.x, axe.y, axe.radius, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
      axe.hit.push(enemy)
      if (axe.left > 0) axe.left--
      hurt(game, p, enemy, axe.damage, axe.weapon === 'verdugo' ? enemy.x - p.x : axe.vx, axe.weapon === 'verdugo' ? enemy.y - p.y : Math.abs(axe.vy) + 1, KNOCKBACK[axe.weapon], axe.weapon)
    }
    // Se va al gastar sus golpes, o al salir de la pantalla (el hacha, cayendo por abajo)
    const v = p.view
    const gone = axe.weapon === 'hacha' ? axe.vy > 0 && axe.y > v.y + v.height + 60 : outOfView(p, axe.x, axe.y)
    if (axe.left !== 0 && !gone && axe.age < 6) p.axes[kept++] = axe
  }
  p.axes.length = kept
  reap(game, p)
}

/** Calavera: la primera va al enemigo más cercano que se ve; las demás se abren a los costados. */
function throwSkulls(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const target = pickVisibleTarget(game, p)
  if (!target) return false
  const coro = weapon.id === 'coro'
  const stats = coro ? { interval: CORO.interval, damage: CORO.damage, count: CORO.count } : calaveraStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const y = p.y + SLASH.originY
  const aim = Math.atan2(target.y - y, target.x - p.x)
  const speed = CALAVERA.speed * bonus.shot * (coro ? CORO.speed : 1)
  for (let i = 0; i < stats.count + bonus.extra; i++) {
    const a = aim + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * CALAVERA.spread
    const skull: Skull = { x: p.x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, damage: stats.damage * bonus.damage, radius: CALAVERA.radius * bonus.size * (coro ? CORO.size : 1), age: 0, duration: coro ? CORO.duration : CALAVERA.duration, hitAt: new Map() }
    if (coro) skull.coro = 'coro'
    p.skulls.push(skull)
  }
  sound(p, 'calavera')
  return true
}

/** Guinda: la primera va al enemigo más cercano que se ve; las demás se abren a los costados. */
function kickBalls(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const target = pickVisibleTarget(game, p)
  if (!target) return false
  const stats = guindaStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const y = p.y + SLASH.originY
  const aim = Math.atan2(target.y - y, target.x - p.x)
  const speed = GUINDA.speed * bonus.shot
  for (let i = 0; i < stats.count + bonus.extra; i++) {
    const a = aim + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * GUINDA.spread
    p.balls.push({ x: p.x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, damage: stats.damage * bonus.damage, radius: GUINDA.radius * bonus.size, age: 0, left: stats.bounces + p.mods.pierce, last: null })
  }
  sound(p, 'guinda')
  return true
}

/** Mueve las pelotas: a cada enemigo que tocan le pegan y rebotan para cualquier lado, hasta gastar los rebotes o salir de la pantalla. */
function updateBalls(game: Game, p: Player, dt: number): void {
  if (!p.balls.length) return
  let kept = 0
  for (const b of p.balls) {
    b.age += dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.age >= GUINDA.duration || outOfView(p, b.x, b.y)) continue
    // El más cercano de los que toca, menos el que acaba de golpear
    let hit: Enemy | null = null
    let best = Infinity
    for (const enemy of enemiesNear(game, b.x, b.y, b.radius + ENEMY_RADIUS)) {
      if (enemy.hp <= 0 || enemy === b.last || !orbHits(b.x, b.y, b.radius, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
      const d = hypot(enemy.x - b.x, enemy.y - b.y)
      if (d < best) {
        best = d
        hit = enemy
      }
    }
    if (hit) {
      hurt(game, p, hit, b.damage, b.vx, b.vy, KNOCKBACK.guinda, 'guinda')
      if (b.left <= 0) continue
      b.left--
      b.last = hit
      const a = game.rng() * Math.PI * 2
      const speed = hypot(b.vx, b.vy)
      b.vx = Math.cos(a) * speed
      b.vy = Math.sin(a) * speed
    }
    p.balls[kept++] = b
  }
  p.balls.length = kept
  reap(game, p)
}

/** Mueve las calaveras: rebotan en los bordes de la pantalla y pegan a todo lo que cruzan, una vez por pasada, hasta apagarse. */
function updateSkulls(game: Game, p: Player, dt: number): void {
  if (!p.skulls.length) return
  let kept = 0
  let small = 0
  for (const s of p.skulls) if (s.coro === 'chica') small++
  const born: Skull[] = []
  const v = p.view
  for (const s of p.skulls) {
    s.age += dt
    if (s.age >= s.duration) continue
    // La chica se va al salir de la pantalla
    if (s.coro === 'chica' && (s.x < v.x - s.radius || s.x > v.x + v.width + s.radius || s.y < v.y - s.radius || s.y > v.y + v.height + s.radius)) continue
    const { vx, vy } = s
    moveSkull(s, v, dt)
    // Coro: al rebotar, la grande suelta una chica que sale hacia un costado del rebote
    if (s.coro === 'coro' && small + born.length < CORO.maxSmall && (Math.sign(vx) !== Math.sign(s.vx) || Math.sign(vy) !== Math.sign(s.vy))) {
      const turn = (born.length + small) % 2 ? CORO.small.turn : -CORO.small.turn
      const a = Math.atan2(s.vy, s.vx) + turn
      const speed = (hypot(s.vx, s.vy) * CORO.small.speed) / CORO.speed
      born.push({ x: s.x, y: s.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, damage: (s.damage * CORO.small.damage) / CORO.damage, radius: s.radius * CORO.small.size, age: 0, duration: CORO.duration, hitAt: new Map(), coro: 'chica' })
    }
    const id: WeaponId = s.coro ? 'coro' : 'calavera'
    for (const enemy of enemiesNear(game, s.x, s.y, s.radius + ENEMY_RADIUS)) {
      if (enemy.hp <= 0 || !orbHits(s.x, s.y, s.radius, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
      const last = s.hitAt.get(enemy)
      if (last !== undefined && game.clock - last < CALAVERA.hitEvery) continue
      s.hitAt.set(enemy, game.clock)
      hurt(game, p, enemy, s.damage, s.vx, s.vy, KNOCKBACK[id], id)
    }
    p.skulls[kept++] = s
  }
  p.skulls.length = kept
  for (const s of born) p.skulls.push(s)
  reap(game, p)
}

/** Margen con que un orbe junta lo que toca, además de su radio */
const ORBIT_PICKUP = 14

/** Último golpe de cada orbe a cada enemigo (por arma; no viaja en red) */
const orbitHitAt = new WeakMap<Weapon, WeakMap<Enemy, number>>()

/** Sol, Luna o Eclipse: sale una vuelta con lo que dan ahora las pasivas (el Lente suma uno por nivel, la Pluma acelera, la Biblia agranda y aleja). */
/** Cuánto del ancho del orbe (en veces su tamaño de golpe) se ve por fuera de su centro, para separar las órbitas */
const ORB_EDGE = 1.3
/** Cuánto se acerca la órbita al centro, en veces el tamaño del orbe, para que no quede medio afuera de la pantalla */
const ORB_OUT = 0.25
/** Con la órbita del Sol en su tope, hasta qué parte de ella llega la de la Luna */
const LUNAR_SHARE = 0.7
/** El Eclipse no se apaga: su vuelta "dura" esto (un número, para que viaje bien en las fotos de la partida en red) */
const ECLIPSE_FOREVER = 1e7

/**
 * Radio de la órbita para un área `area` (1 = sin mejoras). La Luna y el Eclipse se alejan lo que crece su orbe, así el
 * borde de adentro queda siempre en el mismo lugar; el Sol va por fuera de la Luna, sin pisarla.
 */
function orbitRadius(id: OrbitalId, area: number): number {
  const { lunar, sol } = ORBITALS
  const base = ORBITALS[id === 'eclipse' ? 'eclipse' : 'lunar']
  const radius = base.orbit + base.size * (area - 1) * ORB_EDGE
  return id === 'sol' ? Math.max(sol.orbit, radius + (lunar.size + sol.size) * area * ORB_EDGE) : radius
}

/**
 * Lanza los orbes. El tamaño de área agranda los orbes, sin tope, y aleja la órbita (ver `orbitRadius`), pero solo hasta
 * donde la mayor parte del orbe sigue en la pantalla del jugador (`ORB_OUT`). Con áreas enormes el Sol y la Luna no entran
 * separados y se pisan un poco; la Luna queda siempre por dentro (`LUNAR_SHARE`).
 */
function launchOrbit(game: Game, p: Player, weapon: Weapon, id: OrbitalId, bonus: Bonus): boolean {
  const base = ORBITALS[id]
  const stats = orbitalStats(id, weapon.level)
  const size = base.size * bonus.size
  const half = Math.min(p.view.width / 2, p.view.height / 2 - Math.abs(ORBIT_OFFSET_Y))
  // La Luna frena respecto del tope del Sol, así queda por dentro
  const limit = id === 'lunar' ? (half - ORBITALS.sol.size * bonus.size * ORB_OUT) * LUNAR_SHARE : half - size * ORB_OUT
  // El Eclipse gira siempre: cada tanto se actualiza con las pasivas del momento, sin cortar la vuelta ni volver a aparecer
  const keep = id === 'eclipse' && !!weapon.orbit
  if (!keep) weapon.firedAt = game.clock
  weapon.orbit = {
    // Selene: más orbes de Luna y de Eclipse según su nivel
    count: stats.count + bonus.extra + (id === 'sol' ? 0 : growthAt(p.character, p.level).moons),
    radius: Math.max(base.orbit, Math.min(orbitRadius(id, bonus.size), limit)),
    size,
    speed: base.speed * bonus.shot,
    duration: id === 'eclipse' ? ECLIPSE_FOREVER : stats.duration,
    damage: stats.damage * bonus.damage,
  }
  weapon.cooldown += stats.duration + stats.rest * bonus.cooldown
  if (!keep) orbitHitAt.set(weapon, new WeakMap())
  return true
}

/**
 * Golpes de los orbes: cada uno pega al enemigo que toca (como mucho cada `ORBIT_HIT_EVERY`) y lo empuja hacia afuera. El
 * Eclipse además deja una quemadura y hace que la experiencia y las manzanas que toca vayan hacia el jugador.
 */
function updateOrbits(game: Game, p: Player): void {
  const burner = !!statsOf(p.character).growth.burn
  for (const weapon of p.weapons) {
    const orbit = weapon.orbit
    if (!orbit || !isOrbital(weapon.id)) continue
    const age = game.clock - weapon.firedAt
    if (orbScale(orbit, age) <= 0) continue
    const id = weapon.id
    let hits = orbitHitAt.get(weapon)
    if (!hits) orbitHitAt.set(weapon, (hits = new WeakMap()))
    const cy = p.y + ORBIT_OFFSET_Y
    let killed = false
    for (let i = 0; i < orbit.count; i++) {
      const at = orbPosition(orbit, i, age)
      const ox = p.x + at.x
      const oy = cy + at.y
      for (const enemy of enemiesNear(game, ox, oy, orbit.size + ENEMY_RADIUS)) {
        if (enemy.hp <= 0 || !orbHits(ox, oy, orbit.size, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
        const last = hits.get(enemy)
        if (last !== undefined && game.clock - last < ORBIT_HIT_EVERY) continue
        hits.set(enemy, game.clock)
        hurt(game, p, enemy, orbit.damage, enemy.x - p.x, enemy.y - cy, KNOCKBACK[id], id)
        // El Sol solo quema con Solanne, y no pisa el sangrado de otra arma
        if (enemy.hp > 0 && (id === 'eclipse' || (id === 'sol' && burner && (!enemy.dot || enemy.dot.weapon === 'sol')))) {
          // Quemadura: 1/4 del daño base, una vez por segundo durante 2 s (se renueva si lo vuelve a tocar). Con Solanne dura
          // más, y renovarla no atrasa el próximo golpe
          const damage = (id === 'eclipse' ? ORBITALS.eclipse.damage * p.mods.damage : orbit.damage) * ECLIPSE_BURN.part
          const next = burner && enemy.dot?.weapon === id ? enemy.dot.next : game.clock + ECLIPSE_BURN.every
          enemy.dot = { damage, next, every: ECLIPSE_BURN.every, until: game.clock + ECLIPSE_BURN.time + growthAt(p.character, p.level).burn, by: p, weapon: id }
        }
        killed = true
      }
      // Juntan lo que tocan: el Eclipse, la experiencia y las manzanas (el Imán le agranda el alcance); el Sol y la Luna,
      // solo la experiencia y solo al nivel máximo
      if (id === 'eclipse' || weapon.level >= WEAPONS[id].maxLevel) {
        const reach = (orbit.size + ORBIT_PICKUP) * (id === 'eclipse' ? p.mods.magnet : 1)
        for (const gem of game.gems) if (!gem.pull && (gem.x - ox) ** 2 + (gem.y - oy) ** 2 <= reach * reach) gem.pull = true
        if (id === 'eclipse') for (const apple of [...game.apples, ...game.magnets, ...game.coins]) if (!apple.pull && (apple.x - ox) ** 2 + (apple.y - oy) ** 2 <= reach * reach) apple.pull = true
      }
    }
    if (killed) reap(game, p)
  }
}

/** Quemaduras del Eclipse y del Sol de Solanne: pegan cada segundo mientras duran */
function updateDots(game: Game): void {
  const killers = new Set<Player>()
  for (const enemy of game.enemies) {
    const dot = enemy.dot
    if (!dot || enemy.hp <= 0) continue
    if (game.clock >= dot.next) {
      dot.next += dot.every
      hurt(game, dot.by, enemy, dot.damage, 0, 0, 0, dot.weapon)
      if (enemy.hp <= 0) killers.add(dot.by)
    }
    if (game.clock >= dot.until) enemy.dot = undefined
  }
  for (const p of killers) if (game.players.includes(p)) reap(game, p)
}

/** Da los golpes de espada y alabarda que ya les toca, suelta los ecos de la alabarda y descarta los que terminaron de dibujarse. */
function updateSwings(game: Game, p: Player): void {
  for (const weapon of p.weapons) {
    if (weapon.id !== 'tajo' && weapon.id !== 'alabarda' && weapon.id !== 'rey' && weapon.id !== 'vampirica') continue
    const id = weapon.id
    for (const swing of weapon.swings) {
      // Alabarda esperando el golpe: sigue la mirada del jugador
      if (swing.angle !== undefined && !swing.done) {
        const aim = halberdAim(p)
        swing.angle = aim
        swing.facing = Math.cos(aim) < 0 ? -1 : 1
      }
      if (game.clock < swing.at) continue
      if (!swing.done) {
        swing.done = true
        sound(p, id === 'alabarda' || id === 'rey' ? id : 'espada')
        const swingReach = (swing.angle === undefined ? SLASH.radius + Math.abs(SLASH.originX) : ALABARDA.radius) * swing.size + ENEMY_RADIUS
        for (const enemy of enemiesNear(game, p.x, p.y, swingReach)) {
          if (!swingHits(swing, p.x, p.y, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
          const dealt = hurt(game, p, enemy, swing.damage, enemy.x - p.x, enemy.y - p.y, KNOCKBACK[id], id)
          // Espada vampírica: el corte sangra un tercio de lo que pegó, al segundo
          if (id === 'vampirica' && enemy.hp > 0) {
            const at = game.clock + VAMPIRICA.bleed.time
            enemy.dot = { damage: dealt * VAMPIRICA.bleed.part, next: at, every: VAMPIRICA.bleed.time, until: at, by: p, weapon: id }
          }
        }
        reap(game, p)
      }
      if (swing.echo && !swing.echoed && game.clock >= swing.at + ALABARDA.swingTime * 0.7) {
        swing.echoed = true
        const { count, speed, range } = swing.echo
        const base = swing.angle ?? 0
        // La alabarda suelta una sola media onda: los proyectiles extra le suman daño. La del rey, una por proyectil.
        const waves = swing.echo.bounce ? count : 1
        const damage = swing.damage * (swing.echo.bounce ? 1 : 1 + ALABARDA.echoExtra * (count - 1))
        for (let i = 0; i < waves; i++) {
          const angle = base + (i - (waves - 1) / 2) * ALABARDA.echoSpread
          const start = ALABARDA.echoStart * swing.size
          const sx = p.x + Math.cos(angle) * start
          const sy = p.y + ALABARDA.originY + Math.sin(angle) * start
          // El eco del rey rebota contra los bordes de la pantalla de cuando salió
          const rey = swing.echo.bounce ? { sx, sy, bx: p.view.x, by: p.view.y, bw: p.view.width, bh: p.view.height } : undefined
          p.echoes.push({ rey, x: sx, y: sy, angle, speed, damage, size: swing.size, left: range, range, hit: [], pierce: p.mods.pierce })
        }
        if (p.echoes.length > MAX_ECHOES) p.echoes.splice(0, p.echoes.length - MAX_ECHOES)
      }
    }
    const time = id === 'alabarda' || id === 'rey' ? ALABARDA.time : SLASH.time
    weapon.swings = weapon.swings.filter((swing) => !swing.done || game.clock - swing.at < time)
  }
}

/** ¿El punto se ve en la pantalla del jugador? */
const inView = (p: Player, x: number, y: number) => x >= p.view.x && x <= p.view.x + p.view.width && y >= p.view.y && y <= p.view.y + p.view.height

/**
 * Pentagrama y Profecía sangrienta, al llegar al cuadro más brillante: los dos matan a los enemigos de la
 * pantalla, que sueltan sus gemas. Antes de eso, el Pentagrama puede borrar las gemas que ya estaban en el suelo, con una
 * sola tirada para todas (los signos de pregunta y la maestría, nunca). La Luna, en cambio, atrae toda la experiencia del mapa.
 * Los dos juntan todas las monedas del mapa.
 */
function updateErasers(game: Game, p: Player): void {
  for (const weapon of p.weapons) {
    if (weapon.erased || (weapon.id !== 'pentagrama' && weapon.id !== 'luna')) continue
    if (game.clock < weapon.firedAt + eraseDelay(weapon.id)) continue
    weapon.erased = true
    const moon = weapon.id === 'luna'
    for (const coin of game.coins) coin.pull = true
    for (const enemy of game.enemies) {
      // Al jefe y a su cerco no los borra nada: hay que pelear
      if (enemy.hp <= 0 || heavy(enemy.kind) || !inView(p, enemy.x, enemy.y)) continue
      p.weaponDamage[weapon.id] = (p.weaponDamage[weapon.id] ?? 0) + enemy.hp
      p.damageDone += enemy.hp
      enemy.hp = 0
    }
    if (moon) {
      reap(game, p)
      for (const gem of game.gems) gem.pull = true
      continue
    }
    const { spare } = pentagramaStats(weapon.level)
    if (game.rng() >= spare) game.gems = game.gems.filter((gem) => !inView(p, gem.x, gem.y))
    // Recién ahora caen las gemas de los muertos, así no las borra
    reap(game, p)
  }
}

/** Último golpe de cada eco del rey a cada enemigo (no viaja en red) */
const reyHitAt = new WeakMap<Echo, WeakMap<Enemy, number>>()
const REY_HIT_EVERY = 0.5

/** Mueve los ecos de la alabarda: pegan una vez a cada enemigo que cruzan y se apagan al llegar a su alcance. */
function updateEchoes(game: Game, p: Player, dt: number): void {
  let kept = 0
  for (const echo of p.echoes) {
    const move = Math.min(echo.left, echo.speed * dt)
    echo.x += Math.cos(echo.angle) * move
    echo.y += Math.sin(echo.angle) * move
    echo.left -= move
    if (echo.rey) {
      // Alabarda del rey: cada parte de la media onda rebota sola contra el borde; pega a lo que toca cualquier parte, y al
      // mismo enemigo como mucho cada `REY_HIT_EVERY`
      const points = reyEchoPoints(echo)
      echo.x = points[(points.length - 1) >> 1].x
      echo.y = points[(points.length - 1) >> 1].y
      let hits = reyHitAt.get(echo)
      if (!hits) reyHitAt.set(echo, (hits = new WeakMap()))
      const reach = ALABARDA.echoDepth * echo.size + ENEMY_RADIUS + (Math.PI * REY_ECHO.radius * echo.size) / (REY_ECHO.points - 1) / 2
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      for (const q of points) {
        x0 = Math.min(x0, q.x)
        y0 = Math.min(y0, q.y)
        x1 = Math.max(x1, q.x)
        y1 = Math.max(y1, q.y)
      }
      const near = reach * reach
      for (const enemy of enemiesInRect(game, x0 - reach, y0 - reach, x1 + reach, y1 + reach)) {
        if (enemy.hp <= 0) continue
        const last = hits.get(enemy)
        if (last !== undefined && game.clock - last < REY_HIT_EVERY) continue
        // (un `for` a mano: son 40 puntos por cada enemigo cercano, en cada paso)
        let touched = false
        for (let i = 0; i < points.length && !touched; i++) {
          const dx = points[i].x - enemy.x
          const dy = points[i].y - enemy.y
          touched = dx * dx + dy * dy <= near
        }
        if (!touched) continue
        hits.set(enemy, game.clock)
        hurt(game, p, enemy, echo.damage, enemy.x - p.x, enemy.y - p.y, KNOCKBACK.rey, 'rey')
      }
      if (echo.left > 0) p.echoes[kept++] = echo
      continue
    }
    const radius = echoRadius(echo)
    for (const enemy of enemiesNear(game, echo.x - Math.cos(echo.angle) * radius, echo.y - Math.sin(echo.angle) * radius, radius + ALABARDA.echoDepth * echo.size + ENEMY_RADIUS)) {
      if (echo.damage <= 1e-9) break
      if (enemy.hp <= 0 || echo.hit.includes(enemy) || !echoHits(echo, enemy.x - echo.x, enemy.y - echo.y, radiusOf(enemy.kind))) continue
      echo.hit.push(enemy)
      // Con la Punta de obsidiana atraviesa los primeros gratis; después gasta lo que le saca a cada uno y, sin daño, se apaga
      const free = echo.pierce > 0
      if (free) echo.pierce--
      const dealt = free ? echo.damage : Math.min(echo.damage, enemy.hp)
      hurt(game, p, enemy, dealt, Math.cos(echo.angle), Math.sin(echo.angle), KNOCKBACK.alabarda / 2, 'alabarda')
      if (!free) echo.damage -= dealt
    }
    if (echo.left > 0 && echo.damage > 1e-9) p.echoes[kept++] = echo
  }
  p.echoes.length = kept
  reap(game, p)
}

/** El suelo se santifica bajo el jugador, haya o no enemigos. */
function castSigil(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const juramento = weapon.id === 'juramento'
  const stats = juramento ? juramentoStats() : sigiloStats(weapon.level)
  const wait = stats.interval * bonus.cooldown
  weapon.cooldown += wait
  weapon.firedAt = game.clock
  // Si el anterior sigue prendido, a la vista es el mismo círculo, sin apagarse ni volver a sonar. Los golpes no cambian:
  // cada lanzamiento sigue pegando de nuevo a los que están adentro
  const before = weapon.sigil
  weapon.sigil = { at: game.clock, damage: stats.damage * bonus.damage, radius: stats.radius * bonus.size, ticks: 0 }
  if (juramento) weapon.sigil.juramento = true
  if (wait < SIGILO.duration) weapon.sigil.steady = true
  if (before) weapon.sigil.since = before.since ?? before.at
  else sound(p, 'sigilo')
  return true
}

/** Da los golpes del suelo santificado (el primero apenas cae) y lo apaga al terminar. */
function updateSigils(game: Game, p: Player): void {
  for (const weapon of p.weapons) {
    const sigil = weapon.sigil
    if (!sigil) continue
    const age = game.clock - sigil.at
    if (sigil.ticks * SIGILO.tick < SIGILO.duration && age >= sigil.ticks * SIGILO.tick) {
      sigil.ticks++
    }
    // Apenas un enemigo toca el círculo (con cualquier parte del cuerpo) recibe el golpe y el empuje, y otra vez cada
    // `tick` mientras siga tocándolo; entre golpes lo sigue echando hacia afuera, así no se queda adentro.
    let hits = sigilHitAt.get(sigil)
    if (!hits) sigilHitAt.set(sigil, (hits = new WeakMap()))
    const repel = SIGIL_REPEL * p.mods.knock
    let killed = false
    for (const enemy of enemiesNear(game, p.x, p.y + SIGILO.offsetY, sigil.radius + ENEMY_RADIUS)) {
      if (enemy.hp <= 0) continue
      const dx = enemy.x - p.x
      const dy = enemy.y - p.y - SIGILO.offsetY
      if (!sigilHits(enemy.x - p.x, enemy.y - p.y, sigil.radius, radiusOf(enemy.kind))) continue
      if (sigil.juramento) slowDown(game, enemy, JURAMENTO.slow, JURAMENTO.slowFor)
      const last = hits.get(enemy)
      if (last === undefined || game.clock - last >= SIGILO.tick) {
        hits.set(enemy, game.clock)
        const id: WeaponId = sigil.juramento ? 'juramento' : 'sigilo'
        hurt(game, p, enemy, sigil.damage, dx, dy, KNOCKBACK[id], id)
        killed = true
      }
      const length = hypot(dx, dy) || 1
      const ux = dx / length
      const uy = dy / length
      if (heavy(enemy.kind)) continue
      const outward = enemy.kx * ux + enemy.ky * uy
      const wanted = repel * (1 - (enemy.resist ?? 0))
      if (outward < wanted) {
        enemy.kx += (wanted - outward) * ux
        enemy.ky += (wanted - outward) * uy
      }
    }
    if (killed) reap(game, p)
    if (age >= SIGILO.duration) weapon.sigil = null
  }
}

/** La flecha sale hacia el enemigo más cercano de los que se ven; si salen varias, en abanico. */
function fireArco(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const target = pickVisibleTarget(game, p)
  if (!target) return false
  const compuesto = weapon.id === 'compuesto'
  const stats = compuesto ? compuestoStats() : arcoStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const base = Math.atan2(target.y - (p.y + SLASH.originY), target.x - p.x)
  const count = stats.count + 2 * bonus.extra // el Lente suma una flecha a cada costado por nivel
  sound(p, 'arco')
  for (let i = 0; i < count; i++) {
    const angle = base + (i - (count - 1) / 2) * ARCO.spread
    p.projectiles.push({
      x: p.x,
      y: p.y + SLASH.originY,
      vx: Math.cos(angle) * ARCO.speed * bonus.shot,
      vy: Math.sin(angle) * ARCO.speed * bonus.shot,
      angle,
      damage: stats.damage * bonus.damage,
      hit: [],
      pierce: p.mods.pierce * (compuesto ? COMPUESTO.pierce : 1),
      ...(compuesto ? { compuesto: true } : {}),
    })
  }
  return true
}

/** Margen con el que se predice un golpe: un roce no cuenta como seguro */
const PREDICT_SLACK = 4

/**
 * Cuánto daño ya viene en camino hacia cada enemigo de `pool` (los que se ven: son los únicos a los que se apunta): tajos
 * y rayos por caer, y flechas y kunais en vuelo. La flecha gasta su daño en los enemigos que cruza, en orden; el kunai se
 * clava en el primero. Los de fuera de la pantalla no cambian la cuenta de los de adentro: una
 * flecha que sale del jugador los cruza después.
 */
function incomingDamage(game: Game, p: Player, pool: Enemy[]): Map<Enemy, number> {
  const pending = new Map<Enemy, number>()
  const hpLeft = (enemy: Enemy) => enemy.hp - (pending.get(enemy) ?? 0)
  const add = (enemy: Enemy, damage: number) => pending.set(enemy, (pending.get(enemy) ?? 0) + damage)

  for (const weapon of p.weapons) {
    for (const swing of weapon.swings) {
      // La alabarda cambia de blanco hasta el golpe: no se cuenta como daño seguro
      if (swing.done || swing.angle !== undefined) continue
      for (const enemy of pool) if (swingHits(swing, p.x, p.y, enemy.x, enemy.y, radiusOf(enemy.kind) - PREDICT_SLACK)) add(enemy, swing.damage)
    }
  }
  for (const { sigil } of p.weapons) {
    // Solo a quien lo toca y ya puede recibir otro golpe
    if (!sigil || game.clock - sigil.at >= SIGILO.duration) continue
    const hits = sigilHitAt.get(sigil)
    for (const enemy of pool) {
      const last = hits?.get(enemy)
      if ((last === undefined || game.clock - last >= SIGILO.tick - 0.25) && sigilHits(enemy.x - p.x, enemy.y - p.y, sigil.radius, radiusOf(enemy.kind) - PREDICT_SLACK)) add(enemy, sigil.damage)
    }
  }
  for (const s of p.strikes) {
    if (s.hit) continue
    for (const enemy of pool) if (hypot(enemy.x - s.x, enemy.y - s.y) <= s.radius + radiusOf(enemy.kind) - PREDICT_SLACK) add(enemy, s.damage)
  }

  /** Enemigos que cruza un tramo recto, del más cercano al más lejano */
  const along = (x: number, y: number, angle: number, range: number, radius: number, hit: object[]): Enemy[] => {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const found: { enemy: Enemy; at: number }[] = []
    for (const enemy of pool) {
      if (hpLeft(enemy) <= 0 || hit.includes(enemy)) continue
      const dx = enemy.x - x
      const dy = enemy.y - y
      const at = dx * cos + dy * sin
      if (at < 0 || at > range) continue
      if (Math.abs(-dx * sin + dy * cos) <= radiusOf(enemy.kind) + radius - PREDICT_SLACK) found.push({ enemy, at })
    }
    return found.sort((a, b) => a.at - b.at).map((f) => f.enemy)
  }

  for (const d of p.projectiles) {
    let budget = d.damage
    for (const enemy of along(d.x, d.y, d.angle, hypot(p.view.width, p.view.height), ARCO.radius, d.hit)) {
      if (budget <= 1e-9) break
      const dealt = Math.min(budget, hpLeft(enemy))
      add(enemy, dealt)
      budget -= dealt
    }
  }
  // El kunai se clava en el primero que toca (y con la Punta de obsidiana, también en los de atrás)
  for (const k of p.kunais) {
    for (const enemy of along(k.x, k.y, k.angle, hypot(p.view.width, p.view.height), KUNAI.radius, k.hit).slice(0, 1 + k.pierce)) add(enemy, k.damage)
  }
  return pending
}

/**
 * Blanco de las armas que apuntan: el enemigo más cercano que cumpla `valid`, saltando a los que ya van a morir por lo que
 * hay en camino (así el siguiente proyectil va al segundo más cercano). Si todos están condenados, va al más cercano.
 */
function pickTarget(game: Game, p: Player, pool: Enemy[]): Enemy | null {
  if (!pool.length) return null
  const pending = incomingDamage(game, p, pool)
  let best: Enemy | null = null
  let bestDistance = Infinity
  let nearest: Enemy | null = null
  let nearestDistance = Infinity
  for (const enemy of pool) {
    // Al cerco no le apuntan (si no, taparía a los demás); igual lo golpea lo que lo cruza
    if (enemy.hp <= 0 || enemy.kind === 'cerco') continue
    const d = (enemy.x - p.x) ** 2 + (enemy.y - p.y) ** 2
    if (d < nearestDistance) {
      nearestDistance = d
      nearest = enemy
    }
    if (d < bestDistance && (pending.get(enemy) ?? 0) < enemy.hp) {
      bestDistance = d
      best = enemy
    }
  }
  return best ?? nearest
}

/** El kunai elige el enemigo más cercano de los que se ven y deja en cola los kunais que salen, uno tras otro, hacia él. */
/** Cuánto puede estar el centro de un enemigo fuera de la pantalla y ya contar como visible (su dibujo ya asoma) */
const VISIBLE_MARGIN = 20

function pickVisibleTarget(game: Game, p: Player): Enemy | null {
  const { x: left, y: top } = p.view
  const m = VISIBLE_MARGIN
  const x0 = left - m
  const y0 = top - m
  const x1 = left + p.view.width + m
  const y1 = top + p.view.height + m
  // Solo los que se ven (con la grilla, sin recorrer todo el mapa): con mucha velocidad de ataque esto se calcula muchas
  // veces por cuadro, y recorrer todos los enemigos por cada proyectil en vuelo hacía caer los cuadros por segundo
  const pool = enemiesInRect(game, x0, y0, x1, y1).filter((enemy) => enemy.hp > 0 && enemy.x >= x0 && enemy.x <= x1 && enemy.y >= y0 && enemy.y <= y1)
  return pickTarget(game, p, pool)
}

function fireKunai(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const target = pickVisibleTarget(game, p)
  if (!target) return false
  const twins = weapon.id === 'gemelos'
  const stats = twins ? gemelosStats(bonus.extra) : kunaiStats(weapon.level)
  // La espera corre desde que sale el primero: no se espera a que salga el último de la cola
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  for (let i = 0; i < (twins ? stats.count : stats.count + bonus.extra); i++) {
    weapon.queue.push({ at: game.clock + i * KUNAI.delay, target, damage: stats.damage * bonus.damage, speed: stats.speed * bonus.shot })
  }
  return true
}

/** Saca de la cola los kunais que ya les toca, desde donde está el jugador en ese momento y hacia donde esté el blanco. */
function launchKunais(game: Game, p: Player): void {
  for (const weapon of p.weapons) {
    if ((weapon.id !== 'kunai' && weapon.id !== 'gemelos') || !weapon.queue.length) continue
    const id = weapon.id
    const waiting: typeof weapon.queue = []
    for (const q of weapon.queue) {
      if (game.clock < q.at) {
        waiting.push(q)
        continue
      }
      const x = p.x
      const y = p.y + SLASH.originY
      // El blanco se elige al salir: si los anteriores ya matan al más cercano, va al siguiente
      const target = pickVisibleTarget(game, p) ?? q.target
      const dx = target.x - x
      const dy = target.y - y
      sound(p, 'kunai')
      p.kunais.push({ weapon: id, x, y, angle: Math.atan2(dy, dx), speed: q.speed, damage: q.damage, hit: [], pierce: p.mods.pierce })
    }
    weapon.queue = waiting
  }
}

/** Mueve los kunais: cada uno se clava en el primer enemigo que toca (con la Punta de obsidiana, también en los siguientes). */
function updateKunais(game: Game, p: Player, dt: number): void {
  if (p.blasts.length) p.blasts = p.blasts.filter((b) => game.clock - b.at < BLAST_TIME)
  if (!p.kunais.length) return
  // Kunais gemelos que nacen de un estallido en este paso (se suman al final)
  const born: Kunai[] = []
  let kept = 0
  for (const k of p.kunais) {
    const move = k.speed * dt
    k.x += Math.cos(k.angle) * move
    k.y += Math.sin(k.angle) * move
    let flying = true
    for (const enemy of enemiesNear(game, k.x, k.y, ENEMY_RADIUS + KUNAI.radius)) {
      if (enemy.hp <= 0 || k.hit.includes(enemy) || hypot(enemy.x - k.x, enemy.y - k.y) > radiusOf(enemy.kind) + KUNAI.radius) continue
      k.hit.push(enemy)
      hurt(game, p, enemy, k.damage, Math.cos(k.angle), Math.sin(k.angle), KNOCKBACK[k.weapon], k.weapon)
      markEnemy(game, p, enemy, k, born)
      if (k.pierce-- <= 0) {
        flying = false
        break
      }
    }
    if (flying && !outOfView(p, k.x, k.y)) p.kunais[kept++] = k
  }
  p.kunais.length = kept
  p.kunais.push(...born)
  reap(game, p)
}

/** Deja el kunai clavado; si con él ya hay `KUNAI.marks` del mismo jugador, estallan todos */
function markEnemy(game: Game, p: Player, enemy: Enemy, k: Kunai, born: Kunai[]): void {
  const stuck = enemy.stuck ?? []
  const mine = stuck.filter((s) => s.by === p && s.weapon === k.weapon)
  if (mine.length + 1 < KUNAI.marks) {
    if (enemy.hp > 0) enemy.stuck = [...stuck, { by: p, weapon: k.weapon, angle: k.angle }]
    return
  }
  enemy.stuck = stuck.filter((s) => !mine.includes(s))
  const { x, y } = enemy
  const radius = KUNAI.blast * p.mods.size
  p.blasts.push({ x, y, at: game.clock, radius })
  sound(p, 'kunai-remate')
  // El marcado y los más cercanos, hasta `most`: con cientos apilados, sin tope cada estallido limpiaba la pantalla
  const near = enemiesNear(game, x, y, radius + ENEMY_RADIUS)
    .map((other) => ({ other, d: hypot(other.x - x, other.y - y) }))
    .filter(({ other, d }) => other.hp > 0 && d <= radius + radiusOf(other.kind))
  if (near.length > KUNAI.most) near.sort((a, b) => a.d - b.d).length = KUNAI.most
  for (const { other } of near) {
    hurt(game, p, other, k.damage * KUNAI.finish, other.x - x, other.y - y, KNOCKBACK[k.weapon], k.weapon)
  }
  if (k.weapon !== 'gemelos') return
  // Kunais gemelos: del estallido sale otro par, hacia los dos enemigos más cercanos que queden (o para cualquier lado).
  // Ese par no atraviesa: con la Punta de obsidiana cada estallido causaba más de uno nuevo y la cadena no terminaba nunca
  const next = enemiesInRect(game, p.view.x, p.view.y, p.view.x + p.view.width, p.view.y + p.view.height)
    .filter((e) => e !== enemy && e.hp > 0 && e.kind !== 'cerco' && inView(p, e.x, e.y))
    .map((e) => ({ e, d: (e.x - x) ** 2 + (e.y - y) ** 2 }))
    .sort((a, b) => a.d - b.d)
  for (let i = 0; i < 2; i++) {
    const to = next[i]?.e
    born.push({ weapon: k.weapon, x, y, angle: to ? Math.atan2(to.y - y, to.x - x) : game.rng() * Math.PI * 2, speed: k.speed, damage: k.damage, hit: [enemy], pierce: 0 })
  }
}

/** Plátano: sale hacia el enemigo más cercano que se ve; los de más, abiertos a los costados y con la curva para el otro lado. */
function throwBananas(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const target = pickVisibleTarget(game, p)
  if (!target) return false
  const stats = platanoStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const y = p.y + SLASH.originY
  const aim = Math.atan2(target.y - y, target.x - p.x)
  const lead = bananaLead(hypot(target.x - p.x, target.y - y))
  for (let i = 0; i < stats.count + bonus.extra; i++) {
    const side = i % 2 ? -1 : 1
    p.bananas.push({ at: game.clock, x: p.x, y, angle: aim + (Math.ceil(i / 2) * PLATANO.spread - lead) * side, side, duration: PLATANO.duration / bonus.shot, damage: stats.damage * bonus.damage, radius: stats.radius * bonus.size, hit: [], back: false })
  }
  sound(p, 'platano')
  return true
}

/** Mueve los plátanos: pegan a todo lo que cruzan, una vez a la ida y otra a la vuelta, hasta llegar a la mano. */
function updateBananas(game: Game, p: Player, dt: number): void {
  if (!p.bananas.length) return
  p.bananas = p.bananas.filter((b) => {
    const at = bananaAt(b, p.x, p.y + SLASH.originY, game.clock)
    if (at.t >= 1) return false
    if (!b.back && at.t >= 0.5) {
      b.back = true
      b.hit = []
    }
    const before = bananaAt(b, p.x, p.y + SLASH.originY, game.clock - dt)
    for (const enemy of enemiesNear(game, at.x, at.y, b.radius + ENEMY_RADIUS)) {
      if (enemy.hp <= 0 || b.hit.includes(enemy) || !orbHits(at.x, at.y, b.radius, enemy.x, enemy.y, radiusOf(enemy.kind))) continue
      b.hit.push(enemy)
      hurt(game, p, enemy, b.damage, at.x - before.x, at.y - before.y, KNOCKBACK.platano, 'platano')
    }
    return true
  })
  reap(game, p)
}

/** El rayo elige al azar entre los enemigos que se ven en pantalla (distintos entre sí) y cae sobre ellos. */
function fireRayo(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const { x: left, y: top } = p.view
  const visible = game.enemies.filter((e) => e.hp > 0 && e.kind !== 'cerco' && e.x >= left && e.x <= left + p.view.width && e.y >= top && e.y <= top + p.view.height)
  if (!visible.length) return false
  // La Tormenta magnética cae como el rayo al máximo, y atrae desde `pull` veces su radio (el Imán lo agranda)
  const storm = weapon.id === 'tormenta'
  const stats = rayoStats(storm ? 8 : weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  for (let i = 0; i < stats.count + bonus.extra && visible.length; i++) {
    const [target] = visible.splice(Math.floor(game.rng() * visible.length), 1)
    const radius = stats.radius * bonus.size
    p.strikes.push({ x: target.x, y: target.y, at: game.clock, damage: stats.damage * bonus.damage, radius, hit: false, ...(storm ? { storm: { pull: radius * TORMENTA.pull, force: TORMENTA.pullSpeed * p.mods.magnet, second: false } } : {}) })
  }
  return true
}

/**
 * Tira la antorcha al enemigo más cercano de los que se ven, apuntando adonde va a estar cuando caiga (los enemigos
 * caminan hacia el jugador). Si no hay ninguno, cae delante, hacia donde camina el jugador. Las de más (Lente) salen
 * repartidas: la segunda al lado contrario, y con más, en círculo, a la misma distancia.
 */
function throwTorch(game: Game, p: Player, weapon: Weapon, bonus: Bonus): boolean {
  const stats = antorchaStats(weapon.level)
  weapon.cooldown += stats.interval * bonus.cooldown
  weapon.firedAt = game.clock
  const speed = ANTORCHA.speed * Math.min(bonus.shot, ANTORCHA.maxShot)
  const target = pickVisibleTarget(game, p)
  let angle = Math.atan2(p.dirY, p.dirX)
  let distance = ANTORCHA.idleDistance
  if (target) {
    // Dónde va a estar: se adelanta el blanco lo que camina mientras la antorcha vuela (dos pasadas alcanzan)
    const walkSpeed = walkSpeedOf(target.kind, game.clock)
    let tx = target.x
    let ty = target.y
    for (let i = 0; i < 2; i++) {
      const t = hypot(tx - p.x, ty - p.y) / speed
      const ex = p.x - target.x
      const ey = p.y - target.y
      const d = hypot(ex, ey) || 1
      const walk = Math.min(d - contactOf(target.kind), walkSpeed * t)
      tx = target.x + (ex / d) * Math.max(0, walk)
      ty = target.y + (ey / d) * Math.max(0, walk)
    }
    angle = Math.atan2(ty - p.y, tx - p.x)
    distance = Math.min(ANTORCHA.range, hypot(tx - p.x, ty - p.y))
  }
  const count = 1 + bonus.extra
  for (let i = 0; i < count; i++) {
    const a = angle + (i * Math.PI * 2) / count
    const toX = Math.max(0, Math.min(game.worldWidth, p.x + Math.cos(a) * distance))
    const toY = Math.max(0, Math.min(game.worldHeight, p.y + Math.sin(a) * distance))
    p.torches.push({
      fromX: p.x,
      fromY: p.y + SLASH.originY,
      toX,
      toY,
      at: game.clock,
      time: Math.max(0.2, hypot(toX - p.x, toY - p.y) / speed),
      damage: stats.damage * bonus.damage,
      burn: stats.burn * bonus.damage,
      duration: stats.duration,
      radius: stats.radius * bonus.size,
      spin: Math.cos(a) >= 0 ? 1 : -1,
    })
  }
  sound(p, 'antorcha')
  return true
}

/** Las antorchas que llegan al suelo estallan (golpe y empujón) y dejan fuego; el fuego quema cada `tick` mientras dura. */
function updateTorches(game: Game, p: Player): void {
  let kept = 0
  for (const t of p.torches) {
    if (game.clock - t.at < t.time) {
      p.torches[kept++] = t
      continue
    }
    for (const enemy of enemiesNear(game, t.toX, t.toY, t.radius + ENEMY_RADIUS)) {
      if (enemy.hp > 0 && fireHits(enemy.x - t.toX, enemy.y - t.toY, t.radius, radiusOf(enemy.kind))) hurt(game, p, enemy, t.damage, enemy.x - t.toX, enemy.y - t.toY, KNOCKBACK.antorcha, 'antorcha')
    }
    p.fires.push({ x: t.toX, y: t.toY, at: game.clock, burn: t.burn, duration: t.duration, radius: t.radius, ticks: 0 })
    sound(p, 'antorcha-impacto')
  }
  p.torches.length = kept

  kept = 0
  for (const f of p.fires) {
    const age = game.clock - f.at
    const nextTick = ANTORCHA.impactTime + f.ticks * ANTORCHA.tick
    if (age >= nextTick && nextTick < f.duration) {
      f.ticks++
      for (const enemy of enemiesNear(game, f.x, f.y, f.radius + ENEMY_RADIUS)) {
        if (enemy.hp > 0 && fireHits(enemy.x - f.x, enemy.y - f.y, f.radius, radiusOf(enemy.kind))) hurt(game, p, enemy, f.burn, 0, 0, 0, 'antorcha')
      }
    }
    if (age < f.duration) p.fires[kept++] = f
  }
  p.fires.length = kept
  reap(game, p)
}

/** Camino infernal: dónde dejó la última llama cada jugador, cuándo se vuelve a revisar qué pisan y cuándo puede quemarse otra vez cada enemigo */
const trails = new WeakMap<Player, { x: number; y: number; at: number; next: number; heard: number; burnAt: WeakMap<Enemy, number> }>()

/**
 * Deja una llama cada tantos píxeles recorridos (por eso, a más velocidad, más largo es el camino). Un enemigo se quema una
 * vez cada `CAMINO.tick`, pise las llamas que pise. El Reloj de arena y la velocidad de ataque hacen que queme más seguido.
 */
function updateTrail(game: Game, p: Player, bonus: Bonus): void {
  const weapon = p.down ? undefined : p.weapons.find((w) => w.id === 'camino' || w.id === 'averno')
  if (!weapon && !p.trail.length) return
  let mark = trails.get(p)
  if (!mark) trails.set(p, (mark = { x: p.x, y: p.y, at: game.clock, next: 0, heard: -Infinity, burnAt: new WeakMap() }))
  let distance = hypot(p.x - mark.x, p.y - mark.y)
  // Un salto (se levantó, se reconectó) no deja camino
  if (!weapon || distance > CAMINO.jump) {
    mark.x = p.x
    mark.y = p.y
  } else {
    const averno = weapon.id === 'averno'
    const stats = averno ? AVERNO : caminoStats(weapon.level)
    const radius = stats.radius * bonus.size
    const gap = radius * CAMINO.gap
    // Senda del averno: quema más cuanto más rápido corrés
    const burn = stats.burn * bonus.damage * (averno ? speedOf(p) : 1)
    while (distance >= gap) {
      mark.x += ((p.x - mark.x) / distance) * gap
      mark.y += ((p.y - mark.y) / distance) * gap
      distance -= gap
      const flame: Flame = { x: mark.x, y: mark.y, at: game.clock, duration: stats.duration, radius, burn }
      if (averno) flame.averno = true
      p.trail.push(flame)
      mark.at = game.clock
    }
    // Un pedido por segundo alcanza: los sonidos se superponen y suenan como un fuego seguido
    if (p.trail.length && Math.abs(game.clock - mark.heard) >= 1) {
      mark.heard = game.clock
      sound(p, averno ? 'averno' : 'fuego')
    }
    // Quieto: el fuego arde bajo sus pies
    if (game.clock < mark.at || game.clock - mark.at >= CAMINO.still.every) {
      mark.at = game.clock
      const flame: Flame = { x: p.x, y: p.y, at: game.clock, duration: CAMINO.still.duration, radius: radius * CAMINO.still.wide, burn }
      if (averno) flame.averno = true
      p.trail.push(flame)
    }
  }
  if (p.trail.some((f) => game.clock - f.at >= f.duration)) p.trail = p.trail.filter((f) => game.clock - f.at < f.duration)
  // Qué enemigos las pisan se mira unas 12 veces por segundo: alcanza y con caminos largos ahorra mucho
  if (game.clock < mark.next && mark.next - game.clock < 1) return
  mark.next = game.clock + CAMINO.check
  for (const f of p.trail) {
    for (const enemy of enemiesNear(game, f.x, f.y, f.radius + ENEMY_RADIUS)) {
      if (enemy.hp <= 0 || !fireHits(enemy.x - f.x, enemy.y - f.y, f.radius, radiusOf(enemy.kind))) continue
      if (f.averno) slowDown(game, enemy, AVERNO.slow, AVERNO.slowFor)
      // Al salir de las llamas sigue quemándose (sin pisar la quemadura de otra arma)
      const id: WeaponId = f.averno ? 'averno' : 'camino'
      const every = CAMINO.tick * bonus.cooldown
      if (!enemy.dot || enemy.dot.weapon === id || enemy.dot.until <= game.clock) enemy.dot = { damage: f.burn, next: game.clock + every, every, until: game.clock + CAMINO.linger, by: p, weapon: id }
      if (game.clock < (mark.burnAt.get(enemy) ?? 0)) continue
      mark.burnAt.set(enemy, game.clock + CAMINO.tick * bonus.cooldown - CAMINO.check / 2)
      hurt(game, p, enemy, f.burn, 0, 0, 0, id)
    }
  }
  reap(game, p)
}

/** Hace caer los rayos: al llegar al suelo dañan a todo lo que esté dentro de su radio; después se descartan. */
function updateStrikes(game: Game, p: Player, dt: number): void {
  const list = p.strikes
  let kept = 0
  for (const s of list) {
    const age = game.clock - s.at
    const storm = s.storm
    const id = storm ? 'tormenta' : 'rayo'
    const blast = () => {
      sound(p, id)
      for (const enemy of enemiesNear(game, s.x, s.y, s.radius + ENEMY_RADIUS)) {
        if (hypot(enemy.x - s.x, enemy.y - s.y) <= s.radius + radiusOf(enemy.kind)) hurt(game, p, enemy, s.damage, enemy.x - s.x, enemy.y - s.y, KNOCKBACK[id], id)
      }
      reap(game, p)
    }
    if (!s.hit && age >= (storm ? STORM_FIRST : RAYO_DELAY)) {
      s.hit = true
      blast()
    }
    if (storm && s.hit && !storm.second) {
      // Entre los dos golpes, atrae hacia el centro a los que están al alcance (sin pasarse del medio); el Imán da la fuerza
      const pull = storm.force * dt
      for (const enemy of enemiesNear(game, s.x, s.y, storm.pull + ENEMY_RADIUS)) {
        if (enemy.hp <= 0 || heavy(enemy.kind)) continue
        const dx = s.x - enemy.x
        const dy = s.y - enemy.y
        const d = hypot(dx, dy)
        if (d > storm.pull + radiusOf(enemy.kind) || d < 1) continue
        const move = Math.min(pull, d * 0.5)
        enemy.x += (dx / d) * move
        enemy.y += (dy / d) * move
      }
      if (age >= STORM_SECOND) {
        storm.second = true
        blast()
      }
    }
    if (age < (storm ? STORM_TIME : RAYO_TIME)) list[kept++] = s
  }
  list.length = kept
}

/**
 * Mueve las flechas y golpea a los enemigos que cruzan. Son tan rápidas que en un paso avanzan más que el ancho de un
 * enemigo: se mide contra todo el tramo recorrido y se golpea en orden, del más cercano al más lejano.
 */
function moveProjectiles(game: Game, p: Player, dt: number): void {
  const list = p.projectiles
  const reach = ENEMY_RADIUS + ARCO.radius
  let kept = 0
  for (let i = 0; i < list.length; i++) {
    const d = list[i]
    const sx = d.vx * dt
    const sy = d.vy * dt
    const length = hypot(sx, sy)
    const crossed: { enemy: Enemy; along: number }[] = []
    for (const enemy of enemiesInRect(game, Math.min(d.x, d.x + sx) - reach, Math.min(d.y, d.y + sy) - reach, Math.max(d.x, d.x + sx) + reach, Math.max(d.y, d.y + sy) + reach)) {
      if (enemy.hp <= 0 || d.hit.includes(enemy)) continue
      const ex = enemy.x - d.x
      const ey = enemy.y - d.y
      const t = length ? Math.max(0, Math.min(1, (ex * sx + ey * sy) / (length * length))) : 0
      if (hypot(ex - sx * t, ey - sy * t) <= reach) crossed.push({ enemy, along: t })
    }
    crossed.sort((a, b) => a.along - b.along)
    for (const { enemy } of crossed) {
      if (d.damage <= 1e-9) break
      // Con la Punta de obsidiana atraviesa los primeros sin gastar nada. Después atraviesa mientras le quede daño: a cada
      // enemigo le saca como mucho lo que le queda de vida (la del Arco compuesto tira el crítico antes, así si sale gasta solo
      // lo que hace falta antes de multiplicarse)
      const crit = !!d.compuesto && p.crit > 0 && game.rng() < p.crit
      const times = crit ? CRIT_MULTIPLIER + p.mods.critDamage + COMPUESTO.critBonus : 1
      const free = d.pierce > 0
      if (free) d.pierce--
      const dealt = free ? d.damage : Math.min(d.damage, enemy.hp / times)
      if (d.compuesto) hurt(game, p, enemy, dealt, d.vx, d.vy, KNOCKBACK.compuesto, 'compuesto', { crit, bonus: COMPUESTO.critBonus })
      else hurt(game, p, enemy, dealt, d.vx, d.vy, KNOCKBACK.arco, 'arco')
      if (!free) d.damage -= dealt
      d.hit.push(enemy)
    }
    d.x += sx
    d.y += sy
    if (d.damage > 1e-9 && !outOfView(p, d.x, d.y)) list[kept++] = d
  }
  list.length = kept
  reap(game, p)
}

/** Sabiduría: la única pasiva que vale para todo el grupo; las de cada jugador se suman y todos ganan lo mismo. */
export function groupXp(players: Player[]): number {
  return players.reduce((total, p) => total + wisdomOf(p), 1)
}

/** Suma experiencia a todos (es compartida); cada nivel completado deja una mejora por elegir a cada uno. */
function gainXp(game: Game, amount: number): void {
  let leveled = false
  const xp = groupXp(game.players)
  for (const p of game.players) {
    p.xp += amount * xp
    while (p.xp >= xpForNext(p.level)) {
      p.xp -= xpForNext(p.level)
      p.level++
      p.pendingLevels++
      leveled = true
      // Lo que el personaje gana de vida por nivel también cura (si no, la barra quedaría más vacía que antes)
      if (!p.down) p.health += statsOf(p.character).growth.health ?? 0
    }
  }
  if (leveled) sound(game, 'nivel')
}

/**
 * Pentagrama y Profecía sangrienta (esperas largas): cuántos segundos le faltan para activarse y cuánto es la espera entera.
 * Decide cuándo se activan y lo muestra el reloj del casillero. Se calcula siempre con las mejoras actuales, así que subir
 * el Reloj de arena o el arma acorta también la espera que ya está corriendo. Sale de `firedAt`, que también llega en red.
 * null para las demás armas.
 */
export function eraserWait(p: Player, weapon: Weapon, clock: number): { left: number; total: number } | null {
  if (weapon.id !== 'pentagrama' && weapon.id !== 'luna') return null
  const base = weapon.id === 'luna' ? LUNA.interval : pentagramaStats(weapon.level).interval
  // El Reloj de la partida más el de la Tienda, hasta el máximo de uno (con más, la espera llegaría a cero)
  let reloj = 0
  for (const passive of p.passives) if (passive.id === 'reloj') reloj += passive.level
  for (const passive of p.shop) if (passive.id === 'reloj') reloj += passive.level
  reloj = Math.min(reloj, PASSIVES.reloj.maxLevel)
  // Tiempos fijos por balance: la velocidad de ataque del personaje no los cambia, solo el Reloj de arena y el `ritual` de Vorgath
  const total = base * (1 - ERASER_RELOJ_PER_LEVEL[weapon.id] * reloj) * (1 - growthAt(p.character, p.level).ritual)
  if (!Number.isFinite(weapon.firedAt)) return { left: 0, total }
  return { left: Math.max(0, weapon.firedAt + total - clock), total }
}


/** Herramienta de desarrollo: adelanta el reloj de la partida (y con él la dificultad). */
export function devAdvance(game: Game, seconds: number): void {
  if (game.over) return
  game.dev = true
  game.clock += seconds
}

/**
 * Menú de desarrollo: lo que se puede cambiar. `slot` es el casillero (0 a 7); `id` null lo vacía. El nivel del jugador
 * es de todos (la experiencia es compartida) y el minuto, de la partida.
 */
export type DevAction =
  | { k: 'weapon'; slot: number; id: WeaponId | null; level: number }
  | { k: 'passive'; slot: number; id: PassiveId | null; level: number }
  | { k: 'level'; level: number }
  | { k: 'clock'; seconds: number }
  /** No recibir daño */
  | { k: 'god'; on: boolean }
  /** Llega un jefe con su cerco */
  | { k: 'boss'; kind: BossKind }
  | { k: 'merchant' }
  /** Mata a todos los enemigos */
  | { k: 'killAll' }
  | { k: 'coins'; amount: number }
  /** El arma del casillero pasa a ser su evolución, sin pedir nada */
  | { k: 'evolve'; slot: number }
  /** Cambia todas las armas y pasivas por estas */
  | { k: 'build'; weapons: { id: string; level: number }[]; passives: { id: string; level: number }[] }

/** Aplica un cambio del menú de desarrollo al jugador `p`: la partida queda de prueba (no cuenta para nada). */
export function devApply(game: Game, p: Player, action: DevAction): void {
  if (game.over || !action || typeof action !== 'object') return
  const clampLevel = (level: number, max: number) => Math.max(1, Math.min(max, Math.floor(Number(level) || 1)))
  if (action.k === 'weapon' || action.k === 'passive') {
    const slot = Math.floor(Number(action.slot))
    if (!(slot >= 0 && slot < (action.k === 'weapon' ? MAX_WEAPONS : MAX_PASSIVES))) return
    if (action.k === 'weapon') {
      const list = p.weapons
      if (action.id === null) {
        if (slot < list.length) list.splice(slot, 1)
      } else {
        if (!(action.id in WEAPONS)) return
        const level = clampLevel(action.level, WEAPONS[action.id].maxLevel)
        const other = list.findIndex((w, i) => w.id === action.id && i !== slot)
        if (other >= 0) return
        if (slot < list.length && list[slot].id === action.id) list[slot].level = level
        else if (slot < list.length) list[slot] = { ...createWeapon(action.id), level }
        else list.push({ ...createWeapon(action.id), level })
      }
    } else {
      const list = p.passives
      if (action.id === null) {
        if (slot < list.length) list.splice(slot, 1)
      } else {
        if (!(action.id in PASSIVES)) return
        const level = clampLevel(action.level, PASSIVES[action.id].maxLevel)
        const other = list.findIndex((x, i) => x.id === action.id && i !== slot)
        if (other >= 0) return
        if (slot < list.length) list[slot] = { id: action.id, level }
        else list.push({ id: action.id, level })
      }
      p.health = Math.min(p.health, maxHealth(p))
    }
  } else if (action.k === 'level') {
    const level = clampLevel(action.level, 999)
    for (const q of game.players) {
      q.level = level
      q.xp = 0
      q.pendingLevels = 0
      q.choices = null
      q.health = Math.min(q.health, maxHealth(q))
    }
  } else if (action.k === 'clock') {
    const seconds = Math.max(0, Math.min(180 * 60, Math.floor(Number(action.seconds) || 0)))
    game.clock = seconds
    game.nextWave = (Math.floor(seconds / WAVE_INTERVAL) + 1) * WAVE_INTERVAL
    game.nextBoss = (Math.floor(seconds / BOSS.every) + 1) * BOSS.every
    game.nextElite = Math.max(ELITE.start, seconds + 5)
    // Lo que estaba en curso se midió con el reloj anterior: se descarta y las armas quedan listas
    game.dying = []
    game.shots = []
    game.roots = []
    game.wails = []
    for (const e of game.enemies) e.aimAt = e.nextShot = e.castAt = e.callAt = undefined
    for (const q of game.players) {
      for (const w of q.weapons) Object.assign(w, { cooldown: 0, firedAt: -Infinity, swings: [], queue: [], sigil: null, erased: true, orbit: null })
      q.strikes = []
      q.torches = []
      q.fires = []
      q.trail = []
      q.flashes = []
      q.hurtAt = -Infinity
      q.shieldUntil = 0
      q.slowUntil = 0
      q.finds = []
    }
  } else if (action.k === 'god') {
    p.god = !!action.on
  } else if (action.k === 'boss') {
    if (p.down || !(action.kind in bossTimesOf)) return
    spawnBoss(game, [p], action.kind)
  } else if (action.k === 'merchant') {
    callMerchant(game, p)
  } else if (action.k === 'killAll') {
    for (const e of game.enemies) if (e.kind !== 'cerco') e.hp = 0
    reap(game, p)
  } else if (action.k === 'coins') {
    p.coins += Math.max(0, Math.min(100_000, Math.floor(Number(action.amount) || 0)))
  } else if (action.k === 'evolve') {
    const from = p.weapons[Math.floor(Number(action.slot))]
    const evolution = from && evolutionOf(from.id)
    if (!from || !evolution) return
    p.weapons[p.weapons.indexOf(from)] = createWeapon(evolution)
    p.weapons = p.weapons.filter((w) => !EVOLUTIONS[evolution]!.from.includes(w.id))
    p.flashes.push({ weapon: evolution, at: game.clock })
  } else if (action.k === 'build') {
    if (!Array.isArray(action.weapons) || !Array.isArray(action.passives)) return
    const once = <T extends { id: string }>(list: T[]) => list.filter((x, i) => x && list.findIndex((y) => y?.id === x.id) === i)
    p.weapons = once(action.weapons).filter((w) => w.id in WEAPONS).slice(0, MAX_WEAPONS).map((w) => ({ ...createWeapon(w.id as WeaponId), level: clampLevel(w.level, WEAPONS[w.id as WeaponId].maxLevel) }))
    p.passives = once(action.passives).filter((x) => x.id in PASSIVES).slice(0, MAX_PASSIVES).map((x) => ({ id: x.id as PassiveId, level: clampLevel(x.level, PASSIVES[x.id as PassiveId].maxLevel) }))
    p.health = Math.min(p.health, maxHealth(p))
  } else return
  game.dev = true
}

/** ¿Alguien está eligiendo mejora o comprándole a la Criatura? Mientras tanto la partida queda quieta para todos. */
export const choosing = (game: Game): boolean => !!shopperOf(game) || game.players.some((p) => p.choices)

/** El jugador en pie más cercano al punto, o null si están todos caídos. */
function nearestAlive(game: Game, x: number, y: number): { player: Player; distance: number } | null {
  let best: Player | null = null
  let bestDistance = Infinity
  for (const p of game.players) {
    if (p.down) continue
    const d = hypot(p.x - x, p.y - y)
    if (d < bestDistance) {
      bestDistance = d
      best = p
    }
  }
  return best ? { player: best, distance: bestDistance } : null
}

/** Velocidad de movimiento de un jugador (personaje y pasivas), en veces la base */
const speedOf = (p: Player): number => {
  const bonus = bonusOf(p)
  return statsOf(p.character).speed * bonus.speed * (1 + growthAt(p.character, p.level).speed) + bonus.walk / PLAYER_SPEED
}

/** En red, el invitado se mueve a sí mismo con esto (las mismas reglas que el anfitrión). */
export function walk(game: Game, p: Player, dt: number): void {
  movePlayer(game, p, speedOf(p), dt, true)
}

/** Segundos de borrachera que le quedan (0 si está sobrio) */
export function drunkLeft(p: Player, clock: number): number {
  const since = beerSince(p, clock)
  return since >= BEER.drink ? Math.max(0, BEER.drink + BEER.time - since) : 0
}
/** Segundos que pasaron de la hora de la próxima cerveza (negativo si todavía falta) */
const beerLate = (p: Player, clock: number): number => clock - Math.max(0, p.beerAt) - beerPeriod(p.character, p.level)
/**
 * Segundos desde que empezó la última cerveza (-1 si no toma o está caído). Si ya le toca otra la da por empezada: así un
 * invitado se queda quieto a tiempo, sin esperar el aviso del anfitrión.
 */
function beerSince(p: Player, clock: number): number {
  if (!statsOf(p.character).beer || p.down || clock < p.beerAt) return -1
  const late = beerLate(p, clock)
  return late >= 0 ? late : clock - p.beerAt
}
/** Anota la cerveza que empieza en este paso */
function pourBeer(p: Player, clock: number): void {
  if (!statsOf(p.character).beer) return
  if (clock < p.beerAt) p.beerAt = NO_BEER
  const late = beerLate(p, clock)
  if (late >= 0) p.beerAt = clock - Math.min(late, 0.1)
}
/** Segundos que lleva tomando la cerveza, o -1 si no está tomando: mientras tanto no camina ni recibe daño */
export function drinkingFor(p: Player, clock: number): number {
  const since = beerSince(p, clock)
  return since >= 0 && since < BEER.drink ? since : -1
}
/** ¿Hay algo que lo protege de todo daño? (recién resucitado, tomando cerveza o invencible de prueba) */
const untouchable = (p: Player, clock: number): boolean => !!p.god || clock < p.shieldUntil || drinkingFor(p, clock) >= 0

/** Mueve a un jugador según su teclado o, si no toca teclas, hacia el último clic. */
function movePlayer(game: Game, p: Player, speed: number, dt: number, local = false): void {
  // Un invitado se mueve en su navegador: acá solo se lo mantiene dentro del mapa
  if (p.remote && !local) {
    clampPlayer(game, p)
    updateCamera(game, p)
    return
  }
  if (p.slowUntil > game.clock) speed *= WAIL.slow
  let { dx, dy } = p.input
  if (!dx && !dy && p.target) {
    dx = p.target.x - p.x
    dy = p.target.y - p.y
    if (hypot(dx, dy) < 8) {
      p.target = null
      dx = 0
      dy = 0
    }
  }
  p.moving = !p.down && (dx !== 0 || dy !== 0) && drinkingFor(p, game.clock) < 0
  // Borracho: va para el lado contrario, haciendo eses y a los tirones (cada vez menos, según el nivel)
  if (p.moving && drunkLeft(p, game.clock) > 0) {
    const sway = 1 - growthAt(p.character, p.level).steady
    const angle = Math.atan2(-dy, -dx) + sway * (0.85 * Math.sin(game.clock * 2.9) + 0.45 * Math.sin(game.clock * 6.7 + 1))
    dx = Math.cos(angle)
    dy = Math.sin(angle)
    speed *= 1 + 0.3 * sway * Math.sin(game.clock * 4.3)
  }
  if (p.moving) {
    const length = hypot(dx, dy)
    p.x += (dx / length) * PLAYER_SPEED * speed * dt
    p.y += (dy / length) * PLAYER_SPEED * speed * dt
    if (Math.abs(dx) > 0.1) p.facing = dx > 0 ? 1 : -1
    p.dirX = dx / length
    p.dirY = dy / length
    // El cerco del jefe hace de pared
    for (const e of game.enemies) {
      if (e.kind !== 'cerco') continue
      const wx = p.x - e.x
      const wy = p.y - e.y
      const d = hypot(wx, wy)
      if (d >= ENEMY_CONTACT || d < 0.01) continue
      p.x = e.x + (wx / d) * ENEMY_CONTACT
      p.y = e.y + (wy / d) * ENEMY_CONTACT
    }
    // Yendo hacia un clic, rodea el obstáculo; con el teclado, resbala por el borde
    if (!p.input.dx && !p.input.dy && p.target) {
      ashore(game, p.target, FEET, SHORE + 4)
      ashore(game, p, FEET, SHORE, p.target, PLAYER_SPEED * speed * dt)
    }
  }
  clampPlayer(game, p)
  updateCamera(game, p)
}

/**
 * Avanza la partida `dt` segundos. Cada jugador se mueve según su `input` (o su `target`). Con varios jugadores aparecen
 * más enemigos (uno por cada jugador en pie) y cada gema da menos (se reparte entre todos), así que se sube de nivel al
 * mismo ritmo que solo.
 */
/** Pone una marca en el mapa (la más vieja del jugador se va si ya tenía MARKS_PER_PLAYER) */
export function addMark(game: Game, by: string, x: number, y: number): void {
  const mine = game.marks.filter((m) => m.by === by)
  if (mine.length >= MARKS_PER_PLAYER) game.marks.splice(game.marks.indexOf(mine[0]), 1)
  game.marks.push({ x: Math.max(0, Math.min(game.worldWidth, x)), y: Math.max(0, Math.min(game.worldHeight, y)), by, at: game.clock })
}

/** Dice un mensaje rápido: uno por jugador a la vez, y no más de uno por segundo */
export function addSay(game: Game, by: string, kind: SayKind): void {
  if (!(kind in SAYINGS) || game.says.some((s) => s.by === by && game.clock - s.at < 1)) return
  game.says = [...game.says.filter((s) => s.by !== by), { kind, by, at: game.clock }]
}

/** Descarta los golpes que ya no se ven (están ordenados) */
export function pruneHits(game: Game): void {
  let gone = 0
  while (gone < game.hits.length && game.clock - game.hits[gone].at >= HIT_TIME) gone++
  if (gone) game.hits.splice(0, gone)
}

export function step(game: Game, dt: number): void {
  if (game.over || choosing(game)) return
  game.clock += dt
  // Los muertos ya apagados se descartan (están ordenados)
  let gone = 0
  while (gone < game.dying.length && game.clock - game.dying[gone].at >= Math.max(DEATH_TIME, BURST_TIME)) gone++
  if (gone) game.dying.splice(0, gone)
  pruneHits(game)
  if (game.marks.length) game.marks = game.marks.filter((m) => game.clock - m.at < MARK_TIME)
  if (game.says.length) game.says = game.says.filter((s) => game.clock - s.at < SAY_TIME)

  // Pasivas y estadísticas de cada personaje: la velocidad de ataque acorta la espera entre ataques
  const bonuses = new Map<Player, Bonus & ReturnType<typeof passiveBonus>>()
  for (const p of game.players) {
    const character = statsOf(p.character)
    const passives = bonusOf(p)
    const bonus = { ...passives, cooldown: 1 / attackSpeedAt(p.character, p.level, passives.haste) }
    bonus.speed = bonus.speed * character.speed * (1 + growthAt(p.character, p.level).speed) + bonus.walk / PLAYER_SPEED
    // Lo que el personaje ganó por nivel
    const growth = growthAt(p.character, p.level)
    bonus.shot *= 1 + growth.shot
    bonus.size *= 1 + growth.area
    bonus.knock *= 1 + growth.knock
    bonus.damage += growth.damage
    bonus.critDamage += growth.critDamage
    // La cerveza de Manatitood: mientras dura, pega mucho más
    const drunk = drunkLeft(p, game.clock)
    if (drunk > 0) {
      bonus.damage *= BEER.damage
      if (drinkingFor(p, game.clock - dt) >= 0) sound(p, 'eructo')
    } else if (drinkingFor(p, game.clock) >= 0 && drinkingFor(p, game.clock - dt) < 0) sound(p, 'cerveza')
    pourBeer(p, game.clock)
    p.crit = growth.crit + bonus.crit
    p.mods = bonus
    if (bonus.steal > 0) {
      const cap = stealCap(p)
      stealLeft.set(p, Math.min(cap, (stealLeft.get(p) ?? cap) + cap * dt))
    }
    bonuses.set(p, bonus)
    // Los destellos ya terminados se descartan (están ordenados, así que alcanza con mirar el primero)
    while (p.flashes.length && game.clock - p.flashes[0].at >= LEVEL_FLASH_TIME) p.flashes.shift()
    if (p.finds.length) p.finds = p.finds.filter((f) => game.clock - f.at < (f.mastery ? masteryFind(f) : FIND_TIME))
    movePlayer(game, p, bonus.speed, dt)
  }
  const alive = game.players.filter((p) => !p.down)

  // Aparición de enemigos: uno por cada jugador en pie, en el borde de su pantalla
  game.spawnTimer -= dt
  for (let n = 0; game.spawnTimer <= 0; n++) {
    game.spawnTimer += spawnInterval(game.clock) / factorOf(game)
    if (n >= MAX_SPAWNS_PER_STEP) {
      game.spawnTimer = Math.max(game.spawnTimer, 0.001)
      break
    }
    for (const p of alive) if (game.enemies.length < maxEnemies(game.clock)) spawnEnemy(game, p)
  }

  // Élites, uno por jugador en pie
  if (game.clock >= game.nextElite) {
    game.nextElite = game.clock + Math.max(ELITE.least, ELITE.every - (ELITE.faster * (game.clock - ELITE.start)) / 60)
    for (const p of alive) {
      if (game.enemies.length >= maxEnemies(game.clock) || game.enemies.reduce((n, e) => n + (e.elite ? 1 : 0), 0) >= ELITE.max) break
      const id = game.nextEnemyId
      spawnEnemy(game, p)
      if (game.nextEnemyId > id) crown(game)
    }
  }

  // Oleadas, una por jugador en pie (si se salta tiempo con la tecla de desarrollo, cae una sola y la próxima sigue el calendario)
  if (game.clock >= game.nextWave) {
    const number = Math.floor(game.clock / WAVE_INTERVAL)
    sound(game, 'oleada')
    for (const p of alive) spawnWave(game, number, p)
    game.nextWave = (number + 1) * WAVE_INTERVAL
    game.waveEdge = Math.floor(game.rng() * 4)
  }

  // Jefe cada 10 minutos (cuál, según el mapa). Un cerco sin nadie en pie adentro se deshace (si no, taparía el paso para revivir)
  if (game.clock >= game.nextBoss) {
    const turn = Math.floor(game.clock / BOSS.every) * BOSS.every
    game.nextBoss = turn + BOSS.every
    const { bosses } = MAP_RULES[game.map]
    if (!game.enemies.some((e) => isBoss(e.kind))) spawnBoss(game, alive, bosses[(turn / BOSS.every - 1) % bosses.length])
  }
  if (game.clock >= game.nextRing) closeRings(game, alive)
  if (game.arenas.length) game.arenas = game.arenas.filter((a) => alive.some((p) => insideArena(a, p)))

  // Enemigos: persiguen al jugador en pie más cercano y, al tocarlo, golpean con su propio cooldown
  const enemies = game.enemies
  const speeds = Object.fromEntries((['cuervo', 'zombie', 'ghost', 'esqueleto', 'sepulturero', 'cerco', 'rey', 'cazador', 'arbol', 'ahogado', 'llorona'] as const).map((kind) => [kind, walkSpeedOf(kind, game.clock)])) as Record<EnemyKind, number>
  const damage = enemyDamage(game.clock) * factorOf(game)
  const knockFade = Math.exp(-KNOCK_DECAY * dt)
  let kept = 0
  const thornKills = new Set<Player>()
  crowd.clear()
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (e.hitCooldown > 0) e.hitCooldown -= dt
    if (e.kind === 'cerco' && !game.arenas.some((a) => a.id === e.arena)) {
      game.dying.push({ kind: e.kind, x: e.x, y: e.y, phase: e.phase, at: game.clock })
      continue
    }
    const near = nearestAlive(game, e.x, e.y)
    if (!near) {
      enemies[kept++] = e
      continue
    }
    const p = near.player
    const distance = near.distance || 1
    if (distance > hypot(p.view.width, p.view.height) + DESPAWN_EXTRA) {
      // El jefe no se pierde: vuelve a aparecer al borde de la pantalla
      if (!isBoss(e.kind)) continue
      const reach = (hypot(p.view.width, p.view.height) / 2 + SPAWN_MARGIN) / distance
      e.x = p.x + (e.x - p.x) * reach
      e.y = p.y + (e.y - p.y) * reach
    }
    enemies[kept++] = e
    // Resistencia: sube mientras lo empujan o lo frenan y baja cuando lo dejan en paz
    const slowed = e.slowUntil !== undefined && e.slowUntil > game.clock
    if (slowed || e.kx || e.ky) e.resist = Math.min(RESIST.max, (e.resist ?? 0) + RESIST.gain * dt)
    else if (e.resist) e.resist = Math.max(0, e.resist - RESIST.fade * dt)
    // Empujón: se suma al avance y se va apagando
    if (e.kx || e.ky) {
      e.x += e.kx * dt
      e.y += e.ky * dt
      e.kx *= knockFade
      e.ky *= knockFade
      if (Math.abs(e.kx) + Math.abs(e.ky) < 2) e.kx = e.ky = 0
    }
    const ex = p.x - e.x
    const ey = p.y - e.y
    let still = e.kind === 'cazador' && hunt(game, e, p, distance)
    let own = 1
    if (e.kind === 'ahogado') {
      if (e.aimAt !== undefined) {
        // Todavía está saliendo: ni camina ni pega
        if (game.clock < e.aimAt + DROWNED.emerge) continue
        e.aimAt = undefined
      }
      if (inWater(game, e.x, e.y + FEET) && !onDock(game, e.x, e.y + FEET)) own = DROWNED.wade
    }
    if (e.kind === 'llorona') {
      still = weep(game, e, alive, distance)
      if (faded(e)) own = LLORONA.rush
    }
    if (e.kind === 'arbol') callRoots(game, e, alive)
    // El cerco empuja al jugador justo hasta el borde: se le da un margen para que tocarlo duela
    if (still && distance > contactOf(e.kind)) {
      if (!overWater(e.kind)) ashore(game, e, FEET, SHORE)
      continue
    }
    if (distance > contactOf(e.kind) + (e.kind === 'cerco' ? 2 : 0)) {
      const speed = own * speeds[e.kind] * (slowed ? 1 - (1 - e.slow!) * (1 - (e.resist ?? 0)) : 1)
      const to = heading(e, ex, ey, distance, game.clock)
      e.x += to.x * speed * dt
      e.y += to.y * speed * dt
      if (!heavy(e.kind)) makeRoom(e, dt)
      if (!overWater(e.kind)) ashore(game, e, FEET, SHORE, p, speed * dt, e.id % 2 ? 1 : -1)
    } else if (e.hitCooldown <= 0 && !untouchable(p, game.clock)) {
      wound(game, p, e.kind, damage * (isBoss(e.kind) ? BOSS.damage : e.kind === 'cerco' ? BOSS.wallDamage : e.elite ? ELITE.damage : 1))
      e.hitCooldown = ENEMY_HIT_INTERVAL
      // Espinas: el que golpea recibe daño y sale despedido (lo afectan daño, críticos, Rabia, Ejecutor, robo de vida y empuje)
      const thorns = p.weapons.find((w) => w.id === 'espinas')
      if (thorns) {
        thorns.firedAt = game.clock
        sound(p, 'espinas')
        hurt(game, p, e, espinasStats(thorns.level).damage * bonuses.get(p)!.damage, -ex, -ey, KNOCKBACK.espinas, 'espinas')
        if (e.hp <= 0) thornKills.add(p)
      }
    }
  }
  enemies.length = kept
  updateShots(game, alive, damage)
  updateRoots(game, alive, damage)
  updateWails(game, alive, damage)
  // Los que mataron las espinas (no se sacan en medio del recorrido de arriba)
  for (const p of thornKills) reap(game, p)
  let grid = enemyGrids.get(game)
  if (!grid) enemyGrids.set(game, (grid = new Grid<Enemy>()))
  grid.build(game.enemies, game.clock)

  // Armas: atacan solas, haya o no enemigos a tiro (las de un caído se quedan quietas; lo que ya lanzó termina)
  for (const p of game.players) {
    const bonus = bonuses.get(p)!
    if (!p.down) {
      for (const weapon of p.weapons) {
        weapon.cooldown -= dt
        if (weapon.id === 'camino' || weapon.id === 'averno') continue // no se dispara: sale al caminar (ver `updateTrail`)
        if (weapon.id === 'espinas') continue // no se dispara: responde a los golpes (ver el contacto con enemigos)
        if (weapon.id === 'pentagrama' || weapon.id === 'luna') {
          if (eraserWait(p, weapon, game.clock)!.left <= 0) fire(game, p, weapon, bonus)
          continue
        }
        if (weapon.cooldown <= 0 && !fire(game, p, weapon, bonus)) weapon.cooldown = 0
      }
    }
    updateSwings(game, p)
    updateSigils(game, p)
    launchKunais(game, p)
    updateKunais(game, p, dt)
    updateEchoes(game, p, dt)
    updateAxes(game, p, dt)
    updateSkulls(game, p, dt)
    updateBalls(game, p, dt)
    updateBananas(game, p, dt)
    updateErasers(game, p)
    moveProjectiles(game, p, dt)
    updateStrikes(game, p, dt)
    updateTorches(game, p)
    updateTrail(game, p, bonus)
    updateOrbits(game, p)
    if (!p.down && bonus.regen > 0) heal(p, bonus.regen * dt)
  }

  updateDots(game)
  updateMerchant(game, dt)

  // Manzanas: curan al primero que las toca. Imanes: toda la experiencia del mapa va hacia los jugadores.
  // No los atrae el Imán; sí el Eclipse
  pickUp(
    game,
    game.apples,
    dt,
    (p) => {
      heal(p, APPLE_HEAL * maxHealth(p))
      p.apples++
      sound(p, 'manzana')
    },
    undefined,
    true,
  )
  pickUp(game, game.magnets, dt, (p) => {
    sound(p, 'iman')
    for (const gem of game.gems) gem.pull = true
    for (const coin of game.coins) coin.pull = true
  })
  // Monedas: como las gemas, las acerca el Imán
  pickUp(
    game,
    game.coins,
    dt,
    (p) => {
      p.coins += bonuses.get(p)!.gold
      sound(p, 'moneda')
    },
    (p) => GEM_MAGNET * bonuses.get(p)!.magnet,
  )

  // Gemas: se acercan al jugador en pie más cercano si está a tiro de su imán y dan experiencia (a todos) al tocarlo
  const gems = game.gems
  let keptGems = 0
  for (let i = 0; i < gems.length; i++) {
    const gem = gems[i]
    const near = nearestAlive(game, gem.x, gem.y)
    if (near && near.distance <= GEM_PICKUP) {
      gainXp(game, gem.value)
      sound(near.player, 'gema')
      continue
    }
    if (near && (gem.pull || near.distance <= GEM_MAGNET * bonuses.get(near.player)!.magnet)) {
      const p = near.player
      const move = Math.min(near.distance, (gem.pull ? GEM_PULL_SPEED : GEM_SPEED) * dt)
      gem.x += ((p.x - gem.x) / near.distance) * move
      gem.y += ((p.y - gem.y) / near.distance) * move
    }
    gems[keptGems++] = gem
  }
  gems.length = keptGems

  // Signos de pregunta: para el primero que los toca
  const chests = game.chests
  for (let i = chests.length - 1; i >= 0; i--) {
    const near = nearestAlive(game, chests[i].x, chests[i].y)
    if (!near || near.distance > CHEST_PICKUP) continue
    chests.splice(i, 1)
    openChest(game, near.player)
  }
  pickRelics(game, alive)

  // Caídos y revividos: un compañero en pie, quieto y cerca, lo va levantando; si se aleja, se pierde de a poco
  for (const p of game.players) {
    // Tumba bendita: se levanta en el lugar, con la mitad de la vida y un momento sin recibir daño
    if (!p.down && p.health <= 0 && p.gravesUsed < p.mods.graves) {
      p.gravesUsed++
      p.health = maxHealth(p) * GRAVE_HEALTH
      p.shieldUntil = game.clock + GRAVE_SHIELD
      sound(p, 'tumba')
    }
    if (!p.down && p.health <= 0) {
      p.down = true
      p.revive = 0
      p.downAt = game.clock
      p.target = null
      // Si quedan compañeros en pie, el que cae escucha la derrota; si no, suena una sola vez al final
      const standing = game.players.filter((q) => !q.down && q.health > 0)
      if (standing.length) sound(p, 'derrota')
      for (const q of standing) sound(q, 'companero-caido')
    }
    if (!p.down) continue
    const helpers = game.players.filter((q) => q !== p && !q.down && !q.moving && hypot(q.x - p.x, q.y - p.y) <= REVIVE_RADIUS)
    // Lo avanzado no se pierde si el compañero se va; y a los AUTO_REVIVE segundos se levanta solo
    if (helpers.length) p.revive = Math.min(1, p.revive + dt / REVIVE_TIME)
    if (p.revive >= 1 || game.clock - p.downAt >= AUTO_REVIVE) {
      for (const q of helpers) q.revives++
      p.down = false
      p.revive = 0
      p.health = maxHealth(p) * REVIVE_HEALTH
      for (const q of new Set([p, ...helpers])) sound(q, 'revivir')
    }
  }

  for (const p of game.players) offerChoices(game, p)

  if (game.players.every((p) => p.down)) {
    game.over = true
    sound(game, 'derrota')
  }
}
