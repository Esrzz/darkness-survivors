// Dónde va cada adorno del suelo: sale siempre en el mismo lugar (de la celda del mapa, sin azar de la partida). Lo usan el
// dibujo del suelo (ground.ts) y, para los que cierran el paso, obstacles.ts.
import type { MapLook } from './maps'

export type Box = { left: number; top: number; w: number; h: number }
/** Un adorno en su lugar: cuál es, dónde va su dibujo y si va espejado */
export interface Placed extends Box {
  index: number
  mirror: boolean
}

/** Número entre 0 y 1 que depende solo de la celda: así cada adorno queda siempre en el mismo lugar. */
export function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Los índices de 0 a n−1 mezclados, siempre igual (para que los parecidos no queden juntos en la grilla) */
const orders = new Map<number, number[]>()
function orderOf(n: number): number[] {
  let order = orders.get(n)
  if (!order) orders.set(n, (order = Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(a, 7, 11) - hash(b, 7, 11))))
  return order
}

/** ¿El adorno pisaría una alfombra? (ahí no se ponen) */
function onCarpet(look: MapLook, left: number, top: number, w: number, h: number): boolean {
  const c = look.carpet
  if (!c) return false
  const hits = (from: number, length: number, every: number) => {
    const at = Math.round((from + length / 2 - (every + c.width) / 2) / every) * every + every / 2
    return from + length > at && from < at + c.width
  }
  return hits(left, w, c.everyX) || hits(top, h, c.everyY)
}

/** Adorno de la celda según su azar; -1 si queda vacía */
function choose(look: MapLook, i: number, j: number): number {
  const { decorations, density } = look
  if (hash(i, j, 1) >= density) return -1
  if (!look.noRepeat) {
    let pick = hash(i, j, 2) * decorations.reduce((sum, item) => sum + item.weight, 0)
    return Math.max(0, decorations.findIndex((candidate) => (pick -= candidate.weight) < 0))
  }
  // Con `noRepeat` no se tira al azar cuál toca: se reparten en una grilla fija, (i + paso·j) en el orden mezclado de la lista,
  // así cada dibujo vuelve a aparecer recién a unas cuatro celdas (casi una pantalla). Todos salen lo mismo (los pesos no
  // cuentan); qué celdas tienen adorno y dónde va dentro de la celda sigue siendo al azar.
  const order = orderOf(decorations.length)
  const n = order.length
  const step = Math.max(1, Math.round(Math.sqrt(n)))
  return order[(((i + step * j) % n) + n) % n]
}

/** Los que cierran el paso van más lejos de lo demás (siempre tiene que quedar por dónde pasar), del borde del mapa y del centro, donde se empieza */
const ROOM = 45
/** Y, para que entre dos vecinos siempre se pase, del borde de su celda */
const INSET = 22
const EDGE = 260
const START = 220

/** El adorno de una celda, o null si no lleva. `taken`: los dibujos de las lagunas y los obstáculos de alrededor, que no se pisan */
export function decorAt(look: MapLook, world: { worldWidth: number; worldHeight: number } | null, i: number, j: number, taken: (at: Box) => readonly Box[]): Placed | null {
  const index = choose(look, i, j)
  if (index < 0) return null
  const { source, size = 1, solid } = look.decorations[index]
  const w = source[2] * look.scale * size
  const h = source[3] * look.scale * size
  const inset = solid ? INSET : 0
  const left = i * look.cell + inset + hash(i, j, 3) * (look.cell - w - inset * 2)
  const top = j * look.cell + inset + hash(i, j, 4) * (look.cell - h - inset * 2)
  if (onCarpet(look, left, top, w, h)) return null
  if (solid && world) {
    const { worldWidth: W, worldHeight: H } = world
    if (left < EDGE || top < EDGE || left + w > W - EDGE || top + h > H - EDGE) return null
    if (Math.hypot(left + w / 2 - W / 2, top + h / 2 - H / 2) < START) return null
  }
  const room = solid ? ROOM : 0
  const at = { left, top, w, h }
  if (taken(at).some((box) => left + w + room > box.left && left - room < box.left + box.w && top + h + room > box.top && top - room < box.top + box.h)) return null
  return { ...at, index, mirror: !!look.mirror && hash(i, j, 9) < 0.5 }
}
