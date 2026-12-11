// Simulación del juego: sin React ni DOM, solo datos y reglas. El tiempo del juego (`clock`) solo avanza dentro de
// `step`, así que pausar (no llamar a `step`) congela también los cooldowns.

export const PLAYER_SPEED = 230
export const PLAYER_RADIUS = 18
/** Cuánto sobresale el dibujo por arriba y por abajo del centro: no puede salirse del campo */
const PLAYER_TOP = 52
const PLAYER_BOTTOM = 28
export const MAX_HEALTH = 100
export const PLAYER_ATTACK_INTERVAL = 0.85
export const PLAYER_ATTACK_RANGE = 88
export const SWING_TIME = 0.24

export const ENEMY_SPEED = 54
export const ENEMY_HP = 3
export const ENEMY_DAMAGE = 4
export const ENEMY_HIT_INTERVAL = 0.85
export const ENEMY_CONTACT = PLAYER_RADIUS + 13
export const SPAWN_INTERVAL = 1.5
export const SPAWN_MARGIN = 24

export interface Enemy {
  x: number
  y: number
  hp: number
  /** Segundos de juego que faltan para que este enemigo pueda volver a golpear */
  hitCooldown: number
}

export interface Player {
  x: number
  y: number
  health: number
  facing: 1 | -1
  /** Si caminó en el último paso (para animarlo) */
  moving: boolean
  /** Segundos de juego que faltan para el próximo golpe del jugador */
  attackCooldown: number
  /** Reloj del juego en el último golpe; -Infinity si todavía no golpeó */
  swungAt: number
}

export interface Game {
  width: number
  height: number
  clock: number
  player: Player
  enemies: Enemy[]
  /** Destino de un clic (movimiento con el mouse); las teclas lo cancelan */
  target: { x: number; y: number } | null
  spawnTimer: number
  over: boolean
  rng: () => number
}

export function createGame(width: number, height: number, rng: () => number = Math.random): Game {
  return {
    width,
    height,
    clock: 0,
    player: { x: width / 2, y: height / 2, health: MAX_HEALTH, facing: 1, moving: false, attackCooldown: 0, swungAt: -Infinity },
    enemies: [],
    target: null,
    spawnTimer: SPAWN_INTERVAL,
    over: false,
    rng,
  }
}

export function resizeGame(game: Game, width: number, height: number): void {
  game.width = width
  game.height = height
  clampPlayer(game)
}

function clampPlayer(game: Game): void {
  const p = game.player
  p.x = Math.max(PLAYER_RADIUS, Math.min(game.width - PLAYER_RADIUS, p.x))
  p.y = Math.max(PLAYER_TOP, Math.min(game.height - PLAYER_BOTTOM, p.y))
}

function spawnEnemy(game: Game): void {
  const edge = Math.floor(game.rng() * 4)
  const m = SPAWN_MARGIN
  const x = edge < 2 ? (edge === 0 ? m : game.width - m) : m + game.rng() * (game.width - m * 2)
  const y = edge >= 2 ? (edge === 2 ? m : game.height - m) : m + game.rng() * (game.height - m * 2)
  game.enemies.push({ x, y, hp: ENEMY_HP, hitCooldown: 0 })
}

/** Avanza la partida `dt` segundos. `dx`/`dy` es la dirección pedida con el teclado (−1, 0 o 1). */
export function step(game: Game, dx: number, dy: number, dt: number): void {
  if (game.over) return
  game.clock += dt
  const p = game.player

  // Movimiento del jugador: teclado, o si no hay teclas, hacia el último clic
  if (!dx && !dy && game.target) {
    dx = game.target.x - p.x
    dy = game.target.y - p.y
    if (Math.hypot(dx, dy) < 8) {
      game.target = null
      dx = 0
      dy = 0
    }
  }
  p.moving = dx !== 0 || dy !== 0
  if (p.moving) {
    const length = Math.hypot(dx, dy)
    p.x += (dx / length) * PLAYER_SPEED * dt
    p.y += (dy / length) * PLAYER_SPEED * dt
    if (Math.abs(dx) > 0.1) p.facing = dx > 0 ? 1 : -1
  }
  clampPlayer(game)

  // Aparición de enemigos
  game.spawnTimer -= dt
  if (game.spawnTimer <= 0) {
    game.spawnTimer += SPAWN_INTERVAL
    spawnEnemy(game)
  }

  // Enemigos: persiguen y, al tocar, golpean con su propio cooldown (no depende del ataque del jugador)
  const enemies = game.enemies
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (e.hitCooldown > 0) e.hitCooldown -= dt
    const ex = p.x - e.x
    const ey = p.y - e.y
    const distance = Math.hypot(ex, ey) || 1
    if (distance > ENEMY_CONTACT) {
      e.x += (ex / distance) * ENEMY_SPEED * dt
      e.y += (ey / distance) * ENEMY_SPEED * dt
    } else if (e.hitCooldown <= 0) {
      p.health = Math.max(0, p.health - ENEMY_DAMAGE)
      e.hitCooldown = ENEMY_HIT_INTERVAL
    }
  }

  // Ataque automático al enemigo más cercano dentro del alcance
  if (p.attackCooldown > 0) p.attackCooldown -= dt
  if (p.attackCooldown <= 0 && enemies.length) {
    let closest = enemies[0]
    let best = Infinity
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]
      const d = (e.x - p.x) * (e.x - p.x) + (e.y - p.y) * (e.y - p.y)
      if (d < best) {
        best = d
        closest = e
      }
    }
    if (best < PLAYER_ATTACK_RANGE * PLAYER_ATTACK_RANGE) {
      closest.hp -= 1
      p.facing = closest.x >= p.x ? 1 : -1
      p.swungAt = game.clock
      p.attackCooldown = PLAYER_ATTACK_INTERVAL
      if (closest.hp <= 0) {
        let kept = 0
        for (let i = 0; i < enemies.length; i++) if (enemies[i].hp > 0) enemies[kept++] = enemies[i]
        enemies.length = kept
      }
    }
  }

  if (p.health <= 0) {
    game.over = true
    game.target = null
  }
}
