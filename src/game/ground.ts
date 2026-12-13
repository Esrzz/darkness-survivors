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
  scaledDecorations: HTMLCanvasElement[] | null
}

export function createGround(look: MapLook, dpr: number): Ground {
  const image = (src: string) => Object.assign(new Image(), { src })
  return { look, tile: image(look.ground), atlas: image(look.atlas), dpr, scaledTile: null, scaledDecorations: null }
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
    ground.scaledDecorations = look.decorations.map(({ source: [sx, sy, sw, sh] }) => scaled(atlas, sx, sy, sw, sh, sw * look.scale * dpr, sh * look.scale * dpr))
  }
  const sprites = ground.scaledDecorations
  if (!sprites) {
    ctx.imageSmoothingEnabled = true
    return
  }

  const { cell, density, decorations } = look
  const total = decorations.reduce((sum, item) => sum + item.weight, 0)
  // Una celda de más a cada lado: un adorno puede asomar desde la de al lado
  for (let i = Math.floor(x / cell) - 1; i <= Math.floor((x + width) / cell) + 1; i++) {
    for (let j = Math.floor(y / cell) - 1; j <= Math.floor((y + height) / cell) + 1; j++) {
      if (hash(i, j, 1) >= density) continue
      let pick = hash(i, j, 2) * total
      const index = Math.max(0, decorations.findIndex((candidate) => (pick -= candidate.weight) < 0))
      const sprite = sprites[index]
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
