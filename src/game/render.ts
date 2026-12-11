import { ENEMY_HP, MAX_HEALTH, SWING_TIME, type Game } from './engine'

// Dibujo del juego en un <canvas>. El cuerpo de cada enemigo se pre-dibuja una vez en un canvas
// fuera de pantalla (con sus degradados y sombras) y cada cuadro solo se copia con drawImage: es lo que permite
// cientos de enemigos a la frecuencia del monitor.

const BACKGROUND = '#f4f1e9'
const PAD = 8 // margen para que entre la sombra dentro del sprite

// Sprite del jugador (public/game/player*.png, mirando a la derecha; cuerpo, espada y mano en capas del mismo tamaño; player.png trae una fila de cuadros: quieto y después la caminata). Medidas en pantalla; el origen es el centro
// de colisión: PLAYER_AXIS es el eje del cuerpo (la espada sobresale hacia adelante) y PLAYER_FEET los pies.
const PLAYER_WIDTH = 48
const PLAYER_HEIGHT = 72
const PLAYER_AXIS = 22
const PLAYER_FEET = 28
// Muñeca: punto sobre el que gira la espada, medido desde la esquina superior izquierda del sprite
const WRIST_X = 16
const WRIST_Y = 44.3
// Cuánto baja (o sube) el cuerpo en cada cuadro de la caminata para que el pie de apoyo quede en el suelo;
// la espada y la mano lo siguen
const WALK_BOB = [1.34, -0.34, -1.12, -1.12, -1.12, 0.22, 1.79, 1.79]
const WALK_FPS = 14

export interface Sprites {
  dpr: number
  enemy: HTMLCanvasElement
  player: { body: HTMLImageElement; sword: HTMLImageElement; hand: HTMLImageElement }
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

export function createSprites(dpr: number, onLoad: () => void): Sprites {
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
  const load = (name: string) => {
    const image = new Image()
    image.onload = onLoad
    image.src = `/game/${name}.png`
    return image
  }
  const player = { body: load('player'), sword: load('player-sword'), hand: load('player-hand') }
  return { dpr, enemy, player }
}

const ease = (t: number) => 1 - (1 - t) * (1 - t)
const SWORD_MOVE = 0.13

/** 0 = en reposo, 1 = golpe completo (sube rápido, se mantiene y vuelve) */
function swingProgress(since: number): number {
  if (since < SWORD_MOVE) return ease(since / SWORD_MOVE)
  if (since < SWING_TIME) return 1
  if (since < SWING_TIME + SWORD_MOVE) return 1 - ease((since - SWING_TIME) / SWORD_MOVE)
  return 0
}

/** Giro de la espada en grados (positivo = hacia abajo): la levanta, corta y vuelve al reposo */
function swordAngle(since: number): number {
  const raised = -90
  const cut = 35
  if (since < 0.05) return raised * ease(since / 0.05)
  if (since < 0.15) return raised + (cut - raised) * ease((since - 0.05) / 0.1)
  if (since < SWING_TIME) return cut
  if (since < SWING_TIME + SWORD_MOVE) return cut * (1 - ease((since - SWING_TIME) / SWORD_MOVE))
  return 0
}

export function draw(ctx: CanvasRenderingContext2D, game: Game, sprites: Sprites): void {
  const { dpr } = sprites
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, game.width, game.height)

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

  // Jugador: barra de vida y sprite (camina cuadro a cuadro; al golpear da un tajo y se inclina hacia adelante)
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

  const { body, sword, hand } = sprites.player
  if ([body, sword, hand].some((image) => !image.complete || !image.naturalWidth)) return
  const since = game.clock - p.swungAt
  const progress = swingProgress(since)
  const step = p.moving ? Math.floor(game.clock * WALK_FPS) % WALK_BOB.length : -1
  const bob = step < 0 ? 0 : WALK_BOB[step]
  const frameWidth = body.naturalWidth / (WALK_BOB.length + 1)
  ctx.save()
  ctx.translate(p.x, p.y + PLAYER_FEET)
  ctx.scale(p.facing, 1)
  ctx.translate(6 * progress, 0)
  ctx.rotate(0.1 * progress)
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(-PLAYER_AXIS, -PLAYER_HEIGHT) // desde acá, la esquina superior izquierda del sprite
  // el cuadro del cuerpo ya viene desplazado en vertical; la espada y la mano se desplazan igual
  ctx.drawImage(body, (step + 1) * frameWidth, 0, frameWidth, body.naturalHeight, 0, 0, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.translate(0, bob)
  ctx.save()
  ctx.translate(WRIST_X, WRIST_Y)
  ctx.rotate((swordAngle(since) * Math.PI) / 180)
  ctx.drawImage(sword, -WRIST_X, -WRIST_Y, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.restore()
  ctx.drawImage(hand, 0, 0, PLAYER_WIDTH, PLAYER_HEIGHT)
  ctx.restore()
}
