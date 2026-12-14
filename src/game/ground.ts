import type { MapLook } from './maps'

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
}

export function createGround(look: MapLook, dpr: number): Ground {
  const image = (src: string) => Object.assign(new Image(), { src })
  return { look, tile: image(look.ground), atlas: image(look.atlas), dpr, scaledTile: null, scaledDecorations: null, order: null }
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

/** `x`, `y` son la esquina de la cámara; el contexto ya está en coordenadas del mapa. */
export function drawGround(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): void {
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
  if (!ground.scaledDecorations && atlas.complete && atlas.naturalWidth) {
    ground.scaledDecorations = look.decorations.map(({ source: [sx, sy, sw, sh], size = 1 }) => {
      const normal = scaled(atlas, sx, sy, sw, sh, sw * look.scale * size * dpr, sh * look.scale * size * dpr)
      return { normal, mirrored: look.mirror ? mirrorOf(normal) : null }
    })
  }
  const sprites = ground.scaledDecorations
  if (!sprites) {
    ctx.imageSmoothingEnabled = true
    return
  }

  const { cell, density, decorations } = look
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
      ctx.drawImage(sprite, left, top, w, h)
    }
  }
  ctx.imageSmoothingEnabled = true
}
