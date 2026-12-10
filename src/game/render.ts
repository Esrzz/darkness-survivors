import { ENEMY_HP, MAX_HEALTH, SWING_TIME, type Game } from './engine'

// Dibujo del juego en un <canvas>. El cuerpo de cada enemigo y del jugador se pre-dibuja una vez en un canvas
// fuera de pantalla (con sus degradados y sombras) y cada cuadro solo se copia con drawImage: es lo que permite
// cientos de enemigos a la frecuencia del monitor.

const BACKGROUND = '#f4f1e9'
const PAD = 8 // margen para que entre la sombra dentro del sprite

export interface Sprites {
  dpr: number
  enemy: HTMLCanvasElement
  player: HTMLCanvasElement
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
  const player = makeSprite(36 + PAD * 2, dpr, (ctx) => {
    const c = PAD + 18
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)'
    ctx.shadowBlur = 5 * dpr
    ctx.shadowOffsetY = 2 * dpr
    ctx.fillStyle = '#281e1a'
    ctx.beginPath()
    ctx.arc(c, c, 18, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = radial(ctx, PAD + 3, PAD + 3, 30, 0.35, 0.28, '#d08b65', '#78332c', 0.68)
    ctx.beginPath()
    ctx.arc(c, c, 15, 0, Math.PI * 2)
    ctx.fill()
  })
  return { dpr, enemy, player }
}

const ease = (t: number) => 1 - (1 - t) * (1 - t)
const SWORD_REST = -20
const SWORD_SWUNG = 65
const SWORD_MOVE = 0.13

/** 0 = espada en reposo, 1 = golpe completo (sube rápido, se mantiene y vuelve) */
function swingProgress(since: number): number {
  if (since < SWORD_MOVE) return ease(since / SWORD_MOVE)
  if (since < SWING_TIME) return 1
  if (since < SWING_TIME + SWORD_MOVE) return 1 - ease((since - SWING_TIME) / SWORD_MOVE)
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

  // Jugador: barra de vida, cuerpo y espada
  const p = game.player
  ctx.fillStyle = '#47372d'
  ctx.fillRect(p.x - 24, p.y - 18, 48, 6)
  ctx.fillStyle = '#c9c1b4'
  ctx.fillRect(p.x - 23, p.y - 17, 46, 4)
  const fill = (46 * p.health) / MAX_HEALTH
  if (fill > 0) {
    const g = ctx.createLinearGradient(p.x - 23, 0, p.x - 23 + fill, 0)
    g.addColorStop(0, '#651116')
    g.addColorStop(1, '#b3262d')
    ctx.fillStyle = g
    ctx.fillRect(p.x - 23, p.y - 17, fill, 4)
  }

  const pw = sprites.player.width / dpr
  const progress = swingProgress(game.clock - p.swungAt)
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.scale(p.facing, 1)
  ctx.drawImage(sprites.player, -pw / 2, -pw / 2, pw, pw)
  ctx.translate(11, -3)
  ctx.rotate(((SWORD_REST + (SWORD_SWUNG - SWORD_REST) * progress) * Math.PI) / 180)
  ctx.translate(7 * progress, 0)
  ctx.fillStyle = '#594536'
  ctx.fillRect(-2, -2, 30, 4)
  ctx.fillStyle = '#7d211f'
  ctx.fillRect(-1, -1, 7, 2)
  ctx.fillStyle = '#c9c5ba'
  ctx.fillRect(6, -1, 21, 2)
  ctx.restore()
}
