// La Criatura: un comerciante que deambula por los bordes de algunos mapas (`merchant` en MAP_RULES). Quien le habla abre su
// tienda, con la partida quieta para todos; al cerrarla se va y no vuelve en esa partida.
// Jugando con el personaje Criatura, la tienda es propia (`stall`): se abre cuando quiera y sin límite de pasivas por visita.
import type { Game, Player } from './engine'
import { statsOf } from './characters'
import { sound } from './sound'
import { addPassive, MAX_PASSIVES, PASSIVES, type PassiveId } from './upgrades'

export interface Merchant {
  x: number
  y: number
  facing: 1 | -1
  moving: boolean
  /** Lo caminado por el contorno del mapa, desde la esquina de arriba a la izquierda, y para qué lado va */
  along: number
  way: 1 | -1
  /** Segundos que le quedan parado, y hasta que decida parar otra vez */
  rest: number
  walk: number
  /** Segundos que le quedan al saludo en pantalla; -1 si todavía no saludó */
  greet: number
  /** Quién está comprando */
  shopper: string | null
  /** Pasivas distintas que ya vendió en la visita */
  bought: PassiveId[]
  /** Cuánto lleva desapareciendo (0 a 1); -1 si no se está yendo */
  gone: number
}

/** Distancia al borde del mapa por la que camina, y su velocidad (px por segundo) */
const MARGIN = 170
const SPEED = 75
/** Desde esta distancia saluda, se queda quieto y se le puede hablar */
export const TALK_RADIUS = 130
/** Un invitado en red puede estar un poco más lejos según el anfitrión */
const TALK_SLACK = 60
const GREET_TIME = 4
const FADE_TIME = 0.7
/** Pasivas distintas que vende por visita, y precio del primer nivel (cada nivel vale el doble que el anterior) */
export const MERCHANT_LIMIT = 2
export const MERCHANT_PRICE = 20

/** Lo que cuesta llevar una pasiva al nivel `level` */
export const merchantPrice = (level: number): number => MERCHANT_PRICE * 2 ** (Math.max(1, level) - 1)

/** Punto del contorno a `along` píxeles de la esquina de arriba a la izquierda (en el sentido del reloj) */
function onEdge(game: Game, along: number): { x: number; y: number; length: number } {
  const w = game.worldWidth - MARGIN * 2
  const h = game.worldHeight - MARGIN * 2
  const length = (w + h) * 2
  const d = ((along % length) + length) % length
  if (d < w) return { x: MARGIN + d, y: MARGIN, length }
  if (d < w + h) return { x: MARGIN + w, y: MARGIN + d - w, length }
  if (d < w * 2 + h) return { x: MARGIN + w - (d - w - h), y: MARGIN + h, length }
  return { x: MARGIN, y: MARGIN + h - (d - w * 2 - h), length }
}

export function createMerchant(game: Game): Merchant {
  const along = game.rng() * onEdge(game, 0).length
  const { x, y } = onEdge(game, along)
  return { x, y, facing: 1, moving: true, along, way: game.rng() < 0.5 ? 1 : -1, rest: 0, walk: 6, greet: -1, shopper: null, bought: [], gone: -1 }
}

/** Menú de desarrollo: la Criatura aparece al lado de `p`, aunque ya se haya ido o el mapa no la tenga */
export function callMerchant(game: Game, p: Player): void {
  if (shopperOf(game)) return
  const m = createMerchant(game)
  // Sigue desde el punto del contorno que le queda más cerca
  const { length } = onEdge(game, 0)
  let best = Infinity
  for (let along = 0; along < length; along += 60) {
    const at = onEdge(game, along)
    const d = Math.hypot(at.x - p.x, at.y - p.y)
    if (d < best) {
      best = d
      m.along = along
    }
  }
  m.x = Math.max(MARGIN, Math.min(game.worldWidth - MARGIN, p.x + 90))
  m.y = Math.max(MARGIN, Math.min(game.worldHeight - MARGIN, p.y))
  game.merchant = m
}

export function updateMerchant(game: Game, dt: number): void {
  const m = game.merchant
  if (!m) return
  if (m.gone >= 0) {
    m.gone += dt / FADE_TIME
    if (m.gone >= 1) game.merchant = null
    return
  }
  if (m.greet > 0) m.greet = Math.max(0, m.greet - dt)
  let near: Player | null = null
  let best = TALK_RADIUS
  for (const p of game.players) {
    const d = Math.hypot(p.x - m.x, p.y - m.y)
    if (p.down || d > TALK_RADIUS) continue
    p.met = true
    if (d <= best) {
      best = d
      near = p
    }
  }
  if (near) {
    m.moving = false
    if (Math.abs(near.x - m.x) > 4) m.facing = near.x < m.x ? -1 : 1
    if (m.greet < 0) m.greet = GREET_TIME
    return
  }
  if (m.rest > 0) {
    m.rest -= dt
    m.moving = false
    return
  }
  m.walk -= dt
  if (m.walk <= 0) {
    // Cada tanto para un momento, y a veces pega la vuelta
    m.walk = 5 + game.rng() * 9
    m.rest = 1 + game.rng() * 2
    if (game.rng() < 0.3) m.way = m.way === 1 ? -1 : 1
    return
  }
  m.moving = true
  m.along += m.way * SPEED * dt
  const { x, y } = onEdge(game, m.along)
  if (Math.abs(x - m.x) > 0.01) m.facing = x < m.x ? -1 : 1
  m.x = x
  m.y = y
}

/** Quién tiene una tienda abierta (la de la Criatura o la propia) */
export const shopperOf = (game: Game): string | null => game.stall ?? game.merchant?.shopper ?? null

/** ¿`p` lleva su propia tienda? */
export const hasStall = (p: Player): boolean => !!statsOf(p.character).stall

/** Abre la tienda propia (personaje Criatura) */
export function openStall(game: Game, p: Player): void {
  if (game.over || !hasStall(p) || p.down || p.choices || shopperOf(game)) return
  game.stall = p.id
  p.visit = 0
  sound(p, 'criatura')
}

/** ¿`p` está a tiro para hablarle? */
export const canTalk = (game: Game, p: Player, slack = 0): boolean => {
  const m = game.merchant
  return !!m && m.gone < 0 && !shopperOf(game) && !p.down && !p.choices && Math.hypot(p.x - m.x, p.y - m.y) <= TALK_RADIUS + slack
}

export function talkMerchant(game: Game, p: Player): void {
  if (game.over || !canTalk(game, p, p.remote ? TALK_SLACK : 0)) return
  const m = game.merchant!
  m.shopper = p.id
  p.visit = 0
  m.moving = false
  sound(p, 'criatura')
}

/** Monedas del grupo que quedan sin gastar (con Codicia cada una vale más de 1: se cuentan las enteras); es lo que se suma a la cuenta al terminar */
export const groupCoins = (game: Game): number => Math.max(0, Math.floor(game.players.reduce((sum, p) => sum + (p.coins ?? 0), 0) - (game.spent ?? 0) + 1e-6))

/** Por qué no se puede comprar el próximo nivel de `id`, o null si se puede */
export function merchantBlock(game: Game, p: Player, id: PassiveId): 'maximo' | 'limite' | 'casilleros' | 'oro' | null {
  const level = p.passives.find((x) => x.id === id)?.level ?? 0
  if (level >= PASSIVES[id].maxLevel) return 'maximo'
  const bought = game.merchant?.bought ?? []
  if (!game.stall && !bought.includes(id) && bought.length >= MERCHANT_LIMIT) return 'limite'
  // Con los casilleros llenos vende una más (la novena)
  if (!level && p.passives.length > MAX_PASSIVES) return 'casilleros'
  if (groupCoins(game) < merchantPrice(level + 1)) return 'oro'
  return null
}

export function buyFromMerchant(game: Game, p: Player, id: PassiveId): void {
  if (shopperOf(game) !== p.id || !(id in PASSIVES) || merchantBlock(game, p, id)) return
  const price = merchantPrice((p.passives.find((x) => x.id === id)?.level ?? 0) + 1)
  game.spent += price
  p.bought++
  p.visit += price
  p.bestVisit = Math.max(p.bestVisit, p.visit)
  const m = game.merchant
  if (!game.stall && m && !m.bought.includes(id)) m.bought.push(id)
  addPassive(p, id)
  game.revision++
  sound(p, 'compra')
}

/** Cierra la tienda: la propia queda para otra vez; si era la de la Criatura, se va */
export function leaveMerchant(game: Game, id: string): void {
  if (game.stall === id) {
    game.stall = null
    return
  }
  const m = game.merchant
  if (!m || m.shopper !== id) return
  m.shopper = null
  m.gone = 0
}
