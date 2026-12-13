// Partida en red: el anfitrión corre la simulación y, varias veces por segundo, le manda a cada invitado una «foto» de lo
// que necesita para dibujar (los jugadores completos y, de enemigos y gemas, solo lo que está cerca de él). El invitado
// la vuelca en su propia copia de `Game` y la dibuja igual que si la corriera él.
import type { SoundId } from '../lib/audio'
import { followCamera, type EnemyKind, type Game, type Player } from './engine'

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost']

/** Enemigos que se mandan: hasta tantas pantallas de distancia (alcanza para el minimapa) */
const ENEMY_REACH = 3
/** Gemas y muertos recientes: solo lo que está en pantalla, con este margen */
const NEAR_MARGIN = 200

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100
/** -Infinity no viaja en JSON */
const time = (n: number) => (Number.isFinite(n) ? r2(n) : -1e9)

type PlayerSnap = Omit<Player, 'input' | 'remote' | 'target' | 'sounds' | 'crit' | 'weapons' | 'projectiles' | 'kunais'> & {
  weapons: { id: Player['weapons'][number]['id']; level: number; firedAt: number; swings: Player['weapons'][number]['swings']; sigil: Player['weapons'][number]['sigil'] }[]
  projectiles: { x: number; y: number; vx: number; vy: number; angle: number; damage: number }[]
  kunais: { x: number; y: number; angle: number; speed: number; damage: number; phase: 'out' | 'back'; left: number }[]
}

export interface Snapshot {
  t: 's'
  /** Número de foto: el canal rápido puede desordenarlas, y una vieja se descarta */
  n: number
  clock: number
  worldWidth: number
  worldHeight: number
  /** La partida está quieta (alguien eligiendo mejora o pausa compartida) */
  paused: boolean
  /** Quiénes tienen la pausa compartida puesta (nombres) */
  pausedBy: string[]
  over: boolean
  seen: EnemyKind[]
  players: PlayerSnap[]
  /** De a 8: id, tipo, x, y, vida, vida máxima, fase, último golpe */
  enemies: number[]
  /** De a 2: x, y */
  gems: number[]
  /** De a 2: x, y */
  chests: number[]
  /** De a 5: tipo, x, y, fase, cuándo murió */
  dying: number[]
  sounds: SoundId[]
}

function snapPlayer(p: Player): PlayerSnap {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    character: p.character,
    x: r1(p.x),
    y: r1(p.y),
    health: r1(p.health),
    xp: r2(p.xp),
    level: p.level,
    facing: p.facing,
    dirX: r2(p.dirX),
    dirY: r2(p.dirY),
    moving: p.moving,
    hurtAt: time(p.hurtAt),
    view: { x: r1(p.view.x), y: r1(p.view.y), width: p.view.width, height: p.view.height },
    pendingLevels: p.pendingLevels,
    choices: p.choices,
    kills: p.kills,
    damageDone: r1(p.damageDone),
    down: p.down,
    revive: r2(p.revive),
    passives: p.passives,
    weapons: p.weapons.map((w) => ({ id: w.id, level: w.level, firedAt: time(w.firedAt), swings: w.swings, sigil: w.sigil })),
    projectiles: p.projectiles.map((d) => ({ x: r1(d.x), y: r1(d.y), vx: r1(d.vx), vy: r1(d.vy), angle: r2(d.angle), damage: d.damage })),
    kunais: p.kunais.map((k) => ({ x: r1(k.x), y: r1(k.y), angle: r2(k.angle), speed: k.speed, damage: k.damage, phase: k.phase, left: r1(k.left) })),
    strikes: p.strikes,
    torches: p.torches,
    fires: p.fires,
    flashes: p.flashes,
  }
}

/** La foto de la partida para el jugador `to` */
export function makeSnapshot(game: Game, to: Player, n: number, sounds: SoundId[], paused: boolean, pausedBy: string[]): Snapshot {
  const v = to.view
  const reachX = v.width * ENEMY_REACH
  const reachY = v.height * ENEMY_REACH
  const cx = v.x + v.width / 2
  const cy = v.y + v.height / 2
  const near = (x: number, y: number) => x > v.x - NEAR_MARGIN && x < v.x + v.width + NEAR_MARGIN && y > v.y - NEAR_MARGIN && y < v.y + v.height + NEAR_MARGIN
  const enemies: number[] = []
  for (const e of game.enemies) {
    if (Math.abs(e.x - cx) > reachX || Math.abs(e.y - cy) > reachY) continue
    enemies.push(e.id, KINDS.indexOf(e.kind), r1(e.x), r1(e.y), r1(e.hp), e.maxHp, r2(e.phase), time(e.hurtAt))
  }
  const gems: number[] = []
  for (const g of game.gems) if (near(g.x, g.y)) gems.push(r1(g.x), r1(g.y))
  const dying: number[] = []
  for (const d of game.dying) if (near(d.x, d.y)) dying.push(KINDS.indexOf(d.kind), r1(d.x), r1(d.y), r2(d.phase), r2(d.at))
  return {
    t: 's',
    n,
    clock: r2(game.clock),
    worldWidth: game.worldWidth,
    worldHeight: game.worldHeight,
    paused,
    pausedBy,
    over: game.over,
    seen: [...game.seen],
    players: game.players.map(snapPlayer),
    enemies,
    gems,
    chests: game.chests.flatMap((c) => [r1(c.x), r1(c.y)]),
    dying,
    sounds,
  }
}

/**
 * Vuelca la foto en la copia del invitado. `myId` es el jugador de esta pantalla: su posición, hacia dónde mira y su
 * destino de clic son de esta pantalla (se mueve acá y se lo avisa al anfitrión), así que la foto no los pisa.
 */
export function applySnapshot(game: Game, snap: Snapshot, myId: string): void {
  const mine = game.players.find((p) => p.id === myId)
  game.clock = snap.clock
  game.worldWidth = snap.worldWidth
  game.worldHeight = snap.worldHeight
  game.over = snap.over
  for (const kind of snap.seen) game.seen.add(kind)
  game.players = snap.players.map((s) => {
    const p: Player = {
      ...s,
      input: { dx: 0, dy: 0 },
      remote: false,
      target: null,
      sounds: [],
      crit: 0,
      weapons: s.weapons.map((w) => ({ ...w, cooldown: 0, queue: [] })),
      projectiles: s.projectiles.map((d) => ({ ...d, hit: [] })),
      kunais: s.kunais.map((k) => ({ ...k, hit: [] })),
    }
    if (s.id === myId && mine) {
      p.x = mine.x
      p.y = mine.y
      p.facing = mine.facing
      p.dirX = mine.dirX
      p.dirY = mine.dirY
      p.moving = mine.moving
      p.target = mine.target
      p.input = mine.input
      p.view = mine.view
    }
    return p
  })
  game.player = game.players.find((p) => p.id === myId) ?? game.players[0]
  game.enemies = []
  for (let i = 0; i < snap.enemies.length; i += 8) {
    const a = snap.enemies
    game.enemies.push({ id: a[i], kind: KINDS[a[i + 1]], x: a[i + 2], y: a[i + 3], hp: a[i + 4], maxHp: a[i + 5], phase: a[i + 6], hurtAt: a[i + 7], hitCooldown: 0, kx: 0, ky: 0 })
  }
  game.gems = []
  for (let i = 0; i < snap.gems.length; i += 2) game.gems.push({ x: snap.gems[i], y: snap.gems[i + 1], value: 0 })
  game.chests = []
  for (let i = 0; i < snap.chests.length; i += 2) game.chests.push({ x: snap.chests[i], y: snap.chests[i + 1] })
  game.dying = []
  for (let i = 0; i < snap.dying.length; i += 5) {
    const a = snap.dying
    game.dying.push({ kind: KINDS[a[i]], x: a[i + 1], y: a[i + 2], phase: a[i + 3], at: a[i + 4] })
  }
}

/** El invitado dibuja este tanto atrás del anfitrión (dos fotos): así siempre tiene una foto antes y otra después */
const RENDER_DELAY = 0.1
/** Fotos que se guardan para interpolar */
const BUFFER = 8
/** Si la diferencia de relojes cambia más que esto (una pausa, una foto muy atrasada), se vuelve a medir de cero */
const RESYNC = 0.25

interface Frame {
  clock: number
  /** Posición de cada compañero (`p<id>`) y enemigo (`e<id>`) en esa foto */
  at: Map<string, { x: number; y: number }>
}

/**
 * Suavizado del invitado. Las fotos llegan cada ~50 ms y no siempre a tiempo: si se dibujaran tal cual, todo avanzaría a
 * saltitos. Se guardan las últimas y se dibuja un momento un poco anterior (`RENDER_DELAY`) según el reloj de la partida,
 * interpolando compañeros y enemigos entre las dos fotos que lo rodean. Flechas y kunais siguen con su velocidad desde la
 * última foto y el reloj (que anima todo lo demás) es ese mismo momento. El jugador propio no: se mueve en esta pantalla.
 */
export class Smoother {
  private frames: Frame[] = []
  /** Reloj de la partida menos el de esta pantalla (en segundos), medido y suavizado */
  private offset: number | null = null
  private base = new WeakMap<object, { x: number; y: number }>()

  /** Recién aplicada una foto (con `applySnapshot`) */
  onSnapshot(game: Game, now: number): void {
    const o = game.clock - now / 1000
    if (this.offset === null || Math.abs(o - this.offset) > RESYNC) this.offset = o
    // Las fotos que llegan tarde no adelantan el reloj: se toma la más adelantada, con un leve retroceso
    else this.offset = Math.max(o, this.offset - 0.002)
    const at = new Map<string, { x: number; y: number }>()
    for (const p of game.players) if (p !== game.player) at.set(`p${p.id}`, { x: p.x, y: p.y })
    for (const e of game.enemies) at.set(`e${e.id}`, { x: e.x, y: e.y })
    // Con la partida quieta el reloj no avanza: se reemplaza la última foto en vez de sumar otra igual
    if (this.frames.length && this.frames[this.frames.length - 1].clock >= game.clock) this.frames.pop()
    this.frames.push({ clock: game.clock, at })
    if (this.frames.length > BUFFER) this.frames.shift()
    for (const p of game.players) {
      for (const d of p.projectiles) this.base.set(d, { x: d.x, y: d.y })
      for (const k of p.kunais) this.base.set(k, { x: k.x, y: k.y })
    }
  }

  /** Cada cuadro, antes de dibujar */
  apply(game: Game, now: number): void {
    const frames = this.frames
    if (!frames.length || this.offset === null) return
    const latest = frames[frames.length - 1]
    // Momento que se dibuja: no antes de la foto más vieja ni después de la última
    const time = Math.max(frames[0].clock, Math.min(latest.clock, now / 1000 + this.offset - RENDER_DELAY))
    let i = frames.length - 1
    while (i > 0 && frames[i - 1].clock > time) i--
    const a = frames[Math.max(0, i - 1)]
    const b = frames[i]
    const span = b.clock - a.clock
    const alpha = span > 0 ? Math.max(0, Math.min(1, (time - a.clock) / span)) : 1
    const place = (key: string, o: { x: number; y: number }) => {
      const to = b.at.get(key)
      const from = a.at.get(key) ?? to
      // Lo que no está en la foto que se dibuja (apareció después) se ve donde dice la última
      if (!to || !from) return
      o.x = from.x + (to.x - from.x) * alpha
      o.y = from.y + (to.y - from.y) * alpha
    }
    for (const p of game.players) if (p !== game.player) place(`p${p.id}`, p)
    for (const e of game.enemies) place(`e${e.id}`, e)
    game.clock = time
    const t = time - latest.clock
    for (const p of game.players) {
      for (const d of p.projectiles) {
        const o = this.base.get(d)
        if (!o) continue
        d.x = o.x + d.vx * t
        d.y = o.y + d.vy * t
      }
      for (const k of p.kunais) {
        const o = this.base.get(k)
        if (!o) continue
        k.x = o.x + Math.cos(k.angle) * k.speed * t
        k.y = o.y + Math.sin(k.angle) * k.speed * t
      }
    }
    followCamera(game, game.player)
  }
}

/** Del invitado al anfitrión */
export type GuestMessage =
  /** Dónde está (se mueve en su navegador), hacia dónde mira y el tamaño de su pantalla; `n` ordena los avisos */
  | { t: 'in'; n: number; x: number; y: number; moving: boolean; facing: 1 | -1; dirX: number; dirY: number; w: number; h: number }
  /** Eligió la mejora `i` */
  | { t: 'pick'; i: number }
  /** Abrió o cerró un menú (cuenta para la pausa compartida) */
  | { t: 'menu'; open: boolean }
