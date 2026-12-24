// Lo que cierra el paso en cada mapa: los arbustos de las Llanuras, las rejas del cementerio, las arboledas del Bosque, los adornos
// que no se atraviesan (los que tienen `solid` en maps.ts: piedras, tumbas, estatuas, altares, troncos…) y las lagunas del Pantano (ver ponds.ts). Como las lagunas, salen siempre en el mismo lugar (de la celda del mapa y su tamaño, sin azar de la partida), así
// que no viajan en red: cada pantalla los calcula igual. Los fantasmas y los cuervos les pasan por encima, igual que los ataques.
import { decorAt } from './decor'
import { MAPS, type MapId, type MapLook } from './maps'
import { outlineOf, pushOut, within, type Footing, type Outline, type Points } from './outline'
import { ashore as ashorePond, inWater, pondBox, pondsIn } from './ponds'

/** Una pieza dibujada: su recorte en la hoja y, ya en píxeles de juego desde su esquina, la línea que no se cruza y su grosor */
interface Piece {
  source: readonly [number, number, number, number]
  line: readonly [number, number, number, number]
  r: number
  /** Si lo tiene, lo que cierra el paso no es la línea sino su contorno; y a quien pasa por atrás lo tapa el dibujo */
  foot?: Footing
}
/** Un obstáculo: piezas pegadas o amontonadas (pieza, x, y), de atrás hacia adelante. Entre uno y otro siempre queda lugar para pasar */
type Row = readonly (readonly [piece: number, x: number, y: number])[]
interface Layout {
  src: string
  /** Tamaño de las piezas respecto de la hoja */
  scale: number
  /** El mapa se parte en celdas de este tamaño y cada una tiene como mucho un grupo, con esta probabilidad */
  cell: { width: number; height: number }
  chance: number
  pieces: readonly Piece[]
  groups: readonly { w: number; h: number; rows: readonly Row[] }[]
  /** Su color en los minimapas */
  ink: string
  /** El dibujo ya trae la tierra al pie: va sin sombra */
  soil?: boolean
}

export const LAYOUTS: Partial<Record<MapId, Layout>> = {
  // Setos largos, matas redondas, con rocas, zarzas y setos que se van hacia el fondo
  pradera: {
    src: '/game/maps/1/arbustos.webp',
    scale: 0.48,
    cell: { width: 1000, height: 780 },
    chance: 0.78,
    ink: 'rgba(120, 165, 80, 0.75)',
    pieces: [
      { source: [0, 0, 868, 211], line: [48, 53, 368, 53], r: 40 },
      { source: [0, 215, 858, 203], line: [48, 52, 362, 52], r: 38 },
      { source: [0, 422, 222, 200], line: [48, 50, 58, 50], r: 41 },
      { source: [226, 422, 230, 179], line: [44, 45, 66, 45], r: 37 },
      { source: [460, 422, 208, 186], line: [46, 48, 54, 48], r: 36 },
      { source: [672, 422, 183, 240], line: [30, 78, 60, 36], r: 34 },
    ],
    groups: [
      { w: 690, h: 175, rows: [[[0, 0, 0]], [[2, 580, 75]]] },
      { w: 612, h: 445, rows: [[[1, 200, 0]], [[5, 37, 270], [5, 0, 330]], [[3, 470, 300]]] },
      { w: 760, h: 385, rows: [[[0, 0, 0]], [[1, 345, 285]]] },
      { w: 660, h: 390, rows: [[[2, 0, 70]], [[4, 270, 0]], [[3, 240, 290]], [[2, 545, 220]]] },
      { w: 760, h: 370, rows: [[[5, 74, 135], [5, 37, 195], [5, 0, 255]], [[1, 345, 0]], [[4, 600, 270]]] },
    ],
  },
  // Rejas de cementerio: enteras, vencidas, con portón y las que se van hacia el fondo. Las parcelas tienen las esquinas abiertas
  teodelina: {
    src: '/game/maps/2/vallas.webp',
    scale: 0.46,
    cell: { width: 1160, height: 860 },
    chance: 0.8,
    ink: 'rgba(160, 165, 185, 0.8)',
    pieces: [
      { source: [0, 0, 597, 155], line: [28, 37, 247, 37], r: 29 },
      { source: [0, 159, 596, 174], line: [28, 46, 246, 46], r: 29 },
      { source: [600, 159, 280, 177], line: [28, 47, 101, 47], r: 29 },
      { source: [0, 340, 150, 222], line: [13, 72, 56, 32], r: 28 },
    ],
    groups: [
      { w: 975, h: 620, rows: [[[0, 150, 9], [0, 401, 9], [1, 652, 0]], [[3, 44, 280], [3, 0, 320]], [[3, 906, 260], [3, 862, 300]], [[0, 230, 539], [2, 481, 529]]] },
      { w: 830, h: 360, rows: [[[0, 0, 10], [2, 251, 0], [0, 356, 10]], [[3, 761, 170], [3, 717, 210], [3, 673, 250]]] },
      { w: 915, h: 500, rows: [[[1, 0, 0]], [[3, 508, 215], [3, 464, 255], [3, 420, 295]], [[0, 640, 420]]] },
      { w: 780, h: 350, rows: [[[0, 0, 0], [0, 251, 0]], [[1, 250, 260], [0, 501, 269]]] },
      { w: 700, h: 420, rows: [[[2, 0, 0]], [[0, 300, 9], [2, 551, 0]], [[1, 90, 330]]] },
    ],
  },
  // Pedazos de bosque: anchos, de pinos secos y redondos; amontonados forman bosques grandes, con caminos y claros entre medio
  bosque: {
    src: '/game/maps/4/arboledas.webp',
    scale: 0.56,
    cell: { width: 1240, height: 900 },
    chance: 0.85,
    ink: 'rgba(95, 150, 115, 0.75)',
    soil: true,
    pieces: [
      {
        source: [0, 0, 975, 303], line: [85, 86, 461, 86], r: 84,
        foot: {
          back: [[45, 160], [90, 120], [170, 105], [800, 105], [890, 120], [930, 160]],
          front: [[45, 232], [75, 250], [135, 254], [175, 272], [205, 288], [265, 288], [300, 268], [370, 278], [400, 288], [440, 282], [480, 262], [545, 266], [590, 290], [640, 286], [680, 268], [735, 274], [775, 292], [815, 286], [850, 262], [905, 250], [930, 228]],
        },
      },
      {
        source: [0, 307, 949, 323], line: [90, 93, 441, 93], r: 88,
        foot: {
          back: [[35, 185], [80, 150], [130, 135], [830, 135], [890, 150], [930, 185]],
          front: [[35, 245], [60, 262], [110, 274], [160, 290], [200, 298], [255, 292], [300, 284], [350, 292], [372, 312], [395, 320], [430, 312], [500, 290], [550, 278], [590, 296], [650, 294], [700, 294], [722, 306], [760, 300], [820, 288], [860, 276], [905, 262], [930, 240]],
        },
      },
      {
        source: [0, 634, 474, 302], line: [85, 86, 180, 86], r: 84,
        foot: {
          back: [[40, 160], [80, 120], [130, 105], [350, 105], [395, 120], [432, 160]],
          front: [[40, 228], [70, 246], [115, 256], [140, 272], [175, 288], [215, 280], [250, 268], [290, 284], [325, 290], [360, 270], [400, 254], [432, 228]],
        },
      },
      {
        source: [478, 634, 468, 302], line: [85, 86, 177, 86], r: 84,
        foot: {
          back: [[38, 175], [75, 125], [130, 108], [360, 108], [405, 125], [428, 165]],
          front: [[38, 250], [75, 262], [125, 264], [150, 276], [200, 276], [235, 262], [275, 268], [300, 284], [345, 284], [375, 272], [410, 264], [428, 240]],
        },
      },
    ],
    groups: [
      { w: 1045, h: 701, rows: [[[2, 140, 0], [0, 0, 82], [3, 142, 165]], [[2, 780, 40]], [[1, 500, 520]]] },
      { w: 1027, h: 190, rows: [[[1, 0, 0], [0, 481, 7]]] },
      { w: 1025, h: 601, rows: [[[0, 0, 0]], [[2, 760, 90]], [[1, 250, 420]]] },
      { w: 1082, h: 670, rows: [[[2, 0, 0], [3, 170, 90], [2, 340, 180]], [[3, 820, 330]], [[0, 0, 500]]] },
      { w: 1095, h: 741, rows: [[[0, 280, 0]], [[2, 0, 290]], [[3, 830, 290]], [[1, 270, 560]]] },
    ],
  },
}

/** Lo que cierra el paso: una franja de `r` de cada lado de la línea */
export interface Wall {
  x1: number
  y1: number
  x2: number
  y2: number
  r: number
}
/** Los obstáculos de una celda, y sus dibujos, de atrás hacia adelante */
export interface Group {
  left: number
  top: number
  w: number
  h: number
  walls: Wall[]
  /** Los que van con su contorno en vez de una franja */
  outlines: Outline[]
  art: { piece: number; x: number; y: number; w: number; h: number }[]
  mirror: boolean
}

type World = { map: MapId; worldWidth: number; worldHeight: number }

/** Aire hasta el borde de la celda (así siempre se puede pasar entre dos grupos), hasta el borde del mapa y donde se empieza */
const GAP = 60
const EDGE = 260
const START = { x: 260, y: 190 }

function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 23, 374761393) ^ Math.imul(y + 41, 668265263) ^ Math.imul(salt, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Un apoyo ubicado en el mapa: la esquina de su dibujo, el ancho del recorte y su tamaño */
function standing(foot: Footing, left: number, top: number, width: number, scale: number, mirror: boolean): Footing {
  const put = (line: Points): Points => {
    const list = line.map(([x, y]): [number, number] => [left + (mirror ? width - x : x) * scale, top + y * scale])
    return mirror ? list.reverse() : list
  }
  return { back: put(foot.back), front: put(foot.front) }
}

function place(layout: Layout, index: number, left: number, top: number, mirror: boolean): Group {
  const { w, h, rows } = layout.groups[index]
  const size = (piece: number) => ({ w: layout.pieces[piece].source[2] * layout.scale, h: layout.pieces[piece].source[3] * layout.scale })
  const across = (x: number) => (mirror ? left + w - x : left + x)
  const walls: Wall[] = []
  const outlines: Outline[] = []
  for (const row of rows) {
    const feet = row.flatMap(([piece, x, y]): Footing[] => {
      const { foot, source } = layout.pieces[piece]
      return foot ? [standing(foot, mirror ? left + w - x - source[2] * layout.scale : left + x, top + y, source[2], layout.scale, mirror)] : []
    })
    if (feet.length) {
      outlines.push(outlineOf(feet))
      continue
    }
    // De la primera pieza a la última: están en línea, así que el obstáculo entero es una sola franja
    const ends = row.flatMap(([piece, x, y]) => {
      const [x1, y1, x2, y2] = layout.pieces[piece].line
      return [{ x: x + x1, y: y + y1 }, { x: x + x2, y: y + y2 }]
    }).sort((a, b) => a.x - b.x)
    const [a, b] = [ends[0], ends[ends.length - 1]]
    walls.push({ x1: across(a.x), y1: top + a.y, x2: across(b.x), y2: top + b.y, r: Math.max(...row.map(([piece]) => layout.pieces[piece].r)) })
  }
  const art = rows.flat().map(([piece, x, y]) => {
    const s = size(piece)
    return { piece, x: mirror ? left + w - x - s.w : left + x, y: top + y, ...s }
  })
  return { left, top, w, h, walls, outlines, art, mirror }
}

/** Los obstáculos de un mapa de ese tamaño, por celda (se calculan una vez; `last`: el de la última consulta, que casi siempre es el mismo) */
const maps = new Map<string, (Group | null)[]>()
let last: { map: MapId; width: number; height: number; list: (Group | null)[] | null } | null = null
function groupsOf(world: World): (Group | null)[] | null {
  const { map, worldWidth: W, worldHeight: H } = world
  if (last && last.map === map && last.width === W && last.height === H) return last.list
  const layout = LAYOUTS[map]
  let list: (Group | null)[] | null = null
  if (layout) {
    const key = `${map}:${W}:${H}`
    list = maps.get(key) ?? null
    if (!list) {
      list = []
      const { cell, groups, chance } = layout
      let before = -1
      for (let j = 0; j < Math.ceil(H / cell.height); j++) {
        for (let i = 0; i < Math.ceil(W / cell.width); i++) {
          // Nunca dos iguales seguidos
          let index = Math.floor(hash(i, j, 2) * groups.length)
          if (index === before) index = (index + 1) % groups.length
          before = index
          const { w, h } = groups[index]
          const left = i * cell.width + GAP + hash(i, j, 4) * (cell.width - GAP * 2 - w)
          const top = j * cell.height + GAP + hash(i, j, 5) * (cell.height - GAP * 2 - h)
          const out = left < EDGE || top < EDGE || left + w > W - EDGE || top + h > H - EDGE
          const start = left < W / 2 + START.x && left + w > W / 2 - START.x && top < H / 2 + START.y && top + h > H / 2 - START.y
          list.push(hash(i, j, 1) >= chance || out || start ? null : place(layout, index, left, top, hash(i, j, 3) < 0.5))
        }
      }
      if (maps.size > 8) maps.clear()
      maps.set(key, list)
    }
  }
  last = { map, width: W, height: H, list }
  return list
}

/** Los que asoman en ese rectángulo del mapa */
export function groupsIn(world: World, x: number, y: number, width: number, height: number): Group[] {
  return (groupsOf(world) ?? []).filter((g): g is Group => !!g && g.left < x + width && g.left + g.w > x && g.top < y + height && g.top + g.h > y)
}

function groupAt(world: World, x: number, y: number): Group | null {
  const list = groupsOf(world)
  if (!list || x < 0 || y < 0 || x >= world.worldWidth) return null
  const { cell } = LAYOUTS[world.map]!
  return list[Math.floor(y / cell.height) * Math.ceil(world.worldWidth / cell.width) + Math.floor(x / cell.width)] ?? null
}

/** Una piedra grande de adorno: su contorno, y dónde va su dibujo */
export interface Rock {
  outline: Outline
  index: number
  mirror: boolean
  left: number
  top: number
  w: number
  h: number
}
/** Las piedras grandes de un mapa de ese tamaño, por celda de adornos */
const rockMaps = new Map<string, Map<number, Rock>>()
let lastRocks: { map: MapId; width: number; height: number; list: Map<number, Rock> } | null = null
const rockKey = (i: number, j: number): number => j * 4096 + i
function rocksOf(world: World): Map<number, Rock> {
  const { map, worldWidth: W, worldHeight: H } = world
  if (lastRocks && lastRocks.map === map && lastRocks.width === W && lastRocks.height === H) return lastRocks.list
  const key = `${map}:${W}:${H}`
  let list = rockMaps.get(key)
  if (!list) {
    list = new Map()
    const look: MapLook = MAPS[map]
    const taken = (at: { left: number; top: number; w: number; h: number }) => artIn(world, at.left - 60, at.top - 60, at.w + 120, at.h + 120)
    if (look.decorations.some((d) => d.solid)) {
      for (let j = 0; j * look.cell < H; j++) {
        for (let i = 0; i * look.cell < W; i++) {
          const at = decorAt(look, world, i, j, taken)
          const d = at && look.decorations[at.index]
          if (!d?.solid) continue
          list.set(rockKey(i, j), { ...at!, outline: outlineOf([standing(d.solid, at!.left, at!.top, d.source[2], look.scale * (d.size ?? 1), at!.mirror)]) })
        }
      }
    }
    if (rockMaps.size > 8) rockMaps.clear()
    rockMaps.set(key, list)
  }
  lastRocks = { map, width: W, height: H, list }
  return list
}
function rockAt(world: World, x: number, y: number): Rock | undefined {
  const { cell } = MAPS[world.map]
  return rocksOf(world).get(rockKey(Math.floor(x / cell), Math.floor(y / cell)))
}
/** Las que asoman en ese rectángulo del mapa */
export function rocksIn(world: World, x: number, y: number, width: number, height: number): Rock[] {
  const out: Rock[] = []
  for (const r of rocksOf(world).values()) if (r.left < x + width && r.left + r.w > x && r.top < y + height && r.top + r.h > y) out.push(r)
  return out
}

/** Los dibujos de las lagunas y los obstáculos que asoman en ese rectángulo: los adornos no los pisan */
export function artIn(world: World, x: number, y: number, width: number, height: number): { left: number; top: number; w: number; h: number }[] {
  return [...pondsIn(world, x, y, width, height).map(pondBox), ...groupsIn(world, x, y, width, height).flatMap((g) => g.art.map((a) => ({ left: a.x, top: a.y, w: a.w, h: a.h })))]
}

/** El punto de la línea más cercano: a qué altura (0 a 1) y a qué distancia */
function nearest(w: Wall, x: number, y: number): { k: number; dx: number; dy: number; d: number } {
  const lx = w.x2 - w.x1
  const ly = w.y2 - w.y1
  const k = Math.max(0, Math.min(1, ((x - w.x1) * lx + (y - w.y1) * ly) / (lx * lx + ly * ly)))
  const dx = x - w.x1 - lx * k
  const dy = y - w.y1 - ly * k
  return { k, dx, dy, d: Math.sqrt(dx * dx + dy * dy) }
}

/** ¿Ahí no se puede estar? `pad`: contando también esta franja alrededor */
export function blocked(world: World, x: number, y: number, pad = 0): boolean {
  const rock = rockAt(world, x, y)
  if (rock && within(rock.outline, x, y, pad)) return true
  if ('ponds' in MAPS[world.map]) return inWater(world, x, y, pad)
  const group = groupAt(world, x, y)
  if (!group) return false
  return group.walls.some((w) => nearest(w, x, y).d < w.r + pad) || group.outlines.some((o) => within(o, x, y, pad))
}

/** Hacia dónde seguir el borde (1 o −1 sobre la perpendicular de `n`) para llegar a `to` */
function wayRound(w: Wall, x: number, y: number, k: number, nx: number, ny: number, to: { x: number; y: number }, side: number): number {
  const long = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
  const ux = (w.x2 - w.x1) / long
  const uy = (w.y2 - w.y1) / long
  // Lo que se avanza a lo largo de la línea yendo por la perpendicular (−ny, nx)
  const along = -ny * ux + nx * uy
  const across = (px: number, py: number) => (px - w.x1) * -uy + (py - w.y1) * ux
  const here = across(x, y)
  const there = across(to.x, to.y)
  // Del mismo lado: derecho hacia él
  if (here * there > 0) return Math.sign(-ny * (to.x - x) + nx * (to.y - y)) || side
  // Del otro lado: por la punta que quede menos lejos (en la punta, sigue dando la vuelta)
  if (k <= 0) return along < 0 ? 1 : -1
  if (k >= 1) return along > 0 ? 1 : -1
  const via = (ex: number, ey: number) => Math.hypot(ex - x, ey - y) + Math.hypot(ex - to.x, ey - to.y)
  const gain = via(w.x1, w.y1) - via(w.x2, w.y2)
  const end = Math.abs(gain) < 30 ? side : Math.sign(gain)
  return end * along > 0 ? 1 : -1
}

/**
 * Saca un punto de donde no se puede estar: lo deja en el borde más cercano, a `pad`. Con `toward`, además lo corre por el borde
 * hacia ese punto, `move` píxeles como mucho (así los que persiguen a alguien rodean el obstáculo en vez de quedarse trabados).
 */
export function ashore<T extends { x: number; y: number }>(world: World, at: T, feet: number, pad: number, toward?: { x: number; y: number }, move = 0, side = 1): boolean {
  const rock = rockAt(world, at.x, at.y + feet)
  if (rock && pushOut(rock.outline, at, feet, pad, toward, move, side)) return true
  if ('ponds' in MAPS[world.map]) return ashorePond(world, at, feet, pad, toward, move, side)
  const group = groupAt(world, at.x, at.y + feet)
  if (!group) return false
  for (const o of group.outlines) if (pushOut(o, at, feet, pad, toward, move, side)) return true
  for (const w of group.walls) {
    let x = at.x
    let y = at.y + feet
    const reach = w.r + pad
    let { k, dx, dy, d } = nearest(w, x, y)
    if (d >= reach) continue
    if (d < 0.01) ({ dx, dy, d } = { dx: 0, dy: side, d: 1 })
    if (toward && move > 0) {
      const way = wayRound(w, x, y, k, dx / d, dy / d, { x: toward.x, y: toward.y + feet }, side)
      const tx = (-dy / d) * way
      const ty = (dx / d) * way
      // Ya dio un paso derecho hacia él: se descuenta lo que eso lo corrió por el borde (a favor o en contra), así avanza parejo
      const away = Math.hypot(toward.x - at.x, toward.y - at.y) || 1
      const step = move * (1 - (tx * (toward.x - at.x) + ty * (toward.y - at.y)) / away)
      x += tx * step
      y += ty * step
      ;({ k, dx, dy, d } = nearest(w, x, y))
      if (d < 0.01) ({ dx, dy, d } = { dx: 0, dy: side, d: 1 })
    }
    const push = Math.max(0, reach - d)
    at.x = x + (dx / d) * push
    at.y = y + (dy / d) * push - feet
    return true
  }
  return false
}
