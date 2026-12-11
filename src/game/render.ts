import { ENEMY_HP, MAX_HEALTH, type Game } from './engine'
import { FRAME_HEIGHT, FRAME_WIDTH, WALK_FRAMES } from './sprite'
import { SLASH, type Weapon } from './weapons'

// Dibujo del juego en un <canvas>. Los sprites se preparan una sola vez (las gemas se pre-dibujan en un canvas
// fuera de pantalla, los enemigos vienen de una hoja) y cada cuadro solo se copia con drawImage: es lo que permite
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

// Zombie: public/game/zombie.png es una fila de 11 cuadros de 132x180 mirando a la derecha. En pantalla se dibuja a
// un tercio (44x60); el origen es el centro de colisión del enemigo y ZOMBIE_FEET los pies.
const ZOMBIE_FRAMES = 11
const ZOMBIE_FRAME_WIDTH = 132
const ZOMBIE_FRAME_HEIGHT = 180
const ZOMBIE_WIDTH = 44
const ZOMBIE_HEIGHT = 60
const ZOMBIE_FEET = 20
const ZOMBIE_FPS = 9
/** Altura de la barra de vida de un enemigo, arriba de su cabeza (el dibujo deja unos 6 px libres arriba del cuadro) */
const ENEMY_BAR_Y = -ZOMBIE_HEIGHT + ZOMBIE_FEET - 2

export interface Sprites {
  dpr: number
  /** Hoja del zombie */
  zombie: HTMLImageElement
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

export function createSprites(dpr: number): Sprites {
  const zombie = new Image()
  zombie.src = '/game/zombie.png'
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
<<<<<<< HEAD
  const dagger = new Image()
  dagger.src = '/game/dagger.png'
  return { dpr, enemy, gem, dagger, player: null, sword }
=======
  return { dpr, zombie, gem, player: null, sword }
>>>>>>> 3845842cdf8e2e53b73b9ee5d29e81ac8d893f10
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
  if (sprites.zombie.complete && sprites.zombie.naturalWidth) {
    ctx.save()
    ctx.imageSmoothingQuality = 'high'
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]
      const frame = Math.floor(game.clock * ZOMBIE_FPS + e.phase * ZOMBIE_FRAMES) % ZOMBIE_FRAMES
      // La hoja mira a la derecha: si el jugador está a la izquierda se espeja
      const facing = game.player.x < e.x ? -1 : 1
      ctx.save()
      ctx.translate(e.x, e.y + ZOMBIE_FEET)
      ctx.scale(facing, 1)
      ctx.drawImage(sprites.zombie, frame * ZOMBIE_FRAME_WIDTH, 0, ZOMBIE_FRAME_WIDTH, ZOMBIE_FRAME_HEIGHT, -ZOMBIE_WIDTH / 2, -ZOMBIE_HEIGHT, ZOMBIE_WIDTH, ZOMBIE_HEIGHT)
      ctx.restore()
    }
    ctx.restore()
  }
  ctx.fillStyle = '#453a33'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 17, enemies[i].y + ENEMY_BAR_Y, 34, 4)
  ctx.fillStyle = '#c9c1b4'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 16, enemies[i].y + ENEMY_BAR_Y + 1, 32, 2)
  ctx.fillStyle = '#731a20'
  for (let i = 0; i < enemies.length; i++) ctx.fillRect(enemies[i].x - 16, enemies[i].y + ENEMY_BAR_Y + 1, (32 * Math.max(0, enemies[i].hp)) / ENEMY_HP, 2)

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
