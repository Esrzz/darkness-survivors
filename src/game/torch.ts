import { ANTORCHA, type Fire, type Flame, type Torch } from './weapons'

// Dibujo de la Antorcha: la antorcha girando en el aire y el fuego que deja en el suelo.
// La hoja del fuego (public/game/antorcha/fuego.png) tiene 13 cuadros de 320 × 320: 0-2 la antorcha clavándose y
// estallando (al tamaño de la antorcha en vuelo), 3-5 el fuego que se enciende, 6-9 el fuego (se repiten mientras dura)
// y 10-12 cómo se apaga. En todos, el fuego está centrado en x = 160 y su base en y = 292; a escala 1 mide 230 px de
// ancho (el alto ya viene achicado en la hoja). Se escala una sola vez por tamaño de fuego (hacerlo en cada cuadro es caro).

const CELL = 320
const CENTER_X = 160
const BASE_Y = 292
const FIRE_WIDTH = 230
const FRAMES = 13
const IMPACT_FRAMES = 6
const LOOP_FIRST = 6
const LOOP_FRAMES = 4
const FADE_FIRST = 10
const FADE_FRAMES = 3
const LOOP_FPS = 10
const FADE_TIME = 0.3
const GUTTER = 2
/** El fuego del suelo se dibuja algo transparente, para que se vea el mapa y los enemigos a través (la antorcha clavándose, entera) */
const FIRE_ALPHA = 0.4

/** Alto con que se dibuja la antorcha en vuelo */
const TORCH_HEIGHT = 46

/** Por hoja (el fuego de siempre, el violeta de la Senda del averno), los tamaños ya escalados */
const caches = new WeakMap<HTMLImageElement, Map<number, { canvas: HTMLCanvasElement; cell: number }>>()
/**
 * Lado máximo de cada cuadro escalado (en píxeles reales): un fuego más grande se estira al dibujar. Sin tope, con mucha
 * área cada nivel armaba una hoja nueva enorme y la memoria y los cuadros se caían. Se guardan pocos tamaños a la vez.
 */
const MAX_CELL = 512
const KEEP = 8
/** Los tamaños se redondean a estos píxeles, así dos fuegos casi iguales comparten hoja */
const CELL_STEP = 24
/** Los cuadros del estallido (la antorcha clavándose) no crecen con el área: van siempre al tamaño de la antorcha */
const STUCK_FRAMES = 3

function scaledSheet(sheet: HTMLImageElement, radius: number, dpr: number) {
  const cellWanted = Math.ceil((CELL * 2 * radius * dpr) / FIRE_WIDTH / CELL_STEP) * CELL_STEP
  const key = Math.min(MAX_CELL, cellWanted)
  let cache = caches.get(sheet)
  if (!cache) caches.set(sheet, (cache = new Map()))
  let entry = cache.get(key)
  if (entry) {
    cache.delete(key)
    cache.set(key, entry)
  } else {
    const cell = key
    const canvas = document.createElement('canvas')
    canvas.width = (cell + GUTTER * 2) * FRAMES
    canvas.height = cell
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    for (let i = 0; i < FRAMES; i++) ctx.drawImage(sheet, i * CELL, 0, CELL, CELL, i * (cell + GUTTER * 2) + GUTTER, 0, cell, cell)
    entry = { canvas, cell }
    cache.set(key, entry)
    while (cache.size > KEEP) cache.delete(cache.keys().next().value!)
  }
  return entry
}

/**
 * Cuadro del fuego según su edad, con decimales: estallido, fuego que se repite y, al final, cómo se apaga. La parte
 * decimal es cuánto se avanzó hacia el cuadro siguiente (se usa para fundir uno en otro y que se vea fluido).
 * Devuelve [cuadro, siguiente, avance].
 */
function fireFrame(age: number, duration: number): [number, number, number] {
  const fadeAt = duration - FADE_TIME
  if (age >= fadeAt) {
    const f = Math.min(FADE_FRAMES - 1, ((age - fadeAt) / FADE_TIME) * FADE_FRAMES)
    const i = Math.floor(f)
    return [FADE_FIRST + i, FADE_FIRST + Math.min(FADE_FRAMES - 1, i + 1), f - i]
  }
  if (age < ANTORCHA.impactTime) {
    // El estallido funde su último cuadro con el primero del fuego
    const f = (age / ANTORCHA.impactTime) * IMPACT_FRAMES
    const i = Math.floor(f)
    return [i, i + 1 < IMPACT_FRAMES ? i + 1 : LOOP_FIRST, f - i]
  }
  const f = (age - ANTORCHA.impactTime) * LOOP_FPS
  const i = Math.floor(f)
  return [LOOP_FIRST + (i % LOOP_FRAMES), LOOP_FIRST + ((i + 1) % LOOP_FRAMES), f - i]
}

/** Fuegos en el suelo (van debajo de los enemigos). */
export function drawFires(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, fires: Fire[], clock: number, dpr: number, low = false, opacity = 1): void {
  if (!fires.length || !sheet.complete || !sheet.naturalWidth) return
  for (const f of fires) {
    const age = clock - f.at
    if (age < 0 || age >= f.duration) continue
    const [frame, next, t] = fireFrame(age, f.duration)
    /** Dibuja un cuadro: el fuego al tamaño de su área; la antorcha clavándose, siempre al tamaño base */
    const paint = (index: number) => {
      const radius = index < STUCK_FRAMES ? ANTORCHA.radius : f.radius
      const { canvas, cell } = scaledSheet(sheet, radius, dpr)
      const size = (CELL * 2 * radius) / FIRE_WIDTH
      const scale = size / CELL
      // La base cae un poco por debajo del centro de la elipse que quema (así el fuego la cubre de frente)
      const groundY = f.y + radius * ANTORCHA.squash * 0.7
      ctx.drawImage(canvas, index * (cell + GUTTER * 2) + GUTTER, 0, cell, cell, f.x - CENTER_X * scale, groundY - BASE_Y * scale, size, size)
    }
    // Fundido entre cuadros: el siguiente aparece en la primera mitad y el actual se va en la segunda (sin bajón de brillo)
    const alphaOf = (index: number) => (index < STUCK_FRAMES ? 1 : FIRE_ALPHA)
    // Calidad baja: sin fundido, un solo cuadro
    ctx.globalAlpha = (low ? 1 : t < 0.5 ? 1 : 2 * (1 - t)) * alphaOf(frame) * opacity
    paint(frame)
    if (next !== frame && !low) {
      ctx.globalAlpha = Math.min(1, t * 2) * alphaOf(next) * opacity
      paint(next)
    }
    ctx.globalAlpha = 1
  }
}

const TRAIL_ALPHA = 0.5
const TRAIL_FADE = 0.45
/** De la posición del jugador a la base de las llamas (sus pies) */
const TRAIL_FEET = 30

/** Llamas del Camino infernal: el mismo fuego del suelo, más chico, cada una a su ritmo; se encienden y se apagan de a poco. */
export function drawFlames(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, trail: Flame[], clock: number, dpr: number, opacity = 1): void {
  if (!trail.length || !sheet.complete || !sheet.naturalWidth) return
  for (const f of trail) {
    const age = clock - f.at
    const left = f.duration - age
    if (age < 0 || left <= 0) continue
    // Un poco más ancha que lo que quema, para que las vecinas se fundan en un solo camino
    const radius = f.radius * 1.15
    const { canvas, cell } = scaledSheet(sheet, radius, dpr)
    const grow = Math.min(1, 0.45 + age / 0.25)
    const scale = ((2 * radius) / FIRE_WIDTH) * grow
    const index = left < TRAIL_FADE ? FADE_FIRST + Math.min(FADE_FRAMES - 1, Math.floor((1 - left / TRAIL_FADE) * FADE_FRAMES)) : LOOP_FIRST + (Math.floor(age * LOOP_FPS + f.at * 37) % LOOP_FRAMES)
    ctx.globalAlpha = TRAIL_ALPHA * opacity * Math.min(1, left / TRAIL_FADE)
    ctx.drawImage(canvas, index * (cell + GUTTER * 2) + GUTTER, 0, cell, cell, f.x - CENTER_X * scale, f.y + TRAIL_FEET - BASE_Y * scale, CELL * scale, CELL * scale)
  }
  ctx.globalAlpha = 1
}

/** Antorchas en el aire: hacen una parábola, giran y dejan su sombra en el suelo. */
export function drawTorches(ctx: CanvasRenderingContext2D, image: HTMLImageElement, torches: Torch[], clock: number): void {
  if (!torches.length || !image.complete || !image.naturalWidth) return
  const height = TORCH_HEIGHT
  const width = (height * image.naturalWidth) / image.naturalHeight
  for (const t of torches) {
    const k = Math.min(1, Math.max(0, (clock - t.at) / t.time))
    const gx = t.fromX + (t.toX - t.fromX) * k
    const gy = t.fromY + (t.toY - t.fromY) * k
    const arc = 30 + Math.hypot(t.toX - t.fromX, t.toY - t.fromY) * 0.2
    const lift = 4 * k * (1 - k) * arc
    // Sombra en el suelo, más chica cuanto más alto va
    ctx.save()
    ctx.translate(gx, gy + 24)
    ctx.scale(1, 0.35)
    ctx.globalAlpha = 0.35 * (1 - lift / (arc * 1.4))
    ctx.fillStyle = '#0a0e08'
    ctx.beginPath()
    ctx.arc(0, 0, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    // La estela del dibujo va detrás de la llama: hacia la derecha gira en sentido horario con el dibujo espejado
    ctx.save()
    ctx.translate(gx, gy - lift)
    ctx.rotate(t.spin * (clock - t.at) * ANTORCHA.spin)
    ctx.scale(t.spin === 1 ? -1 : 1, 1)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, -width / 2, -height / 2, width, height)
    ctx.restore()
  }
}
