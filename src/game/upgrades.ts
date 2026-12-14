// Mejoras que se eligen al subir de nivel: armas (nuevas o subir una que ya se tiene) y pasivas.
// Para agregar otra arma o pasiva: su entrada en WEAPONS / PASSIVES y el efecto donde se usa.
import type { Game, Player } from './engine'
import { sound } from './sound'
import { createWeapon, alabardaStats, antorchaStats, pentagramaStats, arcoStats, kunaiStats, rayoStats, sigiloStats, slashStats, type WeaponId } from './weapons'

export type PassiveId = 'reloj' | 'guantelete' | 'botas' | 'iman' | 'corazon' | 'lente' | 'pluma' | 'biblia' | 'sabiduria'

export interface Passive {
  id: PassiveId
  level: number
}

/** Cada jugador puede tener hasta esto */
export const MAX_WEAPONS = 8
export const MAX_PASSIVES = 8
/** Cuántas opciones se ofrecen al subir de nivel (salen menos si no alcanzan) */
export const CHOICES_PER_LEVEL = 3

// `icon` es el dibujo del casillero en el HUD (cuadrado, en public/game/icons/): para cambiarlo basta con reemplazar el archivo.
export const WEAPONS: Record<WeaponId, { name: string; maxLevel: number; icon: string }> = {
  tajo: { name: 'Espada de combate', maxLevel: 8, icon: '/game/icons/tajo.png' },
  arco: { name: 'Arco de novato', maxLevel: 8, icon: '/game/icons/arco.png' },
  rayo: { name: 'Rayo', maxLevel: 8, icon: '/game/icons/rayo.png' },
  kunai: { name: 'Kunai', maxLevel: 8, icon: '/game/icons/kunai.png' },
  sigilo: { name: 'Sigilo sagrado', maxLevel: 8, icon: '/game/icons/sigilo.png' },
  antorcha: { name: 'Antorcha', maxLevel: 8, icon: '/game/icons/antorcha.png' },
  alabarda: { name: 'Alabarda', maxLevel: 8, icon: '/game/icons/alabarda.png' },
  pentagrama: { name: 'Pentagrama', maxLevel: 8, icon: '/game/icons/pentagrama.png' },
  luna: { name: 'Luna carmesí', maxLevel: 1, icon: '/game/icons/luna.png' },
}

/**
 * Evoluciones: con el arma `from` al máximo y la pasiva `passive` (al menos nivel 1), en cada subida de nivel aparece la
 * evolución entre las opciones; al elegirla reemplaza al arma en su casillero. No se ofrecen de otro modo.
 */
export const EVOLUTIONS: Partial<Record<WeaponId, { from: WeaponId; passive: PassiveId }>> = {
  luna: { from: 'pentagrama', passive: 'sabiduria' },
}

/** Armas que se consiguen sin evolucionar */
export const BASE_WEAPONS = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => !EVOLUTIONS[id])

export const PASSIVES: Record<PassiveId, { name: string; maxLevel: number; icon: string }> = {
  reloj: { name: 'Reloj de arena', maxLevel: 5, icon: '/game/icons/reloj.png' },
  guantelete: { name: 'Guantelete de hierro', maxLevel: 5, icon: '/game/icons/guantelete.png' },
  botas: { name: 'Botas', maxLevel: 5, icon: '/game/icons/botas.png' },
  iman: { name: 'Imán', maxLevel: 5, icon: '/game/icons/iman.png' },
  corazon: { name: 'Amuleto del enamorado', maxLevel: 5, icon: '/game/icons/corazon.png' },
  lente: { name: 'Lente partido', maxLevel: 4, icon: '/game/icons/lente.png' },
  pluma: { name: 'Pluma mágica', maxLevel: 5, icon: '/game/icons/pluma.png' },
  biblia: { name: 'Biblia', maxLevel: 5, icon: '/game/icons/biblia.png' },
  sabiduria: { name: 'Sabiduría', maxLevel: 5, icon: '/game/icons/sabiduria.png' },
}

/** Qué da cada nivel de pasiva */
const COOLDOWN_PER_LEVEL = 0.1 // Reloj de arena: cada nivel acorta la espera entre ataques un 10 %
const DAMAGE_PER_LEVEL = 0.2 // Guantelete de hierro: cada nivel suma un 20 % de daño
const SPEED_PER_LEVEL = 0.08 // Botas: cada nivel suma un 8 % de velocidad de movimiento
const MAGNET_PER_LEVEL = 0.3 // Imán: cada nivel suma un 30 % de radio para atraer gemas
const SHOT_PER_LEVEL = 0.1 // Pluma mágica: cada nivel suma un 10 % de velocidad a flechas y kunais
const SIZE_PER_LEVEL = 0.1 // Biblia: cada nivel agranda los hechizos un 10 %
const XP_PER_LEVEL = 0.08 // Sabiduría: cada nivel suma un 8 % de experiencia
const HEALTH_PER_LEVEL = 20 // Amuleto del enamorado (`corazon`): cada nivel suma 20 puntos de vida máxima (y te cura esa cantidad al elegirlo)
const REGEN_PER_STEP = 2 // Amuleto del enamorado: cada 2 niveles suma 2 puntos de vida regenerados por segundo

export interface Choice {
  kind: 'weapon' | 'passive'
  id: WeaponId | PassiveId
  name: string
  /** Dibujo de la opción (el mismo del casillero) */
  icon: string
  /** Nivel que tendrá al elegirla (1 si es nueva) */
  level: number
  /** Qué hace: si es nueva, lo que hace en general; si ya se tiene, lo que suma este nivel */
  description: string
}

const COOLDOWN_PERCENT = Math.round(COOLDOWN_PER_LEVEL * 100)
const SPEED_PERCENT = Math.round(SPEED_PER_LEVEL * 100)
const MAGNET_PERCENT = Math.round(MAGNET_PER_LEVEL * 100)
const XP_PERCENT = Math.round(XP_PER_LEVEL * 100)

/** Texto de cada mejora al elegirla por primera vez */
const INTRO: Record<WeaponId | PassiveId, string> = {
  tajo: 'Un tajo de espada barre el frente y golpea a todo lo que alcanza.',
  arco: 'Dispara una flecha que apunta sola al enemigo más cercano y atraviesa enemigos hasta gastar todo su daño.',
  rayo: 'Un rayo cae del cielo sobre enemigos al azar de la pantalla y daña a todo lo que hay alrededor.',
  kunai: 'Lanza un kunai al enemigo más cercano que se ve: lo atraviesa, da la vuelta y pega otra vez al volver.',
  sigilo: 'Santifica el suelo debajo tuyo.',
  antorcha: 'Arroja una antorcha al enemigo más cercano que, al caer, estalla y prende fuego el suelo.',
  alabarda: 'Barre hacia donde mirás y suelta un eco que sigue de largo y golpea a todo lo que cruza.',
  pentagrama: 'Cada tanto borra a todos los enemigos de la pantalla, y quizás también las gemas y los signos de pregunta.',
  luna: 'Evolución del Pentagrama: mata a todos los enemigos de la pantalla y atrae toda la experiencia del mapa.',
  sabiduria: `Ganás un ${XP_PERCENT} % más de experiencia.`,
  biblia: 'Aumenta el tamaño de tus hechizos.',
  reloj: `Tus armas atacan un ${COOLDOWN_PERCENT} % más seguido.`,
  guantelete: 'Aumenta el daño de tus armas y hechizos.',
  botas: `Tu velocidad de movimiento sube un ${SPEED_PERCENT} %.`,
  iman: `Atrae las gemas desde un ${MAGNET_PERCENT} % más lejos.`,
  pluma: 'Más velocidad en tus proyectiles.',
  lente: 'Más proyectiles en tus armas.',
  corazon: `Suma ${HEALTH_PER_LEVEL} puntos de vida máxima y te cura esa cantidad.`,
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** Cuánto más seguido ataca (en %) cuando la espera entre ataques pasa de `before` a `after` segundos */
const fasterBy = (before: number, after: number) => Math.round((1 - after / before) * 100)

/** Lo que suma subir `id` al nivel `level` (2 o más). Los números salen de las mismas reglas que usa el juego. */
function upgradeText(id: WeaponId | PassiveId, level: number): string {
  if (id === 'tajo') {
    const before = slashStats(level - 1)
    const after = slashStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Ataca un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    return parts.join(' ')
  }
  if (id === 'arco') {
    const before = arcoStats(level - 1)
    const after = arcoStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Dispara un ${faster} % más seguido.`)
    if (after.count > before.count) parts.push(`Salen ${plural(after.count - before.count, 'flecha', 'flechas')} más, una a cada costado.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    return parts.join(' ')
  }
  if (id === 'rayo') {
    const before = rayoStats(level - 1)
    const after = rayoStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Cae un ${faster} % más seguido.`)
    if (after.count > before.count) parts.push(`Cae ${plural(after.count - before.count, 'rayo', 'rayos')} más a la vez.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.radius > before.radius) parts.push('Su golpe abarca más área.')
    return parts.join(' ')
  }
  if (id === 'kunai') {
    const before = kunaiStats(level - 1)
    const after = kunaiStats(level)
    const parts: string[] = []
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte, al ir y al volver.`)
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'kunai', 'kunais')} más.`)
    if (after.speed > before.speed) parts.push(`Vuela un ${Math.round((after.speed / before.speed - 1) * 100)} % más rápido.`)
    return parts.join(' ')
  }
  if (id === 'antorcha') {
    const before = antorchaStats(level - 1)
    const after = antorchaStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Se arroja un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`El estallido pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más.`)
    if (after.burn > before.burn) parts.push(`El fuego quema ${plural(after.burn - before.burn, 'punto', 'puntos')} más.`)
    if (after.radius > before.radius) parts.push('El fuego crece.')
    if (after.duration > before.duration) parts.push('El fuego dura más.')
    return parts.join(' ')
  }
  if (id === 'alabarda') {
    const before = alabardaStats(level - 1)
    const after = alabardaStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Ataca un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.range > before.range) parts.push('El eco llega más lejos.')
    return parts.join(' ')
  }
  if (id === 'pentagrama') {
    const before = pentagramaStats(level - 1)
    const after = pentagramaStats(level)
    const parts: string[] = []
    if (after.interval < before.interval) parts.push(`Se activa ${before.interval - after.interval} segundos antes.`)
    if (after.spare > before.spare) parts.push(`Las gemas y los signos de pregunta se salvan un ${Math.round(after.spare * 100)} % de las veces.`)
    return parts.join(' ')
  }
  if (id === 'sabiduria') return `Un ${XP_PERCENT} % más de experiencia (en total, ${XP_PERCENT * level} %).`
  if (id === 'reloj') return `Un ${COOLDOWN_PERCENT} % menos de espera entre ataques (en total, ${COOLDOWN_PERCENT * level} %).`
  if (id === 'guantelete') return 'Aumenta el daño de tus armas y hechizos.'
  if (id === 'biblia') return 'Aumenta el tamaño de tus hechizos.'
  if (id === 'sigilo') {
    const before = sigiloStats(level - 1)
    const after = sigiloStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Se lanza un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.radius > before.radius) parts.push('El sigilo crece.')
    return parts.join(' ')
  }
  if (id === 'botas') return `Un ${SPEED_PERCENT} % más de velocidad (en total, ${SPEED_PERCENT * level} %).`
  if (id === 'iman') return `Un ${MAGNET_PERCENT} % más de alcance para atraer gemas (en total, ${MAGNET_PERCENT * level} %).`
  if (id === 'pluma') return 'Más velocidad en tus proyectiles.'
  if (id === 'lente') return 'Más proyectiles en tus armas.'
  const regen = level % 2 === 0 ? ` Regenera ${REGEN_PER_STEP} puntos de vida por segundo más (en total, ${REGEN_PER_STEP * (level / 2)}).` : ''
  return `Otros ${HEALTH_PER_LEVEL} puntos de vida máxima, y te cura esa cantidad (en total, ${HEALTH_PER_LEVEL * level}).${regen}`
}

const describe = (id: WeaponId | PassiveId, level: number) => (level <= 1 ? INTRO[id] : upgradeText(id, level))

const passiveLevel = (passives: Passive[], id: PassiveId) => passives.find((p) => p.id === id)?.level ?? 0

/**
 * Lo que dan las pasivas: `damage` y `cooldown` son multiplicadores de todas las armas; `speed` y `magnet`, del movimiento
 * del jugador y del radio con que atrae gemas; `health` son puntos que se suman a la vida máxima y `regen` los que se recuperan por segundo y `extra` los proyectiles que el Lente suma a cada arma; `shot` multiplica la velocidad de flechas y kunais y `size`, el tamaño de los hechizos.
 */
export function passiveBonus(passives: Passive[]): { damage: number; cooldown: number; speed: number; magnet: number; health: number; regen: number; extra: number; shot: number; size: number; xp: number } {
  return {
    xp: 1 + XP_PER_LEVEL * passiveLevel(passives, 'sabiduria'),
    damage: 1 + DAMAGE_PER_LEVEL * passiveLevel(passives, 'guantelete'),
    cooldown: Math.max(0.2, 1 - COOLDOWN_PER_LEVEL * passiveLevel(passives, 'reloj')),
    speed: 1 + SPEED_PER_LEVEL * passiveLevel(passives, 'botas'),
    magnet: 1 + MAGNET_PER_LEVEL * passiveLevel(passives, 'iman'),
    health: HEALTH_PER_LEVEL * passiveLevel(passives, 'corazon'),
    extra: passiveLevel(passives, 'lente'),
    shot: 1 + SHOT_PER_LEVEL * passiveLevel(passives, 'pluma'),
    size: 1 + SIZE_PER_LEVEL * passiveLevel(passives, 'biblia'),
    regen: REGEN_PER_STEP * Math.floor(passiveLevel(passives, 'corazon') / 2),
  }
}

/** Arma o pasiva que se puede ofrecer ahora, mezcladas y recortadas a CHOICES_PER_LEVEL. */
export function buildChoices(game: Game, player: Player): Choice[] {
  const { weapons, passives } = player
  const pool: Choice[] = []
  // Evoluciones listas: van siempre entre las opciones
  const evolutions: Choice[] = []
  for (const [id, rule] of Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId; passive: PassiveId }][]) {
    const base = weapons.find((w) => w.id === rule.from)
    if (base && base.level >= WEAPONS[rule.from].maxLevel && passiveLevel(passives, rule.passive) >= 1 && !weapons.some((w) => w.id === id)) {
      evolutions.push({ kind: 'weapon', id, name: WEAPONS[id].name, icon: WEAPONS[id].icon, level: 1, description: describe(id, 1) })
    }
  }
  for (const id of BASE_WEAPONS) {
    const owned = weapons.find((w) => w.id === id)
    if (owned ? owned.level < WEAPONS[id].maxLevel : weapons.length < MAX_WEAPONS) {
      const level = (owned?.level ?? 0) + 1
      pool.push({ kind: 'weapon', id, name: WEAPONS[id].name, icon: WEAPONS[id].icon, level, description: describe(id, level) })
    }
  }
  for (const id of Object.keys(PASSIVES) as PassiveId[]) {
    const owned = passives.find((p) => p.id === id)
    if (owned ? owned.level < PASSIVES[id].maxLevel : passives.length < MAX_PASSIVES) {
      const level = (owned?.level ?? 0) + 1
      pool.push({ kind: 'passive', id, name: PASSIVES[id].name, icon: PASSIVES[id].icon, level, description: describe(id, level) })
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(game.rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return [...evolutions, ...pool].slice(0, Math.max(CHOICES_PER_LEVEL, evolutions.length))
}

/** Ofrece las opciones del próximo nivel pendiente; si no queda nada para ofrecer, descarta los niveles que faltan. */
export function offerChoices(game: Game, player: Player): void {
  if (player.choices || player.pendingLevels <= 0) return
  const choices = buildChoices(game, player)
  if (choices.length === 0) {
    player.pendingLevels = 0
    return
  }
  player.choices = choices
}

/** Aplica la opción elegida (`index` dentro de `player.choices`) y ofrece la siguiente si se subieron varios niveles juntos. */
export function applyChoice(game: Game, player: Player, index: number): void {
  const choice = player.choices?.[index]
  if (!choice) return
  const p = player
  if (choice.kind === 'weapon') {
    const owned = p.weapons.find((w) => w.id === choice.id)
    const evolution = EVOLUTIONS[choice.id as WeaponId]
    const base = evolution && p.weapons.findIndex((w) => w.id === evolution.from)
    if (owned) owned.level = choice.level
    // La evolución ocupa el casillero del arma que evoluciona
    else if (base !== undefined && base >= 0) p.weapons[base] = createWeapon(choice.id as WeaponId)
    else p.weapons.push(createWeapon(choice.id as WeaponId))
    // Destello: el anillo de luz y el arma que sube sobre el jugador (se dibuja en render.ts)
    p.flashes.push({ weapon: choice.id as WeaponId, at: game.clock })
    sound(p, 'mejora')
  } else {
    const owned = p.passives.find((x) => x.id === choice.id)
    if (owned) owned.level = choice.level
    else p.passives.push({ id: choice.id as PassiveId, level: 1 })
    // Amuleto del enamorado: además de subir el máximo, cura lo que sumó (si no, la barra quedaría más vacía que antes)
    if (choice.id === 'corazon') p.health += HEALTH_PER_LEVEL
  }
  sound(p, 'elegir')
  p.choices = null
  p.pendingLevels--
  offerChoices(game, p)
}
