// Lagunas del Pantano de las Ánimas: agua por la que no se camina. Salen siempre en el mismo lugar (de la celda del mapa y su
// tamaño, sin azar de la partida), así que no viajan en red: cada pantalla las calcula igual.
import { MAPS, type MapId } from './maps'

/** Las tres lagunas: su dibujo (el muelle y el bote van pintados en él), el centro del agua y hasta dónde llega el agua en cada dirección */
export const POND_SHAPES = [
  { src: '/game/maps/5/laguna1.webp', w: 799, h: 512, cx: 403, cy: 250, r: [342, 319, 280, 251, 244, 264, 272, 260, 247, 239, 234, 229, 225, 223, 221, 224, 236, 255, 272, 281, 267, 255, 268, 296, 333, 352, 327, 287, 272, 267, 252, 237, 227, 221, 217, 215, 215, 215, 217, 219, 225, 239, 265, 292, 304, 291, 289, 322] },
  { src: '/game/maps/5/laguna2.webp', w: 800, h: 499, cx: 408, cy: 258, r: [337, 315, 291, 280, 276, 276, 269, 253, 239, 229, 224, 220, 218, 218, 220, 225, 234, 248, 266, 283, 290, 295, 312, 341, 353, 322, 277, 261, 273, 275, 259, 242, 231, 227, 224, 223, 222, 221, 221, 222, 228, 246, 272, 297, 308, 298, 300, 327] },
  { src: '/game/maps/5/laguna3.webp', w: 799, h: 500, cx: 392, cy: 260, r: [356, 336, 293, 257, 252, 255, 244, 230, 219, 211, 205, 201, 197, 195, 195, 200, 212, 233, 256, 274, 280, 287, 311, 337, 334, 297, 251, 226, 234, 255, 255, 241, 227, 218, 216, 219, 220, 223, 226, 230, 234, 239, 233, 212, 210, 239, 288, 337] },
] as const

/** Lo que se puede pisar arriba del agua, en el dibujo de cada laguna: los muelles y el bote */
const DOCKS: readonly (readonly (readonly [number, number])[])[][] = [
  [[[112, 296], [325, 192], [396, 222], [196, 338]]],
  [[[462, 294], [530, 272], [696, 352], [612, 400]], [[394, 338], [432, 334], [528, 396], [500, 420], [408, 386]]],
  [],
]

export interface Pond {
  /** Centro del agua */
  x: number
  y: number
  shape: number
  mirror: boolean
}

/** Lo que hace falta saber de la partida para ubicarlas */
type World = { map: MapId; worldWidth: number; worldHeight: number }

/** El mapa se parte en celdas de este tamaño y cada una tiene como mucho una laguna, con esta probabilidad */
const CELL = { width: 1500, height: 1080 }
const CHANCE = 0.68
/** Aire hasta el borde de la celda (así siempre se puede pasar entre dos), hasta el borde del mapa y alrededor de donde se empieza */
const GAP = 100
const EDGE = 330
const START = { x: 760, y: 560 }

function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 11, 374761393) ^ Math.imul(y + 7, 668265263) ^ Math.imul(salt, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Las lagunas de un mapa de ese tamaño, por celda (se calculan una vez) */
const maps = new Map<string, (Pond | null)[]>()
function pondsOf(world: World): (Pond | null)[] | null {
  if (!('ponds' in MAPS[world.map])) return null
  const key = `${world.map}:${world.worldWidth}:${world.worldHeight}`
  const known = maps.get(key)
  if (known) return known
  const { worldWidth: W, worldHeight: H } = world
  const columns = Math.ceil(W / CELL.width)
  const list: (Pond | null)[] = []
  for (let j = 0; j < Math.ceil(H / CELL.height); j++) {
    for (let i = 0; i < columns; i++) {
      const index = Math.floor(hash(i, j, 2) * POND_SHAPES.length)
      const shape = POND_SHAPES[index]
      const mirror = hash(i, j, 3) < 0.5
      const left = i * CELL.width + GAP + hash(i, j, 4) * (CELL.width - GAP * 2 - shape.w)
      const top = j * CELL.height + GAP + hash(i, j, 5) * (CELL.height - GAP * 2 - shape.h)
      const x = left + (mirror ? shape.w - shape.cx : shape.cx)
      const y = top + shape.cy
      const out = left < EDGE || top < EDGE || left + shape.w > W - EDGE || top + shape.h > H - EDGE
      const start = Math.abs(x - W / 2) < START.x && Math.abs(y - H / 2) < START.y
      list.push(hash(i, j, 1) >= CHANCE || out || start ? null : { x, y, shape: index, mirror })
    }
  }
  if (maps.size > 8) maps.clear()
  maps.set(key, list)
  return list
}

/** La laguna de la celda de ese punto, si hay */
function pondAt(world: World, x: number, y: number): Pond | null {
  const list = pondsOf(world)
  if (!list || x < 0 || y < 0 || x >= world.worldWidth) return null
  return list[Math.floor(y / CELL.height) * Math.ceil(world.worldWidth / CELL.width) + Math.floor(x / CELL.width)] ?? null
}

/** Las que asoman en ese rectángulo del mapa */
export function pondsIn(world: World, x: number, y: number, width: number, height: number): Pond[] {
  const list = pondsOf(world)
  if (!list) return []
  return list.filter((p): p is Pond => {
    if (!p) return false
    const { left, top, w, h } = pondBox(p)
    return left < x + width && left + w > x && top < y + height && top + h > y
  })
}

/** Dónde va su dibujo */
export function pondBox(p: Pond): { left: number; top: number; w: number; h: number } {
  const s = POND_SHAPES[p.shape]
  return { left: p.x - (p.mirror ? s.w - s.cx : s.cx), top: p.y - s.cy, w: s.w, h: s.h }
}

/** Hasta dónde llega el agua desde el centro hacia ese ángulo */
export function shoreOf(p: Pond, angle: number): number {
  const { r } = POND_SHAPES[p.shape]
  const n = r.length
  const turn = Math.PI * 2
  const at = ((((p.mirror ? Math.PI - angle : angle) % turn) + turn) % turn) / turn * n
  const i = Math.floor(at) % n
  const k = at - Math.floor(at)
  return r[i] * (1 - k) + r[(i + 1) % n] * k
}

/** ¿Está arriba de un muelle o del bote? */
export function onDock(world: World, x: number, y: number): boolean {
  const p = pondAt(world, x, y)
  if (!p || !DOCKS[p.shape].length) return false
  const { left, top, w } = pondBox(p)
  const px = p.mirror ? w - (x - left) : x - left
  const py = y - top
  return DOCKS[p.shape].some((dock) => {
    let inside = false
    for (let i = 0, j = dock.length - 1; i < dock.length; j = i++) {
      const [ax, ay] = dock[i]
      const [bx, by] = dock[j]
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside
    }
    return inside
  })
}

/** Cuánto se hunde alguien parado ahí: 0 en tierra o arriba de un muelle, 1 a `deep` píxeles de la orilla o más */
export function depthAt(world: World, x: number, y: number, deep: number): number {
  const p = pondAt(world, x, y)
  if (!p) return 0
  const dx = x - p.x
  const dy = y - p.y
  const d = Math.sqrt(dx * dx + dy * dy)
  return d >= 370 || onDock(world, x, y) ? 0 : Math.max(0, Math.min(1, (shoreOf(p, Math.atan2(dy, dx)) - d) / deep))
}

/** ¿Ese punto es agua? `pad`: contando también esta franja de orilla (o, en negativo, solo de ahí para adentro) */
export function inWater(world: World, x: number, y: number, pad = 0): boolean {
  const p = pondAt(world, x, y)
  if (!p) return false
  const dx = x - p.x
  const dy = y - p.y
  const d = Math.sqrt(dx * dx + dy * dy)
  // (ninguna llega más lejos que esto: se evita la cuenta del ángulo)
  return d < 370 + pad && d < shoreOf(p, Math.atan2(dy, dx)) + pad
}

/**
 * Saca del agua un punto: lo deja en la orilla más cercana, a `pad` del agua. Con `toward`, además lo corre por la orilla hacia
 * ese punto, `move` píxeles como mucho (así los que persiguen a alguien rodean la laguna en vez de quedarse trabados).
 */
export function ashore<T extends { x: number; y: number }>(world: World, at: T, feet: number, pad: number, toward?: { x: number; y: number }, move = 0, side = 1): boolean {
  const p = pondAt(world, at.x, at.y + feet)
  if (!p) return false
  const dx = at.x - p.x
  const dy = at.y + feet - p.y
  const d = Math.sqrt(dx * dx + dy * dy)
  if (d > 370 + pad) return false
  let angle = Math.atan2(dy, dx)
  if (d >= shoreOf(p, angle) + pad) return false
  if (toward && move > 0) {
    let turn = Math.atan2(toward.y + feet - p.y, toward.x - p.x) - angle
    if (turn > Math.PI) turn -= Math.PI * 2
    else if (turn < -Math.PI) turn += Math.PI * 2
    // Justo del otro lado, cada uno elige por dónde dar la vuelta
    const way = Math.abs(turn) > 2.7 ? side : Math.sign(turn)
    angle += way * Math.min(Math.abs(turn), move / Math.max(120, d))
  }
  const r = shoreOf(p, angle) + pad
  at.x = p.x + Math.cos(angle) * r
  at.y = p.y + Math.sin(angle) * r - feet
  return true
}
