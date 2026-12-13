import type { MapLook } from './maps'

// Dibujo del suelo de un mapa: el mosaico repetido y los adornos. Solo se dibuja lo que cae en la pantalla.

export interface Ground {
  look: MapLook
  tile: HTMLImageElement
  atlas: HTMLImageElement
  pattern: CanvasPattern | null
}

export function createGround(look: MapLook): Ground {
  const image = (src: string) => Object.assign(new Image(), { src })
  return { look, tile: image(look.ground), atlas: image(look.atlas), pattern: null }
}

/** Número entre 0 y 1 que depende solo de la celda: así cada adorno queda siempre en el mismo lugar. */
function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** `x`, `y` son la esquina de la cámara; el contexto ya está en coordenadas del mapa. */
export function drawGround(ctx: CanvasRenderingContext2D, ground: Ground, x: number, y: number, width: number, height: number): void {
  const { look, tile, atlas } = ground
  if (!ground.pattern && tile.complete && tile.naturalWidth) {
    ground.pattern = ctx.createPattern(tile, 'repeat')
    ground.pattern?.setTransform(new DOMMatrix().scale(look.tile / tile.naturalWidth))
  }
  ctx.fillStyle = ground.pattern ?? look.color
  ctx.fillRect(x, y, width, height)
  if (!atlas.complete || !atlas.naturalWidth) return

  const { cell, density, decorations, scale } = look
  const total = decorations.reduce((sum, item) => sum + item.weight, 0)
  // Una celda de más a cada lado: un adorno puede asomar desde la de al lado
  for (let i = Math.floor(x / cell) - 1; i <= Math.floor((x + width) / cell) + 1; i++) {
    for (let j = Math.floor(y / cell) - 1; j <= Math.floor((y + height) / cell) + 1; j++) {
      if (hash(i, j, 1) >= density) continue
      let pick = hash(i, j, 2) * total
      const item = decorations.find((candidate) => (pick -= candidate.weight) < 0) ?? decorations[0]
      const [sx, sy, sw, sh] = item.source
      const w = sw * scale
      const h = sh * scale
      const left = i * cell + hash(i, j, 3) * (cell - w)
      const top = j * cell + hash(i, j, 4) * (cell - h)
      ctx.drawImage(atlas, sx, sy, sw, sh, left, top, w, h)
    }
  }
}
