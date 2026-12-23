import { SIGILO, type Sigil } from './weapons'

// Dibujo del Sigilo sagrado: el círculo en el suelo, algo transparente, que aparece creciendo, late, gira despacio y
// suelta chispas. El círculo se escala una sola vez por tamaño (hacerlo en cada cuadro es caro).

/** Por dibujo (el dorado del Sigilo, el rosa del Juramento eterno), los tamaños ya escalados */
const caches = new WeakMap<HTMLImageElement, Map<number, HTMLCanvasElement>>()
/**
 * Lado máximo del círculo escalado (en píxeles reales): más grande se estira al dibujar. Sin tope, con mucha área (Aaron
 * a nivel alto, la Biblia) cada nivel armaba un canvas nuevo de miles de píxeles y la memoria y los cuadros se caían.
 */
const MAX_SIZE = 1024
/** Tamaños que se guardan a la vez (el sigilo cambia de tamaño al subir de nivel: los viejos se descartan) */
const KEEP = 2

function scaledCircle(image: HTMLImageElement, wanted: number): HTMLCanvasElement {
  const size = Math.max(8, Math.min(MAX_SIZE, wanted))
  let cache = caches.get(image)
  if (!cache) caches.set(image, (cache = new Map()))
  let canvas = cache.get(size)
  if (canvas) {
    // Al final de la lista: es el más reciente
    cache.delete(size)
    cache.set(size, canvas)
    return canvas
  }
  canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, size, size)
  cache.set(size, canvas)
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!)
  return canvas
}

const SPARKS = 10

/** `x`, `y` son el centro del jugador. */
export function drawSigil(ctx: CanvasRenderingContext2D, image: HTMLImageElement, sigil: Sigil, x: number, y: number, clock: number, dpr: number, alpha = 1): void {
  if (!image.complete || !image.naturalWidth) return
  const left = SIGILO.duration - (clock - sigil.at)
  if (clock < sigil.at || left <= 0) return
  const age = clock - (sigil.since ?? sigil.at)
  const fade = alpha * Math.min(1, age / 0.2, sigil.steady ? 1 : left / 0.5)
  const grow = 0.6 + 0.4 * Math.min(1, age / 0.3)
  const pulse = 0.5 + 0.5 * Math.sin(age * Math.PI * 2)
  const circle = scaledCircle(image, Math.round(sigil.radius * 2 * dpr))
  const radius = sigil.radius * grow

  ctx.save()
  ctx.translate(x, y + SIGILO.offsetY)
  ctx.save()
  ctx.scale(1, SIGILO.squash)
  ctx.rotate(age * 0.35)
  ctx.globalAlpha = fade * (0.7 + 0.2 * pulse)
  ctx.drawImage(circle, -radius, -radius, radius * 2, radius * 2)
  ctx.restore()

  // Chispas que suben desde adentro del círculo
  ctx.fillStyle = '#ffe9a8'
  for (let i = 0; i < SPARKS; i++) {
    const life = (age * 0.9 + i / SPARKS) % 1
    const angle = i * 2.4
    const far = radius * (0.3 + 0.65 * ((i * 0.618) % 1))
    ctx.globalAlpha = fade * (1 - life) * 0.8
    const size = 3.5 * (1 - life) + 1
    ctx.fillRect(Math.cos(angle) * far - size / 2, Math.sin(angle) * far * SIGILO.squash - life * 26, size, size * 1.6)
  }
  ctx.restore()
}
