// Mejoras que se eligen al subir de nivel: armas (nuevas o subir una que ya se tiene) y pasivas.
// Para agregar otra arma o pasiva: su entrada en WEAPONS / PASSIVES y el efecto donde se usa.
import { heal, maxHealth, type Game, type Player } from './engine'
import { sound } from './sound'
import { createWeapon, ESPINAS, espinasStats, orbitalStats, alabardaStats, hachaStats, calaveraStats, guindaStats, platanoStats, caminoStats, antorchaStats, pentagramaStats, arcoStats, kunaiStats, rayoStats, sigiloStats, slashStats, type WeaponId } from './weapons'

export type PassiveId =
  | 'reloj' | 'guantelete' | 'botas' | 'iman' | 'corazon' | 'lente' | 'pluma' | 'biblia' | 'sabiduria'
  | 'armadura' | 'colmillo' | 'ojo' | 'garra' | 'trebol' | 'rabia' | 'ejecutor' | 'mancuernas' | 'tumba' | 'obsidiana' | 'codicia'

export interface Passive {
  id: PassiveId
  level: number
}

/** Cada jugador puede tener hasta esto */
export const MAX_WEAPONS = 8

/**
 * Maestría: las pasivas que se juntan caminando por el mapa. Quedan en el personaje, partida a partida y sin tope. No ocupan casillero
 * ni cuentan para evolucionar, y lo que suman es fijo: no lo multiplica nada (ver `MASTERY_GAIN` y `bonusOf`).
 */
export const MASTERY_IDS = ['guantelete', 'botas', 'corazon', 'armadura'] as const
export type MasteryId = (typeof MASTERY_IDS)[number]
export type Mastery = Partial<Record<MasteryId, number>>
/** Lo que da cada una: puntos de daño por golpe, de velocidad y de vida, y parte del daño recibido que resta (0.0005 = 0,05 %) */
export const MASTERY_GAIN: Record<MasteryId, number> = { guantelete: 0.05, botas: 0.05, corazon: 0.1, armadura: 0.0005 }
const masteryGain = (mastery: Mastery | undefined, id: MasteryId): number => (mastery?.[id] ?? 0) * MASTERY_GAIN[id]
/** Lo más que se le puede restar al daño recibido, sumando todo (partida, Tienda y Maestría) */
export const ARMOR_CAP = 0.9
/** Lo que suma esa cantidad a la próxima partida, en corto («+0,8 de daño») */
export function masteryText(id: MasteryId, count: number): string {
  const n = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 })
  const gain = masteryGain({ [id]: count }, id)
  if (id === 'guantelete') return `+${n(gain)} de daño`
  if (id === 'botas') return `+${n(gain)} de velocidad`
  if (id === 'corazon') return `+${n(gain)} de vida`
  return `−${n(Math.min(ARMOR_CAP, gain) * 100)} % de daño recibido`
}
export const masteryTotal = (mastery: Mastery | undefined): number => MASTERY_IDS.reduce((sum, id) => sum + (mastery?.[id] ?? 0), 0)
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
  luna: { name: 'Profecía sangrienta', maxLevel: 1, icon: '/game/icons/luna.png' },
  espinas: { name: 'Espinas', maxLevel: 8, icon: '/game/icons/espinas.png' },
  sol: { name: 'Sol', maxLevel: 8, icon: '/game/icons/sol.png' },
  lunar: { name: 'Luna', maxLevel: 8, icon: '/game/icons/lunar.png' },
  eclipse: { name: 'Eclipse', maxLevel: 1, icon: '/game/icons/eclipse.png' },
  compuesto: { name: 'Arco compuesto', maxLevel: 1, icon: '/game/icons/compuesto.png' },
  gemelos: { name: 'Kunais gemelos', maxLevel: 1, icon: '/game/icons/gemelos.png' },
  vampirica: { name: 'Espada vampírica', maxLevel: 1, icon: '/game/icons/vampirica.png' },
  tormenta: { name: 'Tormenta magnética', maxLevel: 1, icon: '/game/icons/tormenta.png' },
  hacha: { name: 'Hacha', maxLevel: 8, icon: '/game/icons/hacha.png' },
  platano: { name: 'Plátano', maxLevel: 8, icon: '/game/icons/platano.png' },
  guinda: { name: 'Guinda', maxLevel: 8, icon: '/game/icons/guinda.png' },
  calavera: { name: 'Calavera', maxLevel: 8, icon: '/game/icons/calavera.png' },
  camino: { name: 'Camino infernal', maxLevel: 8, icon: '/game/icons/camino.png' },
  verdugo: { name: 'Hacha del verdugo', maxLevel: 1, icon: '/game/icons/verdugo.png' },
  rey: { name: 'Alabarda del rey', maxLevel: 1, icon: '/game/icons/rey.png' },
  coro: { name: 'Coro de calaveras', maxLevel: 1, icon: '/game/icons/coro.png' },
  juramento: { name: 'Juramento eterno', maxLevel: 1, icon: '/game/icons/juramento.png' },
  averno: { name: 'Senda del averno', maxLevel: 1, icon: '/game/icons/averno.png' },
}

/**
 * Evoluciones: con las armas `from` al máximo y la pasiva `passive` (al menos nivel 1), en cada subida de nivel aparece la
 * evolución entre las opciones; al elegirla ocupa el casillero de la primera y las demás se van. No se ofrecen de otro modo.
 */
export const EVOLUTIONS: Partial<Record<WeaponId, { from: WeaponId[]; passive: PassiveId }>> = {
  luna: { from: ['pentagrama'], passive: 'sabiduria' },
  eclipse: { from: ['sol', 'lunar'], passive: 'iman' },
  compuesto: { from: ['arco'], passive: 'obsidiana' },
  gemelos: { from: ['kunai'], passive: 'lente' },
  vampirica: { from: ['tajo'], passive: 'colmillo' },
  tormenta: { from: ['rayo'], passive: 'iman' },
  verdugo: { from: ['hacha'], passive: 'ejecutor' },
  coro: { from: ['calavera'], passive: 'pluma' },
  juramento: { from: ['sigilo'], passive: 'corazon' },
  averno: { from: ['camino'], passive: 'botas' },
  rey: { from: ['alabarda'], passive: 'biblia' },
}

/** ¿El arma ya se gastó en una evolución que el jugador tiene? (entonces no se vuelve a ofrecer) */
export const evolvedAway = (weapons: { id: WeaponId }[], id: WeaponId): boolean =>
  weapons.some((w) => EVOLUTIONS[w.id]?.from.includes(id))

/** Armas que se consiguen sin evolucionar */
/** En qué evoluciona el arma, si evoluciona */
export const evolutionOf = (id: WeaponId): WeaponId | undefined => (Object.keys(EVOLUTIONS) as WeaponId[]).find((evo) => EVOLUTIONS[evo]!.from.includes(id))
export const BASE_WEAPONS = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => !EVOLUTIONS[id])

export const PASSIVES: Record<PassiveId, { name: string; maxLevel: number; icon: string }> = {
  reloj: { name: 'Reloj de arena', maxLevel: 5, icon: '/game/icons/reloj.png' },
  guantelete: { name: 'Guantelete de hierro', maxLevel: 5, icon: '/game/icons/guantelete.png' },
  botas: { name: 'Botas', maxLevel: 5, icon: '/game/icons/botas.png' },
  iman: { name: 'Imán', maxLevel: 5, icon: '/game/icons/iman.png' },
  corazon: { name: 'Amuleto del enamorado', maxLevel: 5, icon: '/game/icons/corazon.png' },
  lente: { name: 'Lente partido', maxLevel: 3, icon: '/game/icons/lente.png' },
  pluma: { name: 'Pluma mágica', maxLevel: 5, icon: '/game/icons/pluma.png' },
  biblia: { name: 'Biblia', maxLevel: 5, icon: '/game/icons/biblia.png' },
  sabiduria: { name: 'Sabiduría', maxLevel: 5, icon: '/game/icons/sabiduria.png' },
  armadura: { name: 'Armadura', maxLevel: 5, icon: '/game/icons/armadura.png' },
  colmillo: { name: 'Colmillo de vampiro', maxLevel: 5, icon: '/game/icons/colmillo.png' },
  ojo: { name: 'Ojo de águila', maxLevel: 5, icon: '/game/icons/ojo.png' },
  garra: { name: 'Garra de cuervo', maxLevel: 5, icon: '/game/icons/garra.png' },
  trebol: { name: 'Trébol', maxLevel: 5, icon: '/game/icons/trebol.png' },
  rabia: { name: 'Rabia', maxLevel: 5, icon: '/game/icons/rabia.png' },
  ejecutor: { name: 'Ejecutor', maxLevel: 5, icon: '/game/icons/ejecutor.png' },
  mancuernas: { name: 'Mancuernas', maxLevel: 5, icon: '/game/icons/mancuernas.png' },
  tumba: { name: 'Tumba bendita', maxLevel: 3, icon: '/game/icons/tumba.png' },
  obsidiana: { name: 'Punta de obsidiana', maxLevel: 5, icon: '/game/icons/obsidiana.png' },
  codicia: { name: 'Codicia', maxLevel: 5, icon: '/game/icons/codicia.png' },
}

/** Armas a las que les cambia algo cada pasiva (las que no figuran, como la Armadura, son del personaje). Ver `bonus` en engine.ts. */
const ORBITING: WeaponId[] = ['sol', 'lunar', 'eclipse']
/** Evoluciones que golpean (las afectan las mismas pasivas que a su arma) */
const EVOLVED: WeaponId[] = ['compuesto', 'gemelos', 'vampirica', 'tormenta', 'verdugo', 'rey']
const HITTING: WeaponId[] = ['platano', 'guinda', 'tajo', 'arco', 'rayo', 'kunai', 'sigilo', 'antorcha', 'alabarda', 'hacha', 'calavera', 'espinas', 'camino', ...ORBITING, ...EVOLVED, 'coro', 'juramento', 'averno']
const FIRING: WeaponId[] = ['platano', 'guinda', 'tajo', 'arco', 'rayo', 'kunai', 'sigilo', 'antorcha', 'alabarda', 'hacha', 'calavera', 'camino', 'pentagrama', 'luna', ...ORBITING, ...EVOLVED, 'coro', 'juramento', 'averno']
export const PASSIVE_WEAPONS: Partial<Record<PassiveId, WeaponId[]>> = {
  reloj: FIRING,
  guantelete: HITTING,
  ojo: HITTING,
  garra: HITTING,
  rabia: HITTING,
  ejecutor: HITTING,
  colmillo: HITTING,
  mancuernas: HITTING.filter((id) => id !== 'camino' && id !== 'averno'),
  botas: ['camino', 'averno'],
  lente: ['platano', 'guinda', 'tajo', 'arco', 'rayo', 'kunai', 'antorcha', 'alabarda', 'hacha', 'calavera', ...ORBITING, ...EVOLVED, 'coro'],
  pluma: ['platano', 'guinda', 'arco', 'kunai', 'antorcha', 'alabarda', 'hacha', 'calavera', ...ORBITING, 'compuesto', 'gemelos', 'verdugo', 'rey', 'coro'],
  biblia: ['platano', 'guinda', 'tajo', 'rayo', 'kunai', 'gemelos', 'sigilo', 'antorcha', 'alabarda', 'hacha', 'calavera', 'camino', ...ORBITING, 'vampirica', 'tormenta', 'verdugo', 'rey', 'coro', 'juramento', 'averno'],
  iman: ['eclipse', 'tormenta'],
  obsidiana: ['guinda', 'arco', 'kunai', 'alabarda', 'hacha', 'compuesto', 'gemelos'],
}

/** Las armas del jugador que mejora la pasiva («Afecta a»); para un arma, nada. */
export function relatedTo(choice: Pick<Choice, 'kind' | 'id'>, weapons: { id: string }[]): { id: string; icon: string; name: string }[] {
  if (choice.kind !== 'passive') return []
  const list = PASSIVE_WEAPONS[choice.id as PassiveId] ?? []
  return weapons.filter((w) => list.includes(w.id as WeaponId)).map((w) => ({ id: w.id, ...WEAPONS[w.id as WeaponId] }))
}

/** Ícono de un arma o pasiva para las tarjetas de mejora (`owned`: ya la tiene) */
export interface LinkIcon {
  kind: 'weapon' | 'passive'
  id: string
  icon: string
  name: string
  owned: boolean
}

/**
 * Con qué evoluciona el arma (las otras armas y la pasiva de cada receta), solo si el jugador ya conoce esa evolución
 * (`known`). Para una pasiva, nada.
 */
export function evolvesWith(choice: Pick<Choice, 'kind' | 'id'>, weapons: { id: string }[], passives: { id: string }[], known: string[]): { into: WeaponId; needs: LinkIcon[] }[] {
  if (choice.kind !== 'weapon') return []
  const has = (list: { id: string }[], id: string) => list.some((x) => x.id === id)
  const out: { into: WeaponId; needs: LinkIcon[] }[] = []
  for (const [evo, rule] of Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: PassiveId }][]) {
    if (!known.includes(evo) || !rule.from.includes(choice.id as WeaponId)) continue
    const needs: LinkIcon[] = rule.from
      .filter((w) => w !== choice.id)
      .map((w) => ({ kind: 'weapon' as const, id: w, icon: WEAPONS[w].icon, name: WEAPONS[w].name, owned: has(weapons, w) }))
    needs.push({ kind: 'passive', id: rule.passive, icon: PASSIVES[rule.passive].icon, name: PASSIVES[rule.passive].name, owned: has(passives, rule.passive) })
    out.push({ into: evo, needs })
  }
  return out
}

/** Qué da cada nivel de pasiva */
const HASTE_PER_LEVEL = 0.1 // Reloj de arena: cada nivel suma un 10 % de velocidad de ataque
const DAMAGE_PER_LEVEL = 0.2 // Guantelete de hierro: cada nivel suma un 20 % de daño
const SPEED_PER_LEVEL = 0.08 // Botas: cada nivel suma un 8 % de velocidad de movimiento
const MAGNET_PER_LEVEL = 0.3 // Imán: cada nivel suma un 30 % de radio para atraer gemas
const SHOT_PER_LEVEL = 0.1 // Pluma mágica: cada nivel suma un 10 % de velocidad a flechas y kunais
const SIZE_PER_LEVEL = 0.1 // Biblia: cada nivel agranda los hechizos un 10 %
const XP_PER_LEVEL = 0.02 // Sabiduría: cada nivel suma un 2 % de experiencia
const XP_SHOP_PER_LEVEL = 0.01 // Sabiduría comprada en la tienda: un 1 % por nivel
const GOLD_PER_LEVEL = 0.05 // Codicia: cada nivel suma un 5 % de monedas a las que juntás
const ARMOR_PER_LEVEL = 0.08 // Armadura: cada nivel resta un 8 % del daño recibido
const STEAL_PER_LEVEL = 0.01 // Colmillo de vampiro: cada nivel cura el 1 % del daño hecho…
const CRIT_PER_LEVEL = 0.05 // Ojo de águila: cada nivel suma un 5 % de crítico
const CRIT_DAMAGE_PER_LEVEL = 0.4 // Garra de cuervo: cada nivel suma ×0,4 al daño crítico (de ×2 a ×4 al máximo)
const LUCK_PER_LEVEL = 0.1 // Trébol: cada nivel suma un 10 % de suerte (ver `luckyExtras`)
const RAGE_PER_LEVEL = 0.15 // Rabia: hasta un 15 % más de daño por nivel, según cuánta vida falte (desde la mitad)
const EXECUTE_PER_LEVEL = 0.15 // Ejecutor: cada nivel suma un 15 % de daño a enemigos con la mitad de vida o menos
const KNOCK_PER_LEVEL = 0.15 // Mancuernas: cada nivel suma un 15 % de empuje
/** Trébol: cuántas opciones más puede haber al subir de nivel (hasta 6) y cuántos niveles más puede dar un signo de pregunta (hasta 3) */
export const LUCKY_CHOICES = 3
export const LUCKY_CHEST = 2
/** Extras de la suerte: cada uno sale con probabilidad `luck` */
export function luckyExtras(luck: number, most: number, rng: () => number): number {
  let n = 0
  for (let i = 0; i < most; i++) if (rng() < luck) n++
  return n
}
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

const HASTE_PERCENT = Math.round(HASTE_PER_LEVEL * 100)
const SPEED_PERCENT = Math.round(SPEED_PER_LEVEL * 100)
const MAGNET_PERCENT = Math.round(MAGNET_PER_LEVEL * 100)
const XP_PERCENT = Math.round(XP_PER_LEVEL * 100)
const pc = (v: number) => Math.round(v * 100)

/** Qué hace un arma o pasiva (el texto de cuando se elige por primera vez), para la info de los casilleros en pausa */
export const describeUpgrade = (id: string): string => INTRO[id as WeaponId | PassiveId] ?? ''

/** Texto de cada mejora al elegirla por primera vez */
const INTRO: Record<WeaponId | PassiveId, string> = {
  tajo: 'Un tajo de espada barre el frente y golpea a todo lo que alcanza.',
  arco: 'Dispara una flecha que apunta sola al enemigo más cercano y atraviesa enemigos hasta gastar todo su daño.',
  rayo: 'Un rayo cae del cielo sobre enemigos al azar de la pantalla y daña a todo lo que hay alrededor.',
  kunai: 'Lanza un kunai que se clava en el enemigo más cercano. Al tercero clavado estallan todos juntos y golpean fuerte también a los de alrededor.',
  sigilo: 'Santifica el suelo a tu alrededor durante unos segundos y daña a los enemigos que lo pisan.',
  antorcha: 'Arroja una antorcha al enemigo más cercano que, al caer, estalla y prende fuego el suelo.',
  alabarda: 'Barre hacia donde mirás y suelta un eco que sigue de largo y atraviesa enemigos hasta gastar su daño.',
  pentagrama: 'Cada cierto tiempo borra a todos los enemigos de la pantalla y junta las monedas del mapa; a veces también se lleva las gemas.',
  luna: 'Evolución del Pentagrama: mata a todos los enemigos de la pantalla y atrae toda la experiencia y las monedas del mapa.',
  sol: 'Un sol sale a girar a tu alrededor y quema a los enemigos que toca.',
  lunar: 'Una luna gira a tu alrededor, más cerca que el Sol, y golpea a los enemigos que toca.',
  eclipse: 'Evolución del Sol y la Luna: tres eclipses giran sin pausa a tu alrededor, empujan y queman a los enemigos, y te acercan la experiencia y los objetos que tocan.',
  compuesto: 'Evolución del Arco de novato: sus flechas pegan el triple, sus críticos pegan más y la Punta de obsidiana le rinde el cuádruple.',
  gemelos: 'Evolución del Kunai: pegan el doble, salen de a pares y cada estallido suelta otro par hacia los enemigos más cercanos.',
  vampirica: 'Evolución de la Espada de combate: su tajo da una vuelta entera a tu alrededor, hace sangrar a los que corta, deja un halo de sangre y duplica la curación del Colmillo.',
  tormenta: 'Evolución del Rayo: cada rayo atrae hacia el centro a los enemigos de donde cae y, un segundo después, vuelve a caer en el mismo lugar. El Imán aumenta la fuerza con que los atrae.',
  hacha: 'Arroja un hacha hacia arriba que cae girando y pega fuerte a cada enemigo que cruza.',
  platano: 'Arroja un plátano que abre una curva, atraviesa a todos y vuelve a tu mano: golpea a la ida y a la vuelta.',
  guinda: 'Patea una pelota de rugby al enemigo más cercano que, cada vez que le pega a uno, rebota para cualquier lado.',
  calavera: 'Lanza una calavera en llamas que atraviesa a todos los enemigos y rebota en los bordes de la pantalla.',
  camino: 'Dejás un camino de fuego por donde corrés, y arde bajo tus pies si te quedás quieto. Los enemigos que lo pisan se queman, y siguen quemándose 2 segundos al salir. Cuanto más rápido corrés, más largo es.',
  verdugo: 'Evolución del Hacha: arroja hachas en todas las direcciones que giran en espiral, atraviesan a todos y pegan el doble.',
  rey: 'Evolución de la Alabarda: barre media vuelta, pega mucho más fuerte y empuja más lejos. Sus ondas atraviesan a todos los enemigos y rebotan en los bordes de la pantalla.',
  coro: 'Evolución de la Calavera: lanza tres calaveras grandes de fuego verde, más rápidas y que vuelan más tiempo. Cada vez que una rebota suelta una calavera chica que cruza la pantalla.',
  juramento: 'Evolución del Sigilo sagrado: un círculo más grande que pega más fuerte, casi siempre está y hace que los enemigos que lo pisan caminen a la mitad de velocidad.',
  averno: 'Evolución del Camino infernal: llamas violetas más anchas y largas que queman más y frenan un 40 % a quien las pisa. Cuanto más rápido corrés, más fuerte queman.',
  espinas: `Cuando un enemigo te golpea, recibe ${ESPINAS.damage} de daño y sale despedido.`,
  sabiduria: `Todo el grupo gana un ${XP_PERCENT} % más de experiencia.`,
  codicia: `Ganás un ${pc(GOLD_PER_LEVEL)} % más de monedas.`,
  armadura: `Recibís un ${pc(ARMOR_PER_LEVEL)} % menos de daño.`,
  colmillo: `Te curás el ${pc(STEAL_PER_LEVEL)} % del daño que hacés.`,
  ojo: `Un ${pc(CRIT_PER_LEVEL)} % más de probabilidad de crítico.`,
  garra: `Suma ${CRIT_DAMAGE_PER_LEVEL.toLocaleString('es-AR')} al multiplicador de tus críticos (de fábrica, ×2).`,
  trebol: 'Más suerte: a veces hay más opciones al subir de nivel, y los signos de pregunta pueden dar más de una mejora.',
  rabia: 'Más daño cuanto menos vida te queda (desde la mitad).',
  ejecutor: `Un ${pc(EXECUTE_PER_LEVEL)} % más de daño a enemigos con la mitad de vida o menos.`,
  mancuernas: `Tus armas empujan un ${pc(KNOCK_PER_LEVEL)} % más.`,
  tumba: 'Si caés, te levantás una vez con la mitad de la vida.',
  obsidiana: 'Tus flechas y ecos atraviesan 1 enemigo más antes de empezar a gastar su daño (4 con el Arco compuesto). El Kunai se clava también en 1 enemigo más de los que tiene detrás. La Guinda rebota 1 vez más.',
  biblia: 'Agranda tus hechizos, el Plátano, el estallido de los kunais y los orbes que giran a tu alrededor.',
  reloj: `Tus armas atacan un ${HASTE_PERCENT} % más seguido.`,
  guantelete: 'Tus armas y hechizos pegan más fuerte.',
  botas: `Tu velocidad de movimiento sube un ${SPEED_PERCENT} %.`,
  iman: `Atrae las gemas desde un ${MAGNET_PERCENT} % más lejos.`,
  pluma: 'Tus proyectiles vuelan más rápido y tus orbes giran más rápido.',
  lente: 'Tus armas lanzan un proyectil más.',
  corazon: `Suma ${HEALTH_PER_LEVEL} puntos de vida máxima y te cura esa cantidad.`,
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** Cuánto más seguido ataca (en %) cuando la espera entre ataques pasa de `before` a `after` segundos */
const fasterBy = (before: number, after: number) => Math.round((1 - after / before) * 100)

/** Lo que suma subir `id` al nivel `level` (2 o más). Los números salen de las mismas reglas que usa el juego. */
function upgradeText(id: WeaponId | PassiveId, level: number): string {
  if (id === 'sol' || id === 'lunar') {
    const before = orbitalStats(id, level - 1)
    const after = orbitalStats(id, level)
    const parts: string[] = []
    if (after.count > before.count) parts.push(id === 'sol' ? 'Sale un sol más.' : 'Sale una luna más.')
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    parts.push('Gira más tiempo y descansa menos.')
    if (level >= WEAPONS[id].maxLevel) parts.push('Ahora junta la experiencia que toca.')
    return parts.join(' ')
  }
  if (id === 'espinas') return `Las espinas pegan ${plural(espinasStats(level).damage - espinasStats(level - 1).damage, 'punto', 'puntos')} más fuerte.`
  if (id === 'tajo') {
    const before = slashStats(level - 1)
    const after = slashStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Ataca un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    return parts.join(' ')
  }
  if (id === 'arco') {
    const before = arcoStats(level - 1)
    const after = arcoStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Dispara un ${faster} % más seguido.`)
    if (after.count > before.count) parts.push(`Salen ${plural(after.count - before.count, 'flecha', 'flechas')} más, una a cada costado.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    return parts.join(' ')
  }
  if (id === 'rayo') {
    const before = rayoStats(level - 1)
    const after = rayoStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Cae un ${faster} % más seguido.`)
    if (after.count > before.count) parts.push(`Cae ${plural(after.count - before.count, 'rayo', 'rayos')} más a la vez.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.radius > before.radius) parts.push('Su golpe abarca más área.')
    return parts.join(' ')
  }
  if (id === 'kunai') {
    const before = kunaiStats(level - 1)
    const after = kunaiStats(level)
    const parts: string[] = []
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte, y su estallido también.`)
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'kunai', 'kunais')} más.`)
    if (after.speed > before.speed) parts.push(`Vuela un ${Math.round((after.speed / before.speed - 1) * 100)} % más rápido.`)
    return parts.join(' ')
  }
  if (id === 'antorcha') {
    const before = antorchaStats(level - 1)
    const after = antorchaStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Se arroja un ${faster} % más seguido.`)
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
    if (faster > 0) parts.push(`Ataca un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.range > before.range) parts.push('El eco llega más lejos.')
    return parts.join(' ')
  }
  if (id === 'hacha') {
    const before = hachaStats(level - 1)
    const after = hachaStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Ataca un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'hacha', 'hachas')} más.`)
    if (after.pierce > before.pierce) parts.push(`Atraviesa ${plural(after.pierce - before.pierce, 'enemigo', 'enemigos')} más.`)
    return parts.join(' ')
  }
  if (id === 'platano') {
    const before = platanoStats(level - 1)
    const after = platanoStats(level)
    const parts = [`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte y crece un poco.`]
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'plátano', 'plátanos')} más.`)
    return parts.join(' ')
  }
  if (id === 'guinda') {
    const before = guindaStats(level - 1)
    const after = guindaStats(level)
    const parts = [`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`]
    if (after.bounces > before.bounces) parts.push(`Rebota ${plural(after.bounces - before.bounces, 'vez', 'veces')} más.`)
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'pelota', 'pelotas')} más.`)
    return parts.join(' ')
  }
  if (id === 'calavera') {
    const before = calaveraStats(level - 1)
    const after = calaveraStats(level)
    const parts = [`Sale un ${fasterBy(before.interval, after.interval)} % más seguido.`]
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.count > before.count) parts.push(`Sale ${plural(after.count - before.count, 'calavera', 'calaveras')} más.`)
    return parts.join(' ')
  }
  if (id === 'camino') {
    const before = caminoStats(level - 1)
    const after = caminoStats(level)
    const parts = ['Las llamas duran más.']
    if (after.burn > before.burn) parts.push(`Queman ${plural(after.burn - before.burn, 'punto', 'puntos')} más.`)
    if (after.radius > before.radius) parts.push('El camino es más ancho.')
    return parts.join(' ')
  }
  if (id === 'pentagrama') {
    const before = pentagramaStats(level - 1)
    const after = pentagramaStats(level)
    const parts: string[] = []
    if (after.interval < before.interval) parts.push(`Se activa ${before.interval - after.interval} segundos antes.`)
    if (after.spare > before.spare) parts.push(`Las gemas se salvan un ${Math.round(after.spare * 100)} % de las veces.`)
    return parts.join(' ')
  }
  if (id === 'codicia') return `Un ${pc(GOLD_PER_LEVEL)} % más de monedas (en total, ${pc(GOLD_PER_LEVEL * level)} %).`
  if (id === 'armadura') return `Un ${pc(ARMOR_PER_LEVEL)} % menos de daño recibido (en total, ${pc(ARMOR_PER_LEVEL * level)} %).`
  if (id === 'colmillo') return `Te curás un ${pc(STEAL_PER_LEVEL)} % más del daño que hacés (en total, ${pc(STEAL_PER_LEVEL * level)} %).`
  if (id === 'ojo') return `Un ${pc(CRIT_PER_LEVEL)} % más de probabilidad de crítico (en total, ${pc(CRIT_PER_LEVEL * level)} %).`
  if (id === 'obsidiana') return `Atraviesan 1 enemigo más antes de gastar su daño (en total, ${level}). La Guinda rebota 1 vez más.`
  if (id === 'garra') return `Suma ${CRIT_DAMAGE_PER_LEVEL.toLocaleString('es-AR')} más al multiplicador de tus críticos (en total, +${(CRIT_DAMAGE_PER_LEVEL * level).toLocaleString('es-AR')}).`
  if (id === 'trebol') return `Más suerte (en total, ${pc(LUCK_PER_LEVEL * level)} %).`
  if (id === 'rabia') return `Hasta un ${pc(RAGE_PER_LEVEL * level)} % más de daño con poca vida.`
  if (id === 'ejecutor') return `Un ${pc(EXECUTE_PER_LEVEL)} % más de daño a enemigos con poca vida (en total, ${pc(EXECUTE_PER_LEVEL * level)} %).`
  if (id === 'mancuernas') return `Un ${pc(KNOCK_PER_LEVEL)} % más de empuje (en total, ${pc(KNOCK_PER_LEVEL * level)} %).`
  if (id === 'tumba') return `Una resurrección más (en total, ${level}).`
  if (id === 'sabiduria') return `Un ${XP_PERCENT} % más de experiencia para todo el grupo (en total, ${XP_PERCENT * level} %).`
  if (id === 'reloj') return `Un ${HASTE_PERCENT} % más de velocidad de ataque (en total, +${HASTE_PERCENT * level} %).`
  if (id === 'guantelete') return 'Tus armas y hechizos pegan más fuerte.'
  if (id === 'biblia') return 'Tus hechizos y orbes se agrandan un poco más.'
  if (id === 'sigilo') {
    const before = sigiloStats(level - 1)
    const after = sigiloStats(level)
    const parts: string[] = []
    const faster = fasterBy(before.interval, after.interval)
    if (faster > 0) parts.push(`Se lanza un ${faster} % más seguido.`)
    if (after.damage > before.damage) parts.push(`Pega ${plural(after.damage - before.damage, 'punto', 'puntos')} más fuerte.`)
    if (after.radius > before.radius) parts.push('El sigilo crece.')
    return parts.join(' ')
  }
  if (id === 'botas') return `Un ${SPEED_PERCENT} % más de velocidad (en total, ${SPEED_PERCENT * level} %).`
  if (id === 'iman') return `Un ${MAGNET_PERCENT} % más de alcance para atraer gemas (en total, ${MAGNET_PERCENT * level} %).`
  if (id === 'pluma') return 'Tus proyectiles vuelan más rápido y tus orbes giran más rápido.'
  if (id === 'lente') return 'Tus armas lanzan un proyectil más.'
  const regen = level % 2 === 0 ? ` Regenera ${REGEN_PER_STEP} puntos de vida por segundo más (en total, ${REGEN_PER_STEP * (level / 2)}).` : ''
  return `Otros ${HEALTH_PER_LEVEL} puntos de vida máxima, y te cura esa cantidad (en total, ${HEALTH_PER_LEVEL * level}).${regen}`
}

const describe = (id: WeaponId | PassiveId, level: number) => (level <= 1 ? INTRO[id] : upgradeText(id, level))
/** Qué hace un arma o pasiva (el texto de cuando se elige por primera vez) */
export const introOf = (id: WeaponId | PassiveId): string => INTRO[id]
/** Texto de la pasiva en la tienda (la Sabiduría comprada rinde menos que la de la partida) */
export const shopIntroOf = (id: PassiveId): string =>
  id === 'sabiduria' ? `Todo el grupo gana un ${Math.round(XP_SHOP_PER_LEVEL * 100)} % más de experiencia.` : INTRO[id]

/** Experiencia que suma la Sabiduría de un jugador (0.1 = 10 %): la de la partida y la de la tienda, sumadas */
export const wisdomOf = (p: { passives: Passive[]; shop?: Passive[] }): number =>
  XP_PER_LEVEL * passiveLevel(p.passives, 'sabiduria') + XP_SHOP_PER_LEVEL * passiveLevel(p.shop ?? [], 'sabiduria')

const passiveLevel = (passives: Passive[], id: PassiveId) => passives.find((p) => p.id === id)?.level ?? 0

/**
 * Lo que dan las pasivas: `damage` y `cooldown` son multiplicadores de todas las armas; `speed` y `magnet`, del movimiento
 * del jugador y del radio con que atrae gemas; `health` son puntos que se suman a la vida máxima y `regen` los que se recuperan por segundo y `extra` los proyectiles que el Lente suma a cada arma; `shot` multiplica la velocidad de flechas y kunais y `size`, el tamaño de los hechizos.
 */
export interface PassiveBonus {
  damage: number
  /** Velocidad de ataque que suma el Reloj de arena (0.1 = 10 %) */
  haste: number
  speed: number
  magnet: number
  health: number
  regen: number
  extra: number
  shot: number
  size: number
  /** Lo que vale cada moneda que junta (Codicia) */
  gold: number
  /** Maestría: puntos que se suman a cada golpe y a la velocidad, después de todo lo que multiplica */
  hit: number
  walk: number
  /** Lo que se multiplica el daño recibido (Armadura) */
  armor: number
  /** Parte del daño hecho que cura (Colmillo de vampiro) */
  steal: number
  /** Probabilidad de crítico que se suma, y lo que se suma al multiplicador del crítico */
  crit: number
  critDamage: number
  /** Suerte: probabilidad de cada extra (Trébol) */
  luck: number
  /** Daño extra máximo con poca vida (Rabia) y contra enemigos con poca vida (Ejecutor) */
  rage: number
  execute: number
  /** Multiplicador del empuje (Mancuernas) */
  knock: number
  /** Resurrecciones (Tumba bendita) */
  graves: number
  /** Enemigos que atraviesan flechas, kunais y ecos antes de empezar a gastar su daño (Punta de obsidiana) */
  pierce: number
}

/**
 * Las pasivas que cuentan para los bonos: las de la partida más las compradas en la tienda (estas no ocupan casillero y
 * se suman a la misma pasiva; para evolucionar cuenta solo la de la partida)
 */
export function withShop(p: { passives: Passive[]; shop?: Passive[] }): Passive[] {
  const extra = p.shop ?? []
  if (!extra.length) return p.passives
  const out = p.passives.map((x) => ({ ...x }))
  for (const s of extra) {
    const same = out.find((x) => x.id === s.id)
    if (same) same.level += s.level
    else out.push({ ...s })
  }
  return out
}

export function passiveBonus(passives: Passive[]): PassiveBonus {
  return {
    armor: Math.max(1 - ARMOR_CAP, 1 - ARMOR_PER_LEVEL * passiveLevel(passives, 'armadura')),
    hit: 0,
    walk: 0,
    steal: STEAL_PER_LEVEL * passiveLevel(passives, 'colmillo'),
    pierce: passiveLevel(passives, 'obsidiana'),
    crit: CRIT_PER_LEVEL * passiveLevel(passives, 'ojo'),
    critDamage: CRIT_DAMAGE_PER_LEVEL * passiveLevel(passives, 'garra'),
    luck: LUCK_PER_LEVEL * passiveLevel(passives, 'trebol'),
    rage: RAGE_PER_LEVEL * passiveLevel(passives, 'rabia'),
    execute: EXECUTE_PER_LEVEL * passiveLevel(passives, 'ejecutor'),
    knock: 1 + KNOCK_PER_LEVEL * passiveLevel(passives, 'mancuernas'),
    graves: passiveLevel(passives, 'tumba'),
    gold: 1 + GOLD_PER_LEVEL * passiveLevel(passives, 'codicia'),
    damage: 1 + DAMAGE_PER_LEVEL * passiveLevel(passives, 'guantelete'),
    haste: HASTE_PER_LEVEL * passiveLevel(passives, 'reloj'),
    speed: 1 + SPEED_PER_LEVEL * passiveLevel(passives, 'botas'),
    magnet: 1 + MAGNET_PER_LEVEL * passiveLevel(passives, 'iman'),
    health: HEALTH_PER_LEVEL * passiveLevel(passives, 'corazon'),
    extra: passiveLevel(passives, 'lente'),
    shot: 1 + SHOT_PER_LEVEL * passiveLevel(passives, 'pluma'),
    size: 1 + SIZE_PER_LEVEL * passiveLevel(passives, 'biblia'),
    regen: REGEN_PER_STEP * Math.floor(passiveLevel(passives, 'corazon') / 2),
  }
}

/** Todo lo que le suma al jugador lo que lleva: las pasivas de la partida, las de la Tienda y la Maestría */
export function bonusOf(p: { passives: Passive[]; shop?: Passive[]; mastery?: Mastery }): PassiveBonus {
  const bonus = passiveBonus(withShop(p))
  bonus.hit = masteryGain(p.mastery, 'guantelete')
  bonus.walk = masteryGain(p.mastery, 'botas')
  bonus.health += masteryGain(p.mastery, 'corazon')
  bonus.armor = Math.max(1 - ARMOR_CAP, bonus.armor - masteryGain(p.mastery, 'armadura'))
  return bonus
}

/** ¿Ya resta todo lo que se puede del daño recibido, contando la Maestría que juntó en esta partida? */
export const armorFull = (p: { passives: Passive[]; shop?: Passive[]; mastery?: Mastery; relics: Mastery }): boolean =>
  bonusOf(p).armor - masteryGain(p.relics, 'armadura') <= 1 - ARMOR_CAP + 1e-9

/** Lo que suma una pasiva en total a ese nivel, en corto («+10 %»), para comparar niveles en las tiendas. `shop`: la comprada en el menú */
export function passiveTotal(id: PassiveId, level: number, shop = false): string {
  if (!level) return 'nada'
  const b = passiveBonus([{ id, level }])
  const more = (share: number) => `+${pc(share)} %`
  switch (id) {
    case 'sabiduria': return more(shop ? XP_SHOP_PER_LEVEL * level : (XP_PERCENT * level) / 100)
    case 'codicia': return more(b.gold - 1)
    case 'armadura': return `−${pc(1 - b.armor)} %`
    case 'colmillo': return `${pc(b.steal)} %`
    case 'ojo': return more(b.crit)
    case 'garra': return `+${(Math.round(b.critDamage * 100) / 100).toLocaleString('es-AR')}`
    case 'trebol': return more(b.luck)
    case 'rabia': return more(b.rage)
    case 'ejecutor': return more(b.execute)
    case 'mancuernas': return more(b.knock - 1)
    case 'reloj': return `+${HASTE_PERCENT * level} %`
    case 'guantelete': return more(b.damage - 1)
    case 'biblia': return more(b.size - 1)
    case 'botas': return more(b.speed - 1)
    case 'iman': return more(b.magnet - 1)
    case 'pluma': return more(b.shot - 1)
    case 'corazon': return `+${b.health} de vida`
    case 'obsidiana':
    case 'tumba':
    case 'lente': return `+${level}`
  }
}

/** Arma o pasiva que se puede ofrecer ahora, mezcladas y recortadas a CHOICES_PER_LEVEL. */
export function buildChoices(game: Game, player: Player, all = false): Choice[] {
  const { weapons, passives } = player
  const pool: Choice[] = []
  // Evoluciones listas: van siempre entre las opciones
  const evolutions: Choice[] = []
  for (const [id, rule] of Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: PassiveId }][]) {
    const ready = rule.from.every((from) => weapons.some((w) => w.id === from && w.level >= WEAPONS[from].maxLevel))
    if (ready && !player.banned.includes(id) && passiveLevel(passives, rule.passive) >= 1 && !weapons.some((w) => w.id === id)) {
      evolutions.push({ kind: 'weapon', id, name: WEAPONS[id].name, icon: WEAPONS[id].icon, level: 1, description: describe(id, 1) })
    }
  }
  for (const id of BASE_WEAPONS) {
    if (evolvedAway(weapons, id) || player.banned.includes(id)) continue
    const owned = weapons.find((w) => w.id === id)
    if (owned ? owned.level < WEAPONS[id].maxLevel : weapons.length < MAX_WEAPONS) {
      const level = (owned?.level ?? 0) + 1
      pool.push({ kind: 'weapon', id, name: WEAPONS[id].name, icon: WEAPONS[id].icon, level, description: describe(id, level) })
    }
  }
  for (const id of Object.keys(PASSIVES) as PassiveId[]) {
    if (player.banned.includes(id)) continue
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
  // Trébol: con suerte, hasta LUCKY_CHOICES opciones más
  const count = CHOICES_PER_LEVEL + luckyExtras(bonusOf(player).luck, LUCKY_CHOICES, game.rng)
  if (all) return [...evolutions, ...pool]
  return [...evolutions, ...pool].slice(0, Math.max(count, evolutions.length))
}

/** Con todo al máximo, lo que da cada nivel: monedas y qué parte de la vida cura */
export const MAXED_LEVEL = { coins: 10, heal: 0.1 }

/** Ofrece las opciones del próximo nivel pendiente; si no queda nada para ofrecer, cada nivel da monedas y vida. */
export function offerChoices(game: Game, player: Player): void {
  if (player.choices || player.pendingLevels <= 0) return
  const choices = buildChoices(game, player)
  if (choices.length === 0) {
    const levels = player.pendingLevels
    player.pendingLevels = 0
    player.maxedLevels += levels
    player.coins += MAXED_LEVEL.coins * levels
    if (!player.down) heal(player, maxHealth(player) * MAXED_LEVEL.heal * levels)
    sound(player, 'moneda')
    return
  }
  player.choices = choices
}

/** Reroll: vuelve a sortear las mejoras que se le ofrecen ahora */
export function rerollChoices(game: Game, player: Player): void {
  if (!player.choices) return
  player.choices = null
  offerChoices(game, player)
}

/** Las evoluciones no se descartan */
export const canBanish = (player: Player, choice: Choice | undefined): boolean => !!choice && !!player.choices && !(choice.id in EVOLUTIONS)

/** Descarta una de las mejoras que se ofrecen: no vuelve a salir en la partida, y otra ocupa su lugar */
export function banishChoice(game: Game, player: Player, index: number): void {
  const choice = player.choices?.[index]
  if (!player.choices || !choice || !canBanish(player, choice)) return
  player.banned = [...player.banned, choice.id]
  const rest = player.choices.filter((_, i) => i !== index)
  const extra = buildChoices(game, player, true).find((c) => !rest.some((r) => r.id === c.id))
  if (extra) rest.splice(index, 0, extra)
  player.choices = rest.length ? rest : null
  if (!rest.length) offerChoices(game, player)
}

/** Un número que cambia al subir de nivel: «Daño 12 → 15» */
export interface Change {
  label: string
  from: string
  to: string
}

const dec = (v: number) => (Math.round(v * 100) / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })
const STAT_LABELS: [string, string, (v: number) => string][] = [
  ['damage', 'Daño', dec],
  ['burn', 'Quema', dec],
  ['interval', 'Cada', (v) => `${dec(v)} s`],
  ['count', 'Cantidad', dec],
  ['radius', 'Tamaño', dec],
  ['range', 'Alcance', dec],
  ['duration', 'Dura', (v) => `${dec(v)} s`],
  ['speed', 'Velocidad', dec],
  ['bounces', 'Rebotes', dec],
  ['pierce', 'Atraviesa', dec],
]
const WEAPON_STATS: Partial<Record<WeaponId, (level: number) => object>> = {
  tajo: slashStats, arco: arcoStats, rayo: rayoStats, kunai: kunaiStats, antorcha: antorchaStats, alabarda: alabardaStats, hacha: hachaStats,
  platano: platanoStats, guinda: guindaStats, calavera: calaveraStats, camino: caminoStats, sigilo: sigiloStats, pentagrama: pentagramaStats,
  sol: (level) => orbitalStats('sol', level), lunar: (level) => orbitalStats('lunar', level),
}

/** Lo que cambia al llevar `id` al nivel `level`, en números (los del arma, sin tus pasivas); vacío si no hay nada que mostrar */
export function changesOf(id: string, level: number): Change[] {
  if (id in PASSIVES) {
    const from = passiveTotal(id as PassiveId, level - 1)
    return [{ label: 'En total', from, to: passiveTotal(id as PassiveId, level) }]
  }
  const stats = WEAPON_STATS[id as WeaponId]
  if (!stats || level < 2) return []
  const before = stats(level - 1) as Record<string, unknown>
  const after = stats(level) as Record<string, unknown>
  return STAT_LABELS.flatMap(([key, label, show]) => {
    const a = before[key]
    const b = after[key]
    return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) > 1e-6 && show(a) !== show(b) ? [{ label, from: show(a), to: show(b) }] : []
  })
}

type Levels = { id: string; level: number }[]
/** Evoluciones cuya receta está completa con esas armas y pasivas */
export const readyEvolutions = (weapons: Levels, passives: Levels): WeaponId[] =>
  (Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: PassiveId }][])
    .filter(([id, rule]) => !weapons.some((w) => w.id === id) && passives.some((p) => p.id === rule.passive) && rule.from.every((from) => weapons.some((w) => w.id === from && w.level >= WEAPONS[from].maxLevel)))
    .map(([id]) => id)

/** Armas (de las que tiene) listas para evolucionar: su casillero brilla */
export const readyWeapons = (weapons: Levels, passives: Levels): string[] => readyEvolutions(weapons, passives).flatMap((id) => EVOLUTIONS[id]!.from)

/** Qué hace esta opción por una evolución: `completes`, si con ella queda lista; `missing`, lo que faltaría todavía (solo de las ya descubiertas) */
export function evolutionStep(choice: Choice, weapons: Levels, passives: Levels, known: string[]): { completes: boolean; missing: string[] } {
  if (choice.id in EVOLUTIONS) return { completes: false, missing: [] }
  const add = (list: Levels, on: boolean): Levels => (on ? [...list.filter((x) => x.id !== choice.id), { id: choice.id, level: choice.level }] : list)
  const nextWeapons = add(weapons, choice.kind === 'weapon')
  const nextPassives = add(passives, choice.kind === 'passive')
  const before = readyEvolutions(weapons, passives)
  if (readyEvolutions(nextWeapons, nextPassives).some((id) => !before.includes(id))) return { completes: true, missing: [] }
  const missing = (Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: PassiveId }][])
    .filter(([id, rule]) => known.includes(id) && !weapons.some((w) => w.id === id) && (choice.id === rule.passive || rule.from.includes(choice.id as WeaponId)))
    // Solo si ya tiene alguna de sus armas: si no, sería un aviso en cada opción
    .filter(([, rule]) => rule.from.some((from) => nextWeapons.some((w) => w.id === from)))
    .map(([id, rule]) => {
      const parts = rule.from.flatMap((from) => {
        const level = nextWeapons.find((w) => w.id === from)?.level ?? 0
        const max = WEAPONS[from].maxLevel
        return level >= max ? [] : [`${WEAPONS[from].name} ${level}/${max}`]
      })
      if (!nextPassives.some((p) => p.id === rule.passive)) parts.push(PASSIVES[rule.passive].name)
      return `${WEAPONS[id].name}: falta ${parts.join(' y ')}`
    })
  return { completes: false, missing }
}

/** Suma un nivel de la pasiva `id` (o la agrega en nivel 1) */
export function addPassive(p: Player, id: PassiveId): void {
  const owned = p.passives.find((x) => x.id === id)
  if (owned) owned.level++
  else p.passives.push({ id, level: 1 })
  // Amuleto del enamorado: además de subir el máximo, cura lo que sumó (si no, la barra quedaría más vacía que antes)
  if (id === 'corazon') {
    p.health += HEALTH_PER_LEVEL
    p.healed += HEALTH_PER_LEVEL
  }
}

/** Aplica la opción elegida (`index` dentro de `player.choices`) y ofrece la siguiente si se subieron varios niveles juntos. */
export function applyChoice(game: Game, player: Player, index: number): void {
  const choice = player.choices?.[index]
  if (!choice) return
  const p = player
  if (choice.kind === 'weapon') {
    const owned = p.weapons.find((w) => w.id === choice.id)
    const evolution = EVOLUTIONS[choice.id as WeaponId]
    const base = evolution ? p.weapons.findIndex((w) => evolution.from.includes(w.id)) : -1
    if (owned) {
      owned.level = choice.level
      // El Pentagrama, al subir de nivel, se activa en el momento (y desde ahí vuelve a contar su espera)
      if (owned.id === 'pentagrama') owned.firedAt = -Infinity
    }
    // La evolución ocupa el casillero de la primera de las armas que evolucionan; las otras se van
    else if (evolution && base >= 0) {
      p.weapons[base] = createWeapon(choice.id as WeaponId)
      p.weapons = p.weapons.filter((w) => !evolution.from.includes(w.id))
    } else p.weapons.push(createWeapon(choice.id as WeaponId))
    // Destello: el anillo de luz y el arma que sube sobre el jugador (se dibuja en render.ts)
    p.flashes.push({ weapon: choice.id as WeaponId, at: game.clock })
    sound(p, 'mejora')
  } else {
    addPassive(p, choice.id as PassiveId)
  }
  sound(p, 'elegir')
  p.choices = null
  p.pendingLevels--
  offerChoices(game, p)
}
