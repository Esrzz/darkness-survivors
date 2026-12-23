import type { MapId, MapLook } from './maps'
import { LAYOUTS, groupsIn } from './obstacles'
import { POND_SHAPES, pondBox, pondsIn } from './ponds'

// Dibujo del suelo de un mapa: el mosaico repetido y los adornos. Solo se dibuja lo que cae en la pantalla.
// El mosaico y cada adorno se escalan una sola vez al tamaño real de la pantalla y después se copian tal cual:
// reescalar el suelo en cada cuadro hunde la cantidad de cuadros por segundo.

export interface Ground {
  look: MapLook
  tile: HTMLImageElement
  atlas: HTMLImageElement
  /** Píxeles de pantalla por píxel de juego */
  dpr: number
  /** El mosaico y los adornos ya escalados; null mientras cargan las imágenes */
  scaledTile: HTMLCanvasElement | null
  /** Cada adorno ya escalado: derecho y espejado (si el mapa espeja) */
  scaledDecorations: { normal: HTMLCanvasElement; mirrored: HTMLCanvasElement | null }[] | null
  /** Con `noRepeat`: el orden mezclado de los adornos en la grilla (ver `drawGround`) */
  order: number[] | null
  /** Pedazo del suelo ya armado, y dónde empieza (ver `drawGround`) */
  cache?: { canvas: HTMLCanvasElement; x: number; y: number; size?: number }
  /** Alfombra del mapa (si tiene): la hoja y sus tres piezas ya escaladas (tramo vertical, acostado y cruce) */
  carpet: HTMLImageElement | null
  /** Llamas de los adornos del pedazo armado (candelabros y braseros del castillo): su resplandor lo dibuja render.ts */
  lights: { x: number; y: number; size: number; seed: number }[]
  scaledCarpet: HTMLCanvasElement[] | null
  /** Lagunas (si tiene): sus dibujos, ya escalados (derecho y espejado), y el mapa en el que están (lo pone render.ts) */
  ponds: HTMLImageElement[] | null
  scaledPonds: { normal: HTMLCanvasElement; mirrored: HTMLCanvasElement }[] | null
  /** Arbustos o rejas (si tiene): la hoja y cada pieza ya escalada (derecha y espejada) */
  walls: HTMLImageElement | null
  scaledWalls: { normal: HTMLCanvasElement; mirrored: HTMLCanvasElement }[] | null
  world: { map: MapId; worldWidth: number; worldHeight: number } | null
}

export function createGround(map: MapId, look: MapLook, dpr: number): Ground {
  const image = (src: string) => Object.assign(new Image(), { src })
  return { look, tile: image(look.ground), atlas: image(look.atlas), dpr, scaledTile: null, scaledDecorations: null, order: null, lights: [], carpet: look.carpet ? image(look.carpet.src) : null, scaledCarpet: null, ponds: look.ponds ? POND_SHAPES.map((s) => image(s.src)) : null, scaledPonds: null, walls: LAYOUTS[map] ? image(LAYOUTS[map]!.src) : null, scaledWalls: null, world: null }
}

function scaled(source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Los índices de 0 a n−1 mezclados, siempre igual (para que los parecidos no queden juntos en la grilla) */
function shuffledOrder(n: number): number[] {
  return Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(a, 7, 11) - hash(b, 7, 11))
}

/** Copia espejada de izquierda a derecha */
function mirrorOf(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = source.width
  canvas.height = source.height
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(source, 0, 0)
  return canvas
}

/** Número entre 0 y 1 que depende solo de la celda: así cada adorno queda siempre en el mismo lugar. */
function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Alfombras: caminos rectos que cruzan todo el mapa, uno cada `everyX` (verticales) y cada `everyY` (acostados), con un medallón donde se cruzan */
function drawCarpet(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): void {
  const { look, carpet, dpr } = ground
  const c = look.carpet
  if (!c || !carpet) return
  if (!ground.scaledCarpet && carpet.complete && carpet.naturalWidth) {
    ground.scaledCarpet = [0, 1, 2].map((i) => scaled(carpet, i * c.side, 0, c.side, c.side, c.width * dpr, c.width * dpr))
  }
  if (!ground.scaledCarpet) return
  const [vertical, flat, cross] = ground.scaledCarpet
  const size = vertical.width / dpr
  // En píxeles de pantalla enteros, como el resto del suelo
  const snap = (v: number) => Math.round(v * dpr) / dpr
  const firstX = Math.floor((x - size) / c.everyX)
  const firstY = Math.floor((y - size) / c.everyY)
  const columns: number[] = []
  const rows: number[] = []
  for (let i = firstX; i * c.everyX + c.everyX / 2 < x + width; i++) columns.push(snap(i * c.everyX + c.everyX / 2))
  for (let j = firstY; j * c.everyY + c.everyY / 2 < y + height; j++) rows.push(snap(j * c.everyY + c.everyY / 2))
  for (const top of rows) for (let k = Math.floor(x / size); k * size < x + width; k++) ctx.drawImage(flat, k * size, top, size, size)
  for (const left of columns) for (let k = Math.floor(y / size); k * size < y + height; k++) ctx.drawImage(vertical, left, k * size, size, size)
  for (const left of columns) for (const top of rows) ctx.drawImage(cross, left, top, size, size)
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

/** Las lagunas que asoman en ese pedazo (el muelle y el bote ya vienen en su dibujo, sobre la orilla); las devuelve para no pisarlas con adornos */
function drawPonds(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): Box[] {
  const { ponds, dpr, world } = ground
  if (!ponds || !world) return []
  if (!ground.scaledPonds && ponds.every((image) => image.complete && image.naturalWidth)) {
    ground.scaledPonds = ponds.map((image, i) => {
      const normal = scaled(image, 0, 0, image.naturalWidth, image.naturalHeight, POND_SHAPES[i].w * dpr, POND_SHAPES[i].h * dpr)
      return { normal, mirrored: mirrorOf(normal) }
    })
  }
  // Con margen: un adorno de afuera puede asomar sobre una laguna que todavía no se ve
  const list = pondsIn(world, x - 300, y - 300, width + 600, height + 600)
  if (ground.scaledPonds) {
    const snap = (v: number) => Math.round(v * dpr) / dpr
    for (const p of list) {
      const { left, top } = pondBox(p)
      const art = ground.scaledPonds[p.shape][p.mirror ? 'mirrored' : 'normal']
      ctx.drawImage(art, snap(left), snap(top), art.width / dpr, art.height / dpr)
    }
  }
  return list.map(pondBox)
}

/** Los arbustos o las rejas que asoman en ese pedazo; devuelve dónde están, igual que las lagunas */
function drawWalls(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): Box[] {
  const { walls, dpr, world } = ground
  const layout = world && LAYOUTS[world.map]
  if (!walls || !layout) return []
  if (!ground.scaledWalls && walls.complete && walls.naturalWidth) {
    ground.scaledWalls = layout.pieces.map(({ source: [sx, sy, sw, sh] }) => {
      const normal = scaled(walls, sx, sy, sw, sh, sw * layout.scale * dpr, sh * layout.scale * dpr)
      return { normal, mirrored: mirrorOf(normal) }
    })
  }
  const list = groupsIn(world, x - 300, y - 300, width + 600, height + 600)
  if (ground.scaledWalls) {
    const snap = (v: number) => Math.round(v * dpr) / dpr
    // Sombra suave al pie, para que se despeguen del suelo (las arboledas ya traen su pedazo de tierra)
    ctx.fillStyle = 'rgba(8, 12, 6, 0.2)'
    for (const g of list) {
      for (const w of layout.soil ? [] : g.walls) {
        const [lx, ly] = [w.x2 - w.x1, w.y2 - w.y1]
        ctx.beginPath()
        ctx.ellipse((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2 + w.r * 0.9, Math.hypot(lx, ly) / 2 + w.r * (Math.abs(ly) < 1 ? 1.2 : 0.35), w.r * 0.42, Math.atan(ly / lx), 0, Math.PI * 2)
        ctx.fill()
      }
      for (const a of g.art) {
        const art = ground.scaledWalls[a.piece][g.mirror ? 'mirrored' : 'normal']
        ctx.drawImage(art, snap(a.x), snap(a.y), art.width / dpr, art.height / dpr)
      }
    }
  }
  return list.flatMap((g) => g.art.map((a) => ({ left: a.x, top: a.y, w: a.w, h: a.h })))
}

type Box = ReturnType<typeof pondBox>
/** ¿El adorno pisaría el dibujo de una laguna o de un obstáculo? */
function overBox(box: Box, left: number, top: number, w: number, h: number): boolean {
  return left + w > box.left && left < box.left + box.w && top + h > box.top && top < box.top + box.h
}

/** Cuánto más grande que la pantalla es el suelo guardado, de cada lado */
const CACHE_MARGIN = 256

/**
 * Suelo ya armado de un pedazo del mapa (la pantalla y un margen): en cada cuadro se copia una sola vez y se vuelve a armar
 * recién cuando la cámara se sale. `x`, `y` son la esquina de la cámara; el contexto ya está en coordenadas del mapa.
 */
export function drawGround(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number, moving = false): void {
  const { dpr } = ground
  // Mientras no cargaron los dibujos se arma en cada cuadro
  if (!ground.scaledTile || !ground.scaledDecorations || (ground.carpet && !ground.scaledCarpet) || (ground.ponds && !ground.scaledPonds) || (ground.walls && !ground.scaledWalls)) {
    paintGround(ctx, ground, x, y, width, height)
    return
  }
  const w = Math.ceil((width + CACHE_MARGIN * 2) * dpr)
  const h = Math.ceil((height + CACHE_MARGIN * 2) * dpr)
  let cache = ground.cache
  if (!cache || cache.canvas.width !== w || cache.canvas.height !== h) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    cache = ground.cache = { canvas, x: Infinity, y: Infinity }
  }
  // (si cambió el tamaño del mapa, las lagunas y los obstáculos están en otro lado)
  const size = ground.world?.worldWidth
  if (cache.size !== size || Math.abs(x - CACHE_MARGIN - cache.x) > CACHE_MARGIN || Math.abs(y - CACHE_MARGIN - cache.y) > CACHE_MARGIN) {
    // En píxeles de pantalla enteros, así se copia sin suavizar
    cache.size = size
    cache.x = Math.round((x - CACHE_MARGIN) * dpr) / dpr
    cache.y = Math.round((y - CACHE_MARGIN) * dpr) / dpr
    const own = cache.canvas.getContext('2d', { alpha: false })!
    own.setTransform(dpr, 0, 0, dpr, -cache.x * dpr, -cache.y * dpr)
    paintGround(own, ground, cache.x, cache.y, w / dpr, h / dpr)
  }
  // En movimiento la cámara cae entre píxeles: se suaviza la copia para que el suelo se deslice en vez de saltar
  ctx.imageSmoothingEnabled = moving
  ctx.imageSmoothingQuality = 'low'
  ctx.drawImage(cache.canvas, cache.x, cache.y, w / dpr, h / dpr)
  ctx.imageSmoothingEnabled = true
}

function paintGround(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): void {
  const { look, tile, atlas, dpr } = ground
  if (!ground.scaledTile && tile.complete && tile.naturalWidth) {
    ground.scaledTile = scaled(tile, 0, 0, tile.naturalWidth, tile.naturalHeight, look.tile * dpr, look.tile * dpr)
  }
  // Todo se copia al mismo tamaño y en píxeles enteros: no hace falta suavizar
  ctx.imageSmoothingEnabled = false
  const ready = ground.scaledTile
  if (ready) {
    const size = ready.width / dpr
    for (let tx = Math.floor(x / size) * size; tx < x + width; tx += size) {
      for (let ty = Math.floor(y / size) * size; ty < y + height; ty += size) ctx.drawImage(ready, tx, ty, size, size)
    }
  } else {
    ctx.fillStyle = look.color
    ctx.fillRect(x, y, width, height)
  }
  drawCarpet(ctx, ground, x, y, width, height)
  const taken = [...drawPonds(ctx, ground, x, y, width, height), ...drawWalls(ctx, ground, x, y, width, height)]
  if (!ground.scaledDecorations && atlas.complete && atlas.naturalWidth) {
    ground.scaledDecorations = look.decorations.map(({ source: [sx, sy, sw, sh], size = 1, light }) => {
      const normal = scaled(atlas, sx, sy, sw, sh, sw * look.scale * size * dpr, sh * look.scale * size * dpr)
      // Apagados con el color del suelo; los que dan luz, no
      const ink = look.dim && !light ? normal.getContext('2d') : null
      if (ink) {
        ink.globalCompositeOperation = 'source-atop'
        ink.globalAlpha = look.dim!
        ink.fillStyle = look.color
        ink.fillRect(0, 0, normal.width, normal.height)
      }
      return { normal, mirrored: look.mirror ? mirrorOf(normal) : null }
    })
  }
  const sprites = ground.scaledDecorations
  if (!sprites) {
    ctx.imageSmoothingEnabled = true
    return
  }

  const { cell, density, decorations } = look
  ground.lights = []
  const total = decorations.reduce((sum, item) => sum + item.weight, 0)
  /** Adorno de la celda según el azar `salt` (por peso); -1 si la celda queda vacía */
  const pickWith = (i: number, j: number, salt: number) => {
    let pick = hash(i, j, salt) * total
    return Math.max(0, decorations.findIndex((candidate) => (pick -= candidate.weight) < 0))
  }
    /**
   * Con `noRepeat` no se tira al azar cuál toca: se reparten en una grilla fija, (i + paso·j) en el orden mezclado de la
   * lista, así cada dibujo vuelve a aparecer recién a unas cuatro celdas (casi una pantalla). Todos salen lo mismo (los
   * pesos no cuentan); qué celdas tienen adorno y dónde va dentro de la celda sigue siendo al azar.
   */
  const choose = (i: number, j: number): number => {
    if (hash(i, j, 1) >= density) return -1
    if (!look.noRepeat) return pickWith(i, j, 2)
    const order = (ground.order ??= shuffledOrder(decorations.length))
    const n = order.length
    const step = Math.max(1, Math.round(Math.sqrt(n)))
    return order[(((i + step * j) % n) + n) % n]
  }
  // Una celda de más a cada lado: un adorno puede asomar desde la de al lado
  for (let i = Math.floor(x / cell) - 1; i <= Math.floor((x + width) / cell) + 1; i++) {
    for (let j = Math.floor(y / cell) - 1; j <= Math.floor((y + height) / cell) + 1; j++) {
      const index = choose(i, j)
      if (index < 0) continue
      const { normal, mirrored } = sprites[index]
      const sprite = mirrored && hash(i, j, 9) < 0.5 ? mirrored : normal
      const w = sprite.width / dpr
      const h = sprite.height / dpr
      // En píxeles de pantalla enteros, para que se copie sin suavizado
      const left = Math.round((i * cell + hash(i, j, 3) * (cell - w)) * dpr) / dpr
      const top = Math.round((j * cell + hash(i, j, 4) * (cell - h)) * dpr) / dpr
      if (onCarpet(look, left, top, w, h) || taken.some((box) => overBox(box, left, top, w, h))) continue
      ctx.drawImage(sprite, left, top, w, h)
      const light = decorations[index].light
      if (light) ground.lights.push({ x: left + w * (sprite === mirrored ? 1 - (light.x ?? 0.5) : light.x ?? 0.5), y: top + h * light.y, size: light.size, seed: hash(i, j, 12) * 100 })
    }
  }
  ctx.imageSmoothingEnabled = true
}
