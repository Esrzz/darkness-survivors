import { createGround, drawGround, type Ground } from './ground'
import { MAPS } from './maps'
import { maxHealth, type EnemyKind, type Game } from './engine'
import { FRAME_HEIGHT, FRAME_WIDTH, WALK_FRAMES } from './sprite'
import { LEVEL_FLASH_TIME, RAYO, SLASH, type Strike, type WeaponId } from './weapons'

// Dibujo del juego en un <canvas>. Los sprites se preparan una sola vez (las gemas se pre-dibujan en un canvas
// fuera de pantalla, los enemigos vienen de una hoja) y cada cuadro solo se copia con drawImage: es lo que permite
// cientos de enemigos a la frecuencia del monitor.

const PAD = 8 // margen para que entre la sombra dentro del sprite

// Medidas del jugador en pantalla; el origen es el centro de colisión: PLAYER_AXIS es el eje del cuerpo (la capa
// sobresale hacia atrás) y PLAYER_FEET los pies.
const PLAYER_WIDTH = 52
const PLAYER_HEIGHT = 72
const PLAYER_AXIS = 34
const PLAYER_FEET = 28
const WALK_FPS = 12

// Las hojas de los enemigos son una fila de 11 cuadros mirando a la derecha. Cada tipo tiene el tamaño de su cuadro en
// la hoja (frameWidth × frameHeight) y el tamaño con que se dibuja en pantalla (width × height, con el mismo aspecto
// que el cuadro). El dibujo visible mide unos 72 px de alto, igual que el del jugador. `feet` es la línea de los pies
// del cuadro respecto del centro de colisión: el dibujo deja unos 2-4 px libres abajo, así que sus pies quedan a +28,
// igual que PLAYER_FEET.
const ENEMY_FRAMES = 11
const ENEMY_LOOKS: Record<EnemyKind, { frameWidth: number; frameHeight: number; width: number; height: number; feet: number }> = {
  zombie: { frameWidth: 256, frameHeight: 352, width: 60, height: 82, feet: 30 },
  ghost: { frameWidth: 132, frameHeight: 173, width: 59, height: 77, feet: 32 },
  // Cuervo: 11 cuadros de 132 × 182; el cuerpo queda a la altura del centro de colisión
  cuervo: { frameWidth: 132, frameHeight: 182, width: 55, height: 76, feet: 34 },
}
const ENEMY_FPS = 9
/** Altura de la barra de vida de un enemigo, arriba de su cabeza (que queda a unos 44 px sobre el centro de colisión) */
const ENEMY_BAR_Y = -49

export interface Sprites {
  dpr: number
  /** Hojas de animación de los enemigos */
  zombie: HTMLImageElement
  ghost: HTMLImageElement
  raven: HTMLImageElement
  gem: HTMLCanvasElement
  /** La flecha del arco, horizontal y con la punta a la derecha */
  arrow: HTMLImageElement
  /** El kunai en vuelo, horizontal y con la punta a la derecha */
  kunai: HTMLImageElement
  /** Hoja del rayo: 11 cuadros en fila */
  rayo: HTMLImageElement
  /** Hoja del jugador ya teñida; null mientras carga */
  player: HTMLCanvasElement | null
  sword: HTMLImageElement
  ground: Ground
}

function makeSprite(size: number, dpr: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(size * dpr)
  canvas.height = Math.ceil(size * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  paint(ctx)
  return canvas
}

export function createSprites(dpr: number): Sprites {
  const zombie = new Image()
  zombie.src = '/game/zombie-cartoon.png'
  const ghost = new Image()
  ghost.src = '/game/ghost.png'
  const raven = new Image()
  raven.src = '/game/raven.png'
  // Gema: rombo azul violáceo con una cara más clara
  const gem = makeSprite(14 + PAD * 2, dpr, (ctx) => {
    const c = PAD + 7
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)'
    ctx.shadowBlur = 3 * dpr
    ctx.shadowOffsetY = 1 * dpr
    ctx.fillStyle = '#3d4a8a'
    ctx.beginPath()
    ctx.moveTo(c, c - 7)
    ctx.lineTo(c + 5, c)
    ctx.lineTo(c, c + 7)
    ctx.lineTo(c - 5, c)
    ctx.closePath()
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#8fa0e0'
    ctx.beginPath()
    ctx.moveTo(c, c - 5)
    ctx.lineTo(c + 3, c - 1)
    ctx.lineTo(c, c + 1)
    ctx.lineTo(c - 3, c - 1)
    ctx.closePath()
    ctx.fill()
  })
  const sword = new Image()
  sword.src = '/game/sword.png'
  const arrow = new Image()
  arrow.src = '/game/arrow.png'
  const kunai = new Image()
  kunai.src = '/game/kunai.png'
  const rayo = new Image()
  rayo.src = '/game/rayo.png'
  return { dpr, zombie, ghost, raven, gem, arrow, kunai, rayo, player: null, sword, ground: createGround(MAPS.pradera) }
}

// Hoja del rayo: cada cuadro mide RAYO_FRAME_WIDTH × RAYO_FRAME_HEIGHT; el punto donde cae está en RAYO_GROUND (línea del
// suelo dentro del cuadro) y el rayo se dibuja a la escala que hace que el golpe cubra el radio del daño.
const RAYO_FRAME_WIDTH = 120
const RAYO_FRAME_HEIGHT = 380
const RAYO_GROUND = 358
/** Radio de daño al que corresponde el dibujo a escala 1 (el estallido del cuadro más ancho mide unos 100 px) */
const RAYO_SCALE_RADIUS = 48
/** Los pies de un enemigo quedan unos 24 px debajo de su centro de colisión: ahí cae el rayo */
const RAYO_FEET = 24

const ease = (t: number) => 1 - (1 - t) * (1 - t)

/** Rayo cayendo: el cuadro sale del tiempo transcurrido, y el dibujo se ancla al punto de impacto en el suelo. */
function drawStrike(ctx: CanvasRenderingContext2D, strike: Strike, clock: number, sheet: HTMLImageElement) {
  const frame = Math.min(RAYO.frames - 1, Math.floor((clock - strike.at) * RAYO.fps))
  if (frame < 0) return
  const scale = strike.radius / RAYO_SCALE_RADIUS
  ctx.drawImage(
    sheet,
    frame * RAYO_FRAME_WIDTH, 0, RAYO_FRAME_WIDTH, RAYO_FRAME_HEIGHT,
    strike.x - (RAYO_FRAME_WIDTH * scale) / 2, strike.y + RAYO_FEET - RAYO_GROUND * scale,
    RAYO_FRAME_WIDTH * scale, RAYO_FRAME_HEIGHT * scale,
  )
}
const SWORD_LENGTH = 64
const ARROW_LENGTH = 40
const KUNAI_LENGTH = 42
const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** Estela de la punta: una media luna que nace fina, engrosa hasta la espada y se recoge cuando el barrido termina. */
function drawTrail(ctx: CanvasRenderingContext2D, head: number, t: number) {
  const catchUp = Math.max(0, (t - 0.45) / 0.55)
  const start = Math.max(toRadians(SLASH.from), head - toRadians(95))
  const tail = start + (head - start) * catchUp
  if (head - tail < 0.02) return
  const outer = SLASH.radius - 1
  const steps = 18
  const point = (i: number, thickness: number): [number, number] => {
    const k = i / steps
    const a = tail + (head - tail) * k
    const r = outer - thickness * k * k
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  const crescent = (thickness: number, color: string) => {
    const gradient = ctx.createLinearGradient(...point(0, 0), ...point(steps, 0))
    gradient.addColorStop(0, `rgba(${color}, 0)`)
    gradient.addColorStop(1, `rgba(${color}, 0.9)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) ctx.lineTo(...point(i, 0))
    for (let i = steps; i >= 0; i--) ctx.lineTo(...point(i, thickness))
    ctx.fill()
  }
  crescent(15, '92, 104, 140') // filo azul acero
  crescent(6, '255, 255, 255') // brillo
}

/** La espada barre el abanico dejando una estela y se desvanece. */
function drawSlash(ctx: CanvasRenderingContext2D, x: number, y: number, facing: 1 | -1, since: number, sword: HTMLImageElement) {
  if (since >= SLASH.time) return
  const t = since / SLASH.time
  const angle = toRadians(SLASH.from + (SLASH.to - SLASH.from) * ease(Math.min(1, t / 0.7)))
  const fade = t < 0.7 ? 1 : (1 - t) / 0.3
  ctx.save()
  ctx.translate(x + SLASH.originX * facing, y + SLASH.originY)
  ctx.scale(facing, 1)
  ctx.globalAlpha = fade
  drawTrail(ctx, angle, t)
  if (sword.complete && sword.naturalWidth) {
    const height = (SWORD_LENGTH * sword.naturalHeight) / sword.naturalWidth
    ctx.rotate(angle)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sword, SLASH.radius - SWORD_LENGTH, -height / 2, SWORD_LENGTH, height)
  }
  ctx.restore()
}

/**
 * Destello al mejorar un arma: un anillo de luz que se abre desde los pies del jugador y el arma que sube sobre su
 * cabeza, apuntando hacia arriba, brillando y apagándose. `since` son los segundos desde que se eligió la mejora.
 */
function drawLevelFlash(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: WeaponId, since: number, sprites: Sprites) {
  const t = since / LEVEL_FLASH_TIME
  if (t < 0 || t >= 1) return
  ctx.save()
  ctx.translate(x, y)

  // Anillo en el suelo: una elipse aplastada que se abre rápido y se apaga; detrás de él, otro más tenue
  ctx.save()
  ctx.translate(0, PLAYER_FEET - 4)
  ctx.scale(1, 0.38)
  for (const [delay, strength] of [[0, 1], [0.12, 0.55]]) {
    const k = Math.min(1, Math.max(0, t - delay) / 0.75)
    if (k <= 0 || k >= 1) continue
    ctx.lineWidth = 6 * (1 - k) + 1
    ctx.strokeStyle = `rgba(255, 226, 150, ${(1 - k) * strength})`
    ctx.beginPath()
    ctx.arc(0, 0, 14 + 66 * ease(k), 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // Arma que sube: aparece rápido, se queda y se apaga al final
  if (weapon === 'rayo') {
    // El rayo no es un objeto que gire: sube el cuadro de más fuerza (mitad de abajo), parado
    const sheet = sprites.rayo
    if (sheet.complete && sheet.naturalWidth) {
      const height = 76
      const width = (RAYO_FRAME_WIDTH * height) / (RAYO_FRAME_HEIGHT - 150)
      const alpha = Math.min(1, t / 0.15) * Math.min(1, (1 - t) / 0.35)
      ctx.translate(0, -(PLAYER_HEIGHT - PLAYER_FEET) - 18 - height / 2 - 22 * ease(Math.min(1, t / 0.6)))
      ctx.imageSmoothingQuality = 'high'
      ctx.globalAlpha = alpha
      ctx.shadowColor = 'rgba(255, 226, 150, 1)'
      ctx.shadowBlur = 18
      const source = [5 * RAYO_FRAME_WIDTH, 150, RAYO_FRAME_WIDTH, RAYO_FRAME_HEIGHT - 150] as const
      ctx.drawImage(sheet, ...source, -width / 2, -height / 2, width, height)
      ctx.shadowBlur = 0
      ctx.globalAlpha = alpha * 0.55
      ctx.globalCompositeOperation = 'lighter'
      ctx.drawImage(sheet, ...source, -width / 2, -height / 2, width, height)
    }
    ctx.restore()
    return
  }
  const image = weapon === 'arco' ? sprites.arrow : weapon === 'kunai' ? sprites.kunai : sprites.sword
  if (image.complete && image.naturalWidth) {
    const length = weapon === 'arco' ? 62 : weapon === 'kunai' ? 44 : 56
    const height = (length * image.naturalHeight) / image.naturalWidth
    const alpha = Math.min(1, t / 0.15) * Math.min(1, (1 - t) / 0.35)
    // Arranca justo arriba de la barra de vida (la cabeza está a PLAYER_HEIGHT - PLAYER_FEET sobre el centro) y sube
    ctx.translate(0, -(PLAYER_HEIGHT - PLAYER_FEET) - 18 - length / 2 - 22 * ease(Math.min(1, t / 0.6)))
    ctx.rotate(-Math.PI / 2)
    ctx.imageSmoothingQuality = 'high'
    ctx.globalAlpha = alpha
    ctx.shadowColor = 'rgba(255, 226, 150, 1)'
    ctx.shadowBlur = 18
    ctx.drawImage(image, -length / 2, -height / 2, length, height)
    // Segunda pasada que suma luz sobre el dibujo: es lo que lo hace "brillar"
    ctx.shadowBlur = 0
    ctx.globalAlpha = alpha * 0.55
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(image, -length / 2, -height / 2, length, height)
  }
  ctx.restore()
}

/** Sombra suave en el piso: despega al personaje del suelo. */
function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, 0.38)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 24)
  gradient.addColorStop(0, 'rgba(10, 14, 8, 0.5)')
  gradient.addColorStop(0.6, 'rgba(10, 14, 8, 0.32)')
  gradient.addColorStop(1, 'rgba(10, 14, 8, 0)')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(0, 0, 24, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function draw(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites): void {
  const { dpr } = sprites
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // Todo lo que sigue se dibuja en coordenadas del mapa; la cámara se redondea a píxeles de pantalla para que no tiemble
  const camX = Math.round(game.camera.x * dpr) / dpr
  const camY = Math.round(game.camera.y * dpr) / dpr
  ctx.translate(-camX, -camY)
  ctx.imageSmoothingQuality = 'high'
  drawGround(ctx, sprites.ground, camX, camY, game.width, game.height)

  // Gemas de experiencia, por debajo de los enemigos
  const gems = game.gems
  const gw = sprites.gem.width / dpr
  for (let i = 0; i < gems.length; i++) ctx.drawImage(sprites.gem, gems[i].x - gw / 2, gems[i].y - gw / 2, gw, gw)

  // Enemigos: cuerpos y después sus barras de vida
  const enemies = game.enemies
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    const sheet = e.kind === 'ghost' ? sprites.ghost : e.kind === 'cuervo' ? sprites.raven : sprites.zombie
    if (!sheet.complete || !sheet.naturalWidth) continue
    const look = ENEMY_LOOKS[e.kind]
    const frame = Math.floor(game.clock * ENEMY_FPS + e.phase * ENEMY_FRAMES) % ENEMY_FRAMES
    // Las dos hojas miran a la derecha: si el jugador está a la izquierda se espejan
    const facing = game.player.x < e.x ? -1 : 1
    ctx.save()
    ctx.translate(e.x, e.y + look.feet)
    ctx.scale(facing, 1)
    ctx.drawImage(sheet, frame * look.frameWidth, 0, look.frameWidth, look.frameHeight, -look.width / 2, -look.height, look.width, look.height)
    ctx.restore()
  }
  ctx.restore()
  // Barras de vida (los cuervos, de un solo golpe, no llevan)
  const bars = enemies.filter((e) => e.maxHp > 1)
  ctx.fillStyle = '#1c1412'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 18, bars[i].y + ENEMY_BAR_Y, 36, 6)
  ctx.fillStyle = '#c9c1b4'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 17, bars[i].y + ENEMY_BAR_Y + 1, 34, 4)
  ctx.fillStyle = '#d8323a'
  for (let i = 0; i < bars.length; i++) ctx.fillRect(bars[i].x - 17, bars[i].y + ENEMY_BAR_Y + 1, (34 * Math.max(0, bars[i].hp)) / bars[i].maxHp, 4)

  // Flechas en vuelo, giradas hacia donde van
  const arrow = sprites.arrow
  if (arrow.complete && arrow.naturalWidth) {
    const dh = (ARROW_LENGTH * arrow.naturalHeight) / arrow.naturalWidth
    for (const d of game.projectiles) {
      ctx.save()
      ctx.translate(d.x, d.y)
      ctx.rotate(d.angle)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(arrow, -ARROW_LENGTH / 2, -dh / 2, ARROW_LENGTH, dh)
      ctx.restore()
    }
  }

  // Kunais en vuelo, girados hacia donde van (al volver, el mismo dibujo apunta hacia el jugador)
  const kunai = sprites.kunai
  if (kunai.complete && kunai.naturalWidth) {
    const kh = (KUNAI_LENGTH * kunai.naturalHeight) / kunai.naturalWidth
    for (const k of game.kunais) {
      ctx.save()
      ctx.translate(k.x, k.y)
      ctx.rotate(k.angle)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(kunai, -KUNAI_LENGTH / 2, -kh / 2, KUNAI_LENGTH, kh)
      ctx.restore()
    }
  }

  // Jugador: barra de vida y sprite (solo camina; las armas se dibujan aparte)
  const p = game.player
  // El personaje y su barra se ajustan a la misma grilla de píxeles que la cámara: si no, tiemblan al caminar en diagonal
  const px = camX + Math.round((p.x - game.camera.x) * dpr) / dpr
  const py = camY + Math.round((p.y - game.camera.y) * dpr) / dpr
  drawShadow(ctx, px, py + PLAYER_FEET - 2)
  const barY = py + PLAYER_FEET - PLAYER_HEIGHT - 8
  ctx.fillStyle = '#263b2a'
  ctx.fillRect(px - 26, barY, 52, 7)
  ctx.fillStyle = '#c9c1b4'
  ctx.fillRect(px - 25, barY + 1, 50, 5)
  const fill = (50 * p.health) / maxHealth(p)
  if (fill > 0) {
    const g = ctx.createLinearGradient(px - 25, 0, px - 25 + fill, 0)
    g.addColorStop(0, '#218447')
    g.addColorStop(1, '#57c76f')
    ctx.fillStyle = g
    ctx.fillRect(px - 25, barY + 1, fill, 5)
  }

  if (!sprites.player) return
  const frame = p.moving ? 1 + (Math.floor(game.clock * WALK_FPS) % WALK_FRAMES) : 0
  ctx.save()
  ctx.translate(px, py + PLAYER_FEET)
  ctx.scale(p.facing, 1)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sprites.player, frame * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT, -PLAYER_AXIS, -PLAYER_HEIGHT, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.restore()

  for (const weapon of p.weapons) {
    if (weapon.id === 'tajo') for (const swing of weapon.swings) drawSlash(ctx, p.x, p.y, swing.facing, game.clock - swing.at, sprites.sword)
  }
  if (sprites.rayo.complete && sprites.rayo.naturalWidth) for (const strike of game.strikes) drawStrike(ctx, strike, game.clock, sprites.rayo)
  for (const flash of game.flashes) drawLevelFlash(ctx, p.x, p.y, flash.weapon, game.clock - flash.at, sprites)
}
