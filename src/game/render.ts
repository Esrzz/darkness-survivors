import { ENEMY_HP, MAX_HEALTH, type Game } from './engine'
import { FRAME_HEIGHT, FRAME_WIDTH, WALK_FRAMES } from './sprite'
import { SLASH, type Weapon } from './weapons'

// Dibujo del juego en un <canvas>. El cuerpo de cada enemigo se pre-dibuja una vez en un canvas
// fuera de pantalla (con sus degradados y sombras) y cada cuadro solo se copia con drawImage: es lo que permite
// cientos de enemigos a la frecuencia del monitor.

const BACKGROUND = '#f4f1e9'
const GRID = 128 // separación de las líneas del suelo, para que se note que la cámara se mueve
const GRID_COLOR = 'rgba(52, 44, 38, 0.07)'
const PAD = 8 // margen para que entre la sombra dentro del sprite

// Medidas del jugador en pantalla; el origen es el centro de colisión: PLAYER_AXIS es el eje del cuerpo (la capa
// sobresale hacia atrás) y PLAYER_FEET los pies.
const PLAYER_WIDTH = 52
const PLAYER_HEIGHT = 72
const PLAYER_AXIS = 34
const PLAYER_FEET = 28
const WALK_FPS = 12

export interface Sprites {
  dpr: number
  enemy: HTMLCanvasElement
  gem: HTMLCanvasElement
  dagger: HTMLImageElement
  /** Hoja del jugador ya teñida; null mientras carga */
  player: HTMLCanvasElement | null
  sword: HTMLImageElement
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

function radial(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, fx: number, fy: number, a: string, b: string, stop: number) {
  // radial-gradient(circle at fx fy, a, b stop): el radio llega a la esquina más lejana
  const cx = x + size * fx
  const cy = y + size * fy
  const radius = Math.hypot(Math.max(cx - x, x + size - cx), Math.max(cy - y, y + size - cy))
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
  g.addColorStop(0, a)
  g.addColorStop(stop, b)
  g.addColorStop(1, b)
  return g
}

export function createSprites(dpr: number): Sprites {
  const enemy = makeSprite(27 + PAD * 2, dpr, (ctx) => {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.33)'
    ctx.shadowBlur = 4 * dpr
    ctx.shadowOffsetY = 2 * dpr
    ctx.fillStyle = '#30251f'
    ctx.beginPath()
    ctx.roundRect(PAD, PAD, 27, 27, [13.5, 13.5, 11.34, 11.34])
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = radial(ctx, PAD + 2, PAD + 2, 23, 0.35, 0.3, '#877e70', '#403a35', 0.7)
    ctx.beginPath()
    ctx.roundRect(PAD + 2, PAD + 2, 23, 23, [11.5, 11.5, 9.34, 9.34])
    ctx.fill()
  })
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
  const dagger = new Image()
  dagger.src = '/game/dagger.png'
  return { dpr, enemy, gem, dagger, player: null, sword }
}

const ease = (t: number) => 1 - (1 - t) * (1 - t)
const SWORD_LENGTH = 64
const DAGGER_LENGTH = 44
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
function drawSlash(ctx: CanvasRenderingContext2D, x: number, y: number, weapon: Weapon, since: number, sword: HTMLImageElement) {
  if (since >= SLASH.time) return
  const t = since / SLASH.time
  const angle = toRadians(SLASH.from + (SLASH.to - SLASH.from) * ease(Math.min(1, t / 0.7)))
  const fade = t < 0.7 ? 1 : (1 - t) / 0.3
  ctx.save()
  ctx.translate(x + SLASH.originX * weapon.facing, y + SLASH.originY)
  ctx.scale(weapon.facing, 1)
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

/** Líneas tenues del suelo, solo las que caen dentro de la pantalla. */
function drawGrid(ctx: CanvasRenderingContext2D, game: Game, x: number, y: number) {
  ctx.fillStyle = GRID_COLOR
  const right = x + game.width
  const bottom = y + game.height
  for (let gx = Math.ceil(x / GRID) * GRID; gx < right; gx += GRID) ctx.fillRect(gx - 0.5, y, 1, game.height)
  for (let gy = Math.ceil(y / GRID) * GRID; gy < bottom; gy += GRID) ctx.fillRect(x, gy - 0.5, game.width, 1)
}

export function draw(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites): void {
  const { dpr } = sprites
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, game.width, game.height)

  // Todo lo que sigue se dibuja en coordenadas del mapa; la cámara se redondea a píxeles de pantalla para que no tiemble
  const camX = Math.round(game.camera.x * dpr) / dpr
  const camY = Math.round(game.camera.y * dpr) / dpr
  ctx.translate(-camX, -camY)
  drawGrid(ctx, game, camX, camY)

  // Gemas de experiencia, por debajo de los enemigos
  const gems = game.gems
  const gw = sprites.gem.width / dpr
  for (let i = 0; i < gems.length; i++) ctx.drawImage(sprites.gem, gems[i].x - gw / 2, gems[i].y - gw / 2, gw, gw)

  // Enemigos: cuerpos y después sus barras de vida
  const enemies = game.enemies
  const ew = sprites.enemy.width / dpr
  for (let i = 0; i < enemies.length; i++) {
    ctx.drawImage(sprites.enemy, enemies[i].x - ew / 2, enemies[i].y - ew / 2, ew, ew)
  }
  ctx.fillStyle = '#453a33'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 17, enemies[i].y - 22.5, 34, 4)
  ctx.fillStyle = '#c9c1b4'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 16, enemies[i].y - 21.5, 32, 2)
  ctx.fillStyle = '#731a20'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 16, enemies[i].y - 21.5, (32 * Math.max(0, enemies[i].hp)) / ENEMY_HP, 2)

  // Dagas en vuelo, giradas hacia donde van
  const dagger = sprites.dagger
  if (dagger.complete && dagger.naturalWidth) {
    const dh = (DAGGER_LENGTH * dagger.naturalHeight) / dagger.naturalWidth
    for (const d of game.projectiles) {
      ctx.save()
      ctx.translate(d.x, d.y)
      ctx.rotate(d.angle)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(dagger, -DAGGER_LENGTH / 2, -dh / 2, DAGGER_LENGTH, dh)
      ctx.restore()
    }
  }

  // Jugador: barra de vida y sprite (solo camina; las armas se dibujan aparte)
  const p = game.player
  const barY = p.y + PLAYER_FEET - PLAYER_HEIGHT - 8
  ctx.fillStyle = '#47372d'
  ctx.fillRect(p.x - 24, barY, 48, 6)
  ctx.fillStyle = '#c9c1b4'
  ctx.fillRect(p.x - 23, barY + 1, 46, 4)
  const fill = (46 * p.health) / MAX_HEALTH
  if (fill > 0) {
    const g = ctx.createLinearGradient(p.x - 23, 0, p.x - 23 + fill, 0)
    g.addColorStop(0, '#651116')
    g.addColorStop(1, '#b3262d')
    ctx.fillStyle = g
    ctx.fillRect(p.x - 23, barY + 1, fill, 4)
  }

  if (!sprites.player) return
  const frame = p.moving ? 1 + (Math.floor(game.clock * WALK_FPS) % WALK_FRAMES) : 0
  ctx.save()
  ctx.translate(p.x, p.y + PLAYER_FEET)
  ctx.scale(p.facing, 1)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(sprites.player, frame * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT, -PLAYER_AXIS, -PLAYER_HEIGHT, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.restore()

  for (const weapon of p.weapons) if (weapon.id === 'tajo') drawSlash(ctx, p.x, p.y, weapon, game.clock - weapon.firedAt, sprites.sword)
}
