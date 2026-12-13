// Partida en red: el anfitrión corre la simulación y, varias veces por segundo, le manda a cada invitado una «foto» de lo
// que necesita para dibujar (los jugadores completos y, de enemigos y gemas, solo lo que está cerca de él). El invitado
// la vuelca en su propia copia de `Game` y la dibuja igual que si la corriera él.
import type { SoundId } from '../lib/audio'
import type { EnemyKind, Game, Player } from './engine'

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost']

/** Enemigos que se mandan: hasta tantas pantallas de distancia (alcanza para el minimapa) */
const ENEMY_REACH = 3
/** Gemas y muertos recientes: solo lo que está en pantalla, con este margen */
const NEAR_MARGIN = 200

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100
/** -Infinity no viaja en JSON */
const time = (n: number) => (Number.isFinite(n) ? r2(n) : -1e9)

type PlayerSnap = Omit<Player, 'input' | 'target' | 'sounds' | 'crit' | 'weapons' | 'projectiles' | 'kunais'> & {
  weapons: { id: Player['weapons'][number]['id']; level: number; firedAt: number; swings: Player['weapons'][number]['swings']; sigil: Player['weapons'][number]['sigil'] }[]
  projectiles: { x: number; y: number; vx: number; vy: number; angle: number; damage: number }[]
  kunais: { x: number; y: number; angle: number; speed: number; damage: number; phase: 'out' | 'back'; left: number }[]
}

export interface Snapshot {
  t: 's'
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
  /** De a 7: tipo, x, y, vida, vida máxima, fase, último golpe */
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
export function makeSnapshot(game: Game, to: Player, sounds: SoundId[], paused: boolean, pausedBy: string[]): Snapshot {
  const v = to.view
  const reachX = v.width * ENEMY_REACH
  const reachY = v.height * ENEMY_REACH
  const cx = v.x + v.width / 2
  const cy = v.y + v.height / 2
  const near = (x: number, y: number) => x > v.x - NEAR_MARGIN && x < v.x + v.width + NEAR_MARGIN && y > v.y - NEAR_MARGIN && y < v.y + v.height + NEAR_MARGIN
  const enemies: number[] = []
  for (const e of game.enemies) {
    if (Math.abs(e.x - cx) > reachX || Math.abs(e.y - cy) > reachY) continue
    enemies.push(KINDS.indexOf(e.kind), r1(e.x), r1(e.y), r1(e.hp), e.maxHp, r2(e.phase), time(e.hurtAt))
  }
  const gems: number[] = []
  for (const g of game.gems) if (near(g.x, g.y)) gems.push(r1(g.x), r1(g.y))
  const dying: number[] = []
  for (const d of game.dying) if (near(d.x, d.y)) dying.push(KINDS.indexOf(d.kind), r1(d.x), r1(d.y), r2(d.phase), r2(d.at))
  return {
    t: 's',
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

/** Vuelca la foto en la copia del invitado. `myId` es el jugador de esta pantalla. */
export function applySnapshot(game: Game, snap: Snapshot, myId: string): void {
  game.clock = snap.clock
  game.worldWidth = snap.worldWidth
  game.worldHeight = snap.worldHeight
  game.over = snap.over
  for (const kind of snap.seen) game.seen.add(kind)
  game.players = snap.players.map((s) => ({
    ...s,
    hurtAt: s.hurtAt,
    input: { dx: 0, dy: 0 },
    target: null,
    sounds: [],
    crit: 0,
    weapons: s.weapons.map((w) => ({ ...w, cooldown: 0, queue: [] })),
    projectiles: s.projectiles.map((d) => ({ ...d, hit: [] })),
    kunais: s.kunais.map((k) => ({ ...k, hit: [] })),
  }))
  game.player = game.players.find((p) => p.id === myId) ?? game.players[0]
  game.enemies = []
  for (let i = 0; i < snap.enemies.length; i += 7) {
    const a = snap.enemies
    game.enemies.push({ kind: KINDS[a[i]], x: a[i + 1], y: a[i + 2], hp: a[i + 3], maxHp: a[i + 4], phase: a[i + 5], hurtAt: a[i + 6], hitCooldown: 0, kx: 0, ky: 0 })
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

/** Del invitado al anfitrión */
export type GuestMessage =
  /** Teclas (dirección), clic (destino) y tamaño de su pantalla */
  | { t: 'in'; dx: number; dy: number; target: { x: number; y: number } | null; w: number; h: number }
  /** Eligió la mejora `i` */
  | { t: 'pick'; i: number }
  /** Abrió o cerró un menú (cuenta para la pausa compartida) */
  | { t: 'menu'; open: boolean }
