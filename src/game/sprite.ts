import { COLORS, type PlayerColor } from '../lib/color'

// Hoja del jugador: public/game/player.png es una fila de cuadros mirando a la derecha (quieto y después la
// caminata) y player-cloth.png marca, en los mismos lugares, qué píxeles son capa o bufanda.

export const WALK_FRAMES = 10
/** Tamaño de un cuadro dentro de la hoja */
export const FRAME_WIDTH = 156
export const FRAME_HEIGHT = 216

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })
}

function channel(n: number, h: number, s: number, v: number): number {
  const k = (n + h / 60) % 6
  return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
}

/** Reemplaza el color de la tela conservando sus luces y sombras (el brillo de cada píxel). */
function tint(pixels: Uint8ClampedArray, cloth: Uint8ClampedArray, { h, s, v }: NonNullable<PlayerColor['tint']>) {
  for (let i = 0; i < pixels.length; i += 4) {
    const cover = cloth[i + 3] / 255
    if (!cover) continue
    const value = Math.min(255, Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) * v)
    const rgb = [channel(5, h, s, value), channel(3, h, s, value), channel(1, h, s, value)]
    for (let c = 0; c < 3; c++) pixels[i + c] += (rgb[c] - pixels[i + c]) * cover
  }
}

/** La hoja completa con la capa y la bufanda del color pedido. */
export async function loadPlayerSheet(colorId: string): Promise<HTMLCanvasElement> {
  const [base, cloth] = await Promise.all([loadImage('/game/player.png'), loadImage('/game/player-cloth.png')])
  const canvas = document.createElement('canvas')
  canvas.width = base.naturalWidth
  canvas.height = base.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const color = COLORS.find((c) => c.id === colorId)?.tint
  if (color) {
    ctx.drawImage(cloth, 0, 0)
    const mask = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(base, 0, 0)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    tint(image.data, mask, color)
    ctx.putImageData(image, 0, 0)
  } else ctx.drawImage(base, 0, 0)
  return canvas
}
