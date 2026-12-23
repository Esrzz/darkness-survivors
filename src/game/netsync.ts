// Partida en red: el anfitrión corre la simulación y, varias veces por segundo, le manda a cada invitado una «foto» de lo
// que necesita para dibujar (los jugadores completos y, de enemigos y gemas, solo lo que está cerca de él). El invitado
// la vuelca en su propia copia de `Game` y la dibuja igual que si la corriera él.
import type { SoundId } from '../lib/audio'
import { ashore } from './obstacles'
import { contactOf, FEET, followCamera, heading, pruneHits, shotAt, walkSpeedOf, type DevAction, type EnemyKind, type Game, type Player, type SayKind } from './engine'
import { bonusOf, MASTERY_IDS, type Mastery, type PassiveId } from './upgrades'
import { moveSkull, type Echo, type Kunai } from './weapons'
import { deflateSync, inflateSync } from 'fflate'

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost', 'esqueleto', 'sepulturero', 'cerco', 'rey', 'cazador', 'arbol', 'ahogado', 'llorona']

/** Enemigos que se mandan: hasta tantas pantallas de distancia (alcanza para el minimapa) */
const ENEMY_REACH = 3
/** Gemas y muertos recientes: solo lo que está en pantalla, con este margen */
const NEAR_MARGIN = 200

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100
/** -Infinity no viaja en JSON */
const time = (n: number) => (Number.isFinite(n) ? r2(n) : -1e9)
/** Copia con los números a centésimas (los que no son finitos, como -Infinity, van como -1e9): achica la foto */
function rounded<T>(value: T): T {
  if (typeof value === 'number') return (Number.isFinite(value) ? r2(value) : -1e9) as T
  if (Array.isArray(value)) return value.map(rounded) as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = rounded(v)
    return out as T
  }
  return value
}

type PlayerSnap = Omit<Player, 'input' | 'remote' | 'target' | 'sounds' | 'crit' | 'mods' | 'weapons' | 'projectiles' | 'kunais' | 'echoes' | 'axes' | 'skulls' | 'balls' | 'bananas'> & {
  bananas: Omit<Player['bananas'][number], 'hit' | 'back'>[]
  balls: Omit<Player['balls'][number], 'last'>[]
  skulls: Omit<Player['skulls'][number], 'hitAt'>[]
  axes: Omit<Player['axes'][number], 'hit'>[]
  weapons: { id: Player['weapons'][number]['id']; level: number; firedAt: number; swings: Player['weapons'][number]['swings']; sigil: Player['weapons'][number]['sigil'] }[]
  projectiles: { x: number; y: number; vx: number; vy: number; angle: number; damage: number; compuesto?: boolean }[]
  kunais: { weapon: Kunai['weapon']; x: number; y: number; angle: number; speed: number; damage: number }[]
  echoes: { rey?: Echo['rey']; x: number; y: number; angle: number; speed: number; damage: number; size: number; left: number; range: number }[]
}

export interface Snapshot {
  t: 's'
  /** Número de foto: el canal rápido puede desordenarlas, y una vieja se descarta */
  n: number
  /** De qué partida es: la conexión sigue abierta al volver a intentar, y una foto atrasada de la anterior se descarta */
  run?: string
  clock: number
  worldWidth: number
  worldHeight: number
  /** La partida está quieta (alguien eligiendo mejora o pausa compartida) */
  paused: boolean
  /** Quiénes tienen la pausa compartida puesta (nombres) */
  pausedBy: string[]
  /** A quiénes se les cortó la conexión: la partida los espera (nombres) */
  waiting?: string[]
  over: boolean
  /** Partida de prueba (menú de desarrollo): no cuenta para nadie */
  dev?: boolean
  /** Velocidad de la partida, si no es la normal */
  speed?: number
  seen: EnemyKind[]
  players: PlayerSnap[]
  /** De a 8: id, tipo, x, y, vida, vida máxima, fase, último golpe */
  enemies: number[]
  /** Cazadores apuntando, de a 2: id del enemigo y cuándo empezó */
  aims?: number[]
  /** Élites: sus id */
  elites?: number[]
  /** Kunais clavados: de a tres números (id del enemigo, 1 si es gemelo, ángulo) */
  stuck?: number[]
  /** Flechas de cazadores cerca de su pantalla, de a 5: de dónde salió, velocidad y cuándo */
  shots?: number[]
  /** Raíces del Árbol maldito, de a 3: x, y, cuándo brotan */
  roots?: number[]
  /** Gritos de La Llorona, igual */
  wails?: number[]
  /** Maestría repartida por el mapa, de a 3: x, y, cuál (ver `MASTERY_IDS`) */
  relics?: number[]
  /** De a 2: x, y (azules) */
  gems: number[]
  /** Gemas rojas cerca de su pantalla: x, y de cada una */
  redGems?: number[]
  /** Todas las manzanas del mapa: x, y de cada una */
  apples?: number[]
  /** Todos los imanes del suelo: x, y de cada uno */
  magnets?: number[]
  /** Monedas del suelo cerca de su pantalla: x, y de cada una */
  coins?: number[]
  /** La Criatura y las monedas que ya se gastaron con ella */
  merchant?: Game['merchant']
  spent?: number
  stall?: string
  /** De a 2: x, y */
  chests: number[]
  /** De a 5: tipo, x, y, fase, cuándo murió */
  dying: number[]
  /** Golpes recientes cerca de su pantalla, de a 5: x, y, daño, crítico (0/1), cuándo */
  hits: number[]
  /** Marcas en el mapa de todos (multijugador) */
  marks?: Game['marks']
  /** Por qué borde cae la próxima oleada */
  wave?: number
  /** Mensajes rápidos de todos */
  says?: Game['says']
  /** Demora de cada invitado con el anfitrión, en ms (para la tabla de jugadores) */
  lag?: Record<string, number>
  sounds: SoundId[]
}

/**
 * Un jugador para la foto de quien mira con `near`: sus disparos, golpes y fuegos solo si caen cerca de esa pantalla
 * (en partidas largas eran la mayor parte de la foto y no se ven)
 */
function snapPlayer(p: Player, near: (x: number, y: number) => boolean): PlayerSnap {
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
    banned: p.banned,
    kills: p.kills,
    damageDone: r1(p.damageDone),
    weaponDamage: Object.fromEntries(Object.entries(p.weaponDamage).map(([k, v]) => [k, Math.round(v ?? 0)])),
    killsByKind: p.killsByKind,
    takenByKind: Object.fromEntries(Object.entries(p.takenByKind).map(([k, v]) => [k, Math.round(v ?? 0)])),
    lastHit: p.lastHit && { kind: p.lastHit.kind, damage: r1(p.lastHit.damage) },
    maxedLevels: p.maxedLevels,
    bosses: p.bosses,
    bossTimes: p.bossTimes,
    revives: p.revives,
    healed: Math.round(p.healed),
    critDamage: Math.round(p.critDamage),
    apples: p.apples,
    chests: p.chests,
    met: p.met,
    bought: p.bought,
    visit: p.visit,
    bestVisit: p.bestVisit,
    coins: r2(p.coins),
    shop: p.shop,
    mastery: p.mastery,
    relics: p.relics,
    finds: p.finds.map((f) => ({ ...f, at: r2(f.at) })),
    slowUntil: r2(p.slowUntil),
    stolen: Math.round(p.stolen),
    calmBest: r1(p.calmBest),
    gravesUsed: p.gravesUsed,
    shieldUntil: r2(p.shieldUntil),
    beerAt: r2(p.beerAt),
    ...(p.god === undefined ? {} : { god: p.god }),
    down: p.down,
    revive: r2(p.revive),
    downAt: r2(p.downAt),
    passives: p.passives,
    weapons: p.weapons.map((w) => ({ id: w.id, level: w.level, firedAt: time(w.firedAt), swings: rounded(w.swings), sigil: rounded(w.sigil), orbit: rounded(w.orbit) })),
    projectiles: p.projectiles.filter((d) => near(d.x, d.y)).map((d) => ({ x: r1(d.x), y: r1(d.y), vx: r1(d.vx), vy: r1(d.vy), angle: r2(d.angle), damage: r1(d.damage), ...(d.compuesto ? { compuesto: true } : {}) })),
    kunais: p.kunais.filter((k) => near(k.x, k.y)).map((k) => ({ weapon: k.weapon, x: r1(k.x), y: r1(k.y), angle: r2(k.angle), speed: r1(k.speed), damage: r1(k.damage) })),
    blasts: rounded(p.blasts.filter((b) => near(b.x, b.y))),
    bananas: p.bananas.map(({ hit: _hit, back: _back, ...b }) => rounded(b)),
    skulls: p.skulls.map(({ hitAt: _hitAt, ...k }) => rounded(k)),
    balls: p.balls.filter((b) => near(b.x, b.y)).map(({ last: _last, ...b }) => rounded(b)),
    axes: p.axes.filter((a) => near(a.x, a.y)).map(({ hit: _hit, ...a }) => rounded(a)),
    echoes: p.echoes.filter((e) => near(e.x, e.y) || !!e.rey).map((e) => ({ ...(e.rey ? { rey: rounded(e.rey) } : {}), x: r1(e.x), y: r1(e.y), angle: r2(e.angle), speed: r1(e.speed), damage: r1(e.damage), size: r2(e.size), left: r1(e.left), range: r1(e.range) })),
    strikes: rounded(p.strikes.filter((s) => near(s.x, s.y))),
    torches: rounded(p.torches.filter((t) => near(t.toX, t.toY) || near(t.fromX, t.fromY))),
    fires: rounded(p.fires.filter((f) => near(f.x, f.y))),
    trail: rounded(p.trail.filter((f) => near(f.x, f.y))),
    flashes: p.flashes,
  }
}

/** La foto de la partida para el jugador `to` */
export function makeSnapshot(game: Game, to: Player, n: number, sounds: SoundId[], paused: boolean, pausedBy: string[], waiting: string[] = []): Snapshot {
  const v = to.view
  const reachX = v.width * ENEMY_REACH
  const reachY = v.height * ENEMY_REACH
  const cx = v.x + v.width / 2
  const cy = v.y + v.height / 2
  const near = (x: number, y: number) => x > v.x - NEAR_MARGIN && x < v.x + v.width + NEAR_MARGIN && y > v.y - NEAR_MARGIN && y < v.y + v.height + NEAR_MARGIN
  const enemies: number[] = []
  const aims: number[] = []
  const stuck: number[] = []
  const elites: number[] = []
  for (const e of game.enemies) {
    if (Math.abs(e.x - cx) > reachX || Math.abs(e.y - cy) > reachY) continue
    enemies.push(e.id, KINDS.indexOf(e.kind), r1(e.x), r1(e.y), r1(e.hp), e.maxHp, r2(e.phase), time(e.hurtAt))
    if (e.aimAt !== undefined) aims.push(e.id & 0xffff, r2(e.aimAt))
    if (e.elite) elites.push(e.id & 0xffff)
    if (e.stuck) for (const s of e.stuck) stuck.push(e.id & 0xffff, s.weapon === 'gemelos' ? 1 : 0, r2(s.angle))
  }
  const gems: number[] = []
  const redGems: number[] = []
  for (const g of game.gems) if (near(g.x, g.y)) (g.red ? redGems : gems).push(r1(g.x), r1(g.y))
  const dying: number[] = []
  for (const d of game.dying) if (near(d.x, d.y)) dying.push(KINDS.indexOf(d.kind), r1(d.x), r1(d.y), r2(d.phase), r2(d.at))
  // Golpes de los últimos instantes (el invitado los junta con los que ya tenía); los más nuevos, como mucho HITS_PER_SNAP
  const hits: number[] = []
  for (let i = game.hits.length - 1; i >= 0 && hits.length < HITS_PER_SNAP * 5; i--) {
    const h = game.hits[i]
    if (game.clock - h.at > HIT_WINDOW) break
    if (near(h.x, h.y)) hits.push(r1(h.x), r1(h.y), Math.round(h.amount), h.crit ? 1 : 0, h.at)
  }
  return {
    t: 's',
    n,
    // Al milisegundo: con 45 fotos por segundo, redondear a centésimas haría temblar la interpolación
    clock: Math.round(game.clock * 1000) / 1000,
    worldWidth: game.worldWidth,
    worldHeight: game.worldHeight,
    paused,
    pausedBy,
    ...(waiting.length ? { waiting } : {}),
    over: game.over,
    ...(game.dev ? { dev: true } : {}),
    ...(game.speed !== 1 ? { speed: game.speed } : {}),
    wave: game.waveEdge,
    seen: [...game.seen],
    players: game.players.map((p) => snapPlayer(p, near)),
    enemies,
    gems,
    chests: game.chests.flatMap((c) => [r1(c.x), r1(c.y)]),
    redGems,
    // Todas (son pocas, con tope): el invitado también las ve en su minimapa
    apples: game.apples.flatMap((a) => [r1(a.x), r1(a.y)]),
    magnets: game.magnets.flatMap((a) => [r1(a.x), r1(a.y)]),
    coins: game.coins.filter((a) => near(a.x, a.y)).flatMap((a) => [r1(a.x), r1(a.y)]),
    ...(game.merchant ? { merchant: { ...game.merchant, x: r1(game.merchant.x), y: r1(game.merchant.y), along: 0, rest: 0, walk: 0, greet: r2(game.merchant.greet), gone: r2(game.merchant.gone) } } : {}),
    ...(game.spent ? { spent: game.spent } : {}),
    ...(game.stall ? { stall: game.stall } : {}),
    dying,
    hits,
    ...(game.marks.length ? { marks: game.marks.map((m) => ({ ...m, x: r1(m.x), y: r1(m.y), at: r2(m.at) })) } : {}),
    ...(aims.length ? { aims } : {}),
    ...(stuck.length ? { stuck } : {}),
    ...(elites.length ? { elites } : {}),
    ...(game.shots.length ? { shots: game.shots.filter((s) => { const at = shotAt(s, game.clock); return near(at.x, at.y) }).flatMap((s) => [r1(s.x), r1(s.y), r1(s.vx), r1(s.vy), r2(s.at)]) } : {}),
    ...(game.roots.length ? { roots: game.roots.flatMap((r) => [r1(r.x), r1(r.y), r2(r.at)]) } : {}),
    ...(game.wails.length ? { wails: game.wails.flatMap((w) => [r1(w.x), r1(w.y), r2(w.at)]) } : {}),
    relics: game.relics.flatMap((r) => [Math.round(r.x), Math.round(r.y), MASTERY_IDS.indexOf(r.id)]),
    ...(game.says.length ? { says: game.says.map((s) => ({ ...s, at: r2(s.at) })) } : {}),
    sounds,
  }
}

/**
 * Vuelca la foto en la copia del invitado. `myId` es el jugador de esta pantalla: su posición, hacia dónde mira y su
 * destino de clic son de esta pantalla (se mueve acá y se lo avisa al anfitrión), así que la foto no los pisa.
 */
export function applySnapshot(game: Game, snap: Snapshot, myId: string): { x: number; y: number } | null {
  const mine = game.players.find((p) => p.id === myId)
  /** Dónde cree el anfitrión que está este jugador (atrasado por la red): desde ahí salieron sus disparos */
  let hostMe: { x: number; y: number } | null = null
  game.clock = snap.clock
  game.worldWidth = snap.worldWidth
  game.worldHeight = snap.worldHeight
  game.over = snap.over
  game.speed = snap.speed ?? 1
  game.waveEdge = snap.wave ?? 0
  if (snap.dev) game.dev = true
  for (const kind of snap.seen) game.seen.add(kind)
  game.players = snap.players.map((s) => {
    const p: Player = {
      ...s,
      input: { dx: 0, dy: 0 },
      remote: false,
      target: null,
      sounds: [],
      crit: 0,
      mods: bonusOf(s),
      weapons: s.weapons.map((w) => ({ ...w, cooldown: 0, queue: [], erased: true })),
      projectiles: s.projectiles.map((d) => ({ ...d, hit: [], pierce: 0 })),
      kunais: s.kunais.map((k) => ({ ...k, hit: [], pierce: 0 })),
      echoes: s.echoes.map((e) => ({ ...e, hit: [], pierce: 0 })),
      axes: s.axes.map((a) => ({ ...a, hit: [] })),
      balls: (s.balls ?? []).map((b) => ({ ...b, last: null })),
      blasts: s.blasts ?? [],
      bananas: (s.bananas ?? []).map((b) => ({ ...b, hit: [], back: false })),
      skulls: s.skulls.map((k) => ({ ...k, hitAt: new Map() })),
    }
    if (s.id === myId && mine) {
      hostMe = { x: s.x, y: s.y }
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
  const aims = snap.aims ?? []
  for (let i = 0; i < aims.length; i += 2) {
    const e = game.enemies.find((x) => x.id === aims[i])
    if (e) e.aimAt = aims[i + 1]
  }
  for (const id of snap.elites ?? []) {
    const e = game.enemies.find((x) => x.id === id)
    if (e) e.elite = true
  }
  const stuck = snap.stuck ?? []
  if (stuck.length) {
    const byId = new Map(game.enemies.map((e) => [e.id, e]))
    for (let i = 0; i < stuck.length; i += 3) {
      const e = byId.get(stuck[i])
      if (e) (e.stuck ??= []).push({ by: null, weapon: stuck[i + 1] ? 'gemelos' : 'kunai', angle: stuck[i + 2] })
    }
  }
  game.shots = []
  const shots = snap.shots ?? []
  for (let i = 0; i < shots.length; i += 5) game.shots.push({ x: shots[i], y: shots[i + 1], vx: shots[i + 2], vy: shots[i + 3], at: shots[i + 4] })
  game.roots = []
  const roots = snap.roots ?? []
  for (let i = 0; i < roots.length; i += 3) game.roots.push({ x: roots[i], y: roots[i + 1], at: roots[i + 2] })
  game.wails = []
  const wails = snap.wails ?? []
  for (let i = 0; i < wails.length; i += 3) game.wails.push({ x: wails[i], y: wails[i + 1], at: wails[i + 2] })
  game.relics = []
  const relics = snap.relics ?? []
  for (let i = 0; i < relics.length; i += 3) game.relics.push({ x: relics[i], y: relics[i + 1], id: MASTERY_IDS[relics[i + 2]] })
  game.gems = []
  for (let i = 0; i < snap.gems.length; i += 2) game.gems.push({ x: snap.gems[i], y: snap.gems[i + 1], value: 0 })
  const redGems = snap.redGems ?? []
  for (let i = 0; i < redGems.length; i += 2) game.gems.push({ x: redGems[i], y: redGems[i + 1], value: 0, red: true })
  game.apples = []
  const apples = snap.apples ?? []
  for (let i = 0; i < apples.length; i += 2) game.apples.push({ x: apples[i], y: apples[i + 1] })
  game.magnets = []
  const magnets = snap.magnets ?? []
  for (let i = 0; i < magnets.length; i += 2) game.magnets.push({ x: magnets[i], y: magnets[i + 1] })
  game.coins = []
  const coins = snap.coins ?? []
  for (let i = 0; i < coins.length; i += 2) game.coins.push({ x: coins[i], y: coins[i + 1] })
  game.merchant = snap.merchant ?? null
  game.spent = snap.spent ?? 0
  game.stall = snap.stall ?? null
  game.chests = []
  for (let i = 0; i < snap.chests.length; i += 2) game.chests.push({ x: snap.chests[i], y: snap.chests[i + 1] })
  game.dying = []
  for (let i = 0; i < snap.dying.length; i += 5) {
    const a = snap.dying
    game.dying.push({ kind: KINDS[a[i]], x: a[i + 1], y: a[i + 2], phase: a[i + 3], at: a[i + 4] })
  }
  // Golpes: se suman los que no se tenían (llegan en varias fotos seguidas), en orden, y se descartan los viejos
  const fresh: Game['hits'] = []
  for (let i = 0; i < snap.hits.length; i += 5) {
    const a = snap.hits
    const hit = { x: a[i], y: a[i + 1], amount: a[i + 2], crit: a[i + 3] === 1, at: a[i + 4] }
    if (!game.hits.some((h) => h.x === hit.x && h.y === hit.y && h.amount === hit.amount && Math.abs(h.at - hit.at) < 0.003)) fresh.push(hit)
  }
  if (fresh.length) game.hits = [...game.hits, ...fresh.reverse()].sort((a, b) => a.at - b.at)
  game.marks = snap.marks ?? []
  game.says = snap.says ?? []
  pruneHits(game)
  return hostMe
}

/**
 * El invitado dibuja este tanto atrás del anfitrión. Es menos que el tiempo entre fotos (~22 ms), así que a veces no hay
 * una foto "después": entonces se sigue el movimiento de las dos últimas un poco hacia adelante (`MAX_EXTRAPOLATE`).
 */
const RENDER_DELAY = 0.02
/** Hasta cuánto se adelanta el movimiento sin foto nueva (si se pierden varias, todo se queda quieto después de esto) */
const MAX_EXTRAPOLATE = 0.1
/** Los enemigos se dibujan en el presente: como mucho tanto más adelante que la última foto */
const MAX_AHEAD = 0.3
/** Ritmo con que un enemigo se desliza a la posición corregida (por segundo) y distancia desde la que salta directo */
const CORRECTION = 18
const SNAP_DISTANCE = 120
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
  private base = new WeakMap<object, { x: number; y: number; left?: number; vx?: number; vy?: number; age?: number }>()
  /** Ida y vuelta con el anfitrión (segundos), medida con pings */
  private rtt = 0.06
  /** Enemigos: dónde se dibujó cada uno el cuadro anterior (para corregir de a poco al llegar cada foto) */
  private shown = new Map<number, { x: number; y: number }>()
  private lastApply = 0
  /** Velocidad de la partida con que se midió `offset`: el reloj de la partida corre tantas veces más rápido que el real */
  private speed = 1

  setRtt(seconds: number): void {
    this.rtt = Math.max(0, Math.min(1, seconds))
  }

  /** Recién aplicada una foto (con `applySnapshot`); `hostMe` es dónde el anfitrión cree que está este jugador */
  onSnapshot(game: Game, now: number, hostMe: { x: number; y: number } | null): void {
    if (game.speed !== this.speed) {
      this.speed = game.speed
      this.offset = null
    }
    const o = game.clock - (now / 1000) * this.speed
    if (this.offset === null || Math.abs(o - this.offset) > RESYNC * this.speed) this.offset = o
    // Las fotos que llegan tarde no adelantan el reloj: se toma la más adelantada, con un leve retroceso
    else this.offset = Math.max(o, this.offset - 0.002 * this.speed)
    const at = new Map<string, { x: number; y: number }>()
    for (const p of game.players) if (p !== game.player) at.set(`p${p.id}`, { x: p.x, y: p.y })
    for (const e of game.enemies) at.set(`e${e.id}`, { x: e.x, y: e.y })
    // Con la partida quieta el reloj no avanza: se reemplaza la última foto en vez de sumar otra igual
    if (this.frames.length && this.frames[this.frames.length - 1].clock >= game.clock) this.frames.pop()
    this.frames.push({ clock: game.clock, at })
    if (this.frames.length > BUFFER) this.frames.shift()
    // Los disparos propios salieron de donde el anfitrión creía que estaba este jugador: se corren a donde está en esta
    // pantalla (si no, salen desde atrás al caminar)
    const me = game.player
    const shiftX = hostMe ? me.x - hostMe.x : 0
    const shiftY = hostMe ? me.y - hostMe.y : 0
    for (const p of game.players) {
      const own = p === me
      for (const d of p.projectiles) this.base.set(d, own ? { x: d.x + shiftX, y: d.y + shiftY } : { x: d.x, y: d.y })
      for (const k of p.kunais) this.base.set(k, own ? { x: k.x + shiftX, y: k.y + shiftY } : { x: k.x, y: k.y })
      for (const e of p.echoes) this.base.set(e, own && !e.rey ? { x: e.x + shiftX, y: e.y + shiftY, left: e.left } : { x: e.x, y: e.y, left: e.left })
      for (const b of p.balls) this.base.set(b, own ? { x: b.x + shiftX, y: b.y + shiftY, age: b.age } : { x: b.x, y: b.y, age: b.age })
      for (const a of p.axes) this.base.set(a, own ? { x: a.x + shiftX, y: a.y + shiftY } : { x: a.x, y: a.y })
      for (const k of p.skulls) this.base.set(k, { x: k.x + (own ? shiftX : 0), y: k.y + (own ? shiftY : 0), vx: k.vx, vy: k.vy, age: k.age })
      if (own) {
        for (const b of p.bananas) {
          b.x += shiftX
          b.y += shiftY
        }
        for (const t of p.torches) {
          t.fromX += shiftX
          t.fromY += shiftY
        }
      }
    }
    // Los que ya no están en la foto se olvidan
    const alive = new Set(game.enemies.map((e) => e.id))
    for (const id of this.shown.keys()) if (!alive.has(id)) this.shown.delete(id)
  }

  /**
   * Cada cuadro, antes de dibujar. Los compañeros se dibujan un poco en el pasado (interpolados entre fotos). Los
   * enemigos, en el presente: caminan derecho hacia el jugador más cercano a una velocidad conocida, así que se los hace
   * avanzar desde la última foto lo que caminaron desde entonces (más la demora de la red) y se corrige de a poco al
   * llegar cada foto. El reloj (animaciones, tajos, flechas y kunais) también es el presente. `paused`: la partida está
   * quieta y nada avanza.
   */
  apply(game: Game, now: number, paused = false): void {
    const frames = this.frames
    if (!frames.length || this.offset === null) return
    const latest = frames[frames.length - 1]
    const frameDt = this.lastApply ? Math.min(0.1, (now - this.lastApply) / 1000) : 0
    this.lastApply = now

    // Compañeros: un momento un poco anterior, interpolado entre las dos fotos que lo rodean
    const delayed = paused ? latest.clock : Math.max(frames[0].clock, Math.min(latest.clock + MAX_EXTRAPOLATE * this.speed, (now / 1000) * this.speed + this.offset - RENDER_DELAY * this.speed))
    let i = frames.length - 1
    while (i > 0 && frames[i - 1].clock > delayed) i--
    const a = frames[Math.max(0, i - 1)]
    const b = frames[i]
    const span = b.clock - a.clock
    const alpha = span > 0 ? Math.max(0, (delayed - a.clock) / span) : 1
    for (const p of game.players) {
      if (p === game.player) continue
      const key = `p${p.id}`
      const to = b.at.get(key)
      const from = a.at.get(key) ?? to
      if (!to || !from) continue
      p.x = from.x + (to.x - from.x) * alpha
      p.y = from.y + (to.y - from.y) * alpha
    }

    // El presente del anfitrión: su reloj de la última foto más lo que pasó desde entonces y la ida de la red
    const present = paused ? latest.clock : Math.max(latest.clock, Math.min(latest.clock + MAX_AHEAD * this.speed, (now / 1000) * this.speed + this.offset + (this.rtt / 2) * this.speed))
    const ahead = present - latest.clock
    const targets = game.players.filter((p) => !p.down)
    const walk = Object.fromEntries(KINDS.map((kind) => [kind, walkSpeedOf(kind, present)])) as Record<EnemyKind, number>
    const ease = 1 - Math.exp(-CORRECTION * this.speed * frameDt)
    for (const e of game.enemies) {
      const from = latest.at.get(`e${e.id}`)
      if (!from) continue
      // Hacia el jugador más cercano, sin pasar del contacto
      let x = from.x
      let y = from.y
      let best: Player | null = null
      let bestD = Infinity
      for (const p of targets) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2
        if (d < bestD) {
          bestD = d
          best = p
        }
      }
      // (el cazador que está apuntando no camina)
      if (best && ahead > 0 && e.aimAt === undefined) {
        const d = Math.sqrt(bestD)
        const step = Math.min(Math.max(0, d - contactOf(e.kind)), walk[e.kind] * ahead)
        if (d > 0) {
          const to = heading(e, best.x - x, best.y - y, d, present)
          x += to.x * step
          y += to.y * step
          // Los que caminan no cruzan los obstáculos (en el anfitrión, las rodean)
          if (e.kind !== 'cuervo' && e.kind !== 'ghost' && e.kind !== 'llorona' && e.kind !== 'ahogado' && e.kind !== 'cerco') {
            const dry = { x, y }
            if (ashore(game, dry, FEET, 6)) ({ x, y } = dry)
          }
        }
      }
      // Corrección suave: si la foto nueva lo pone en otro lado, se desliza hasta ahí (salvo que esté muy lejos)
      const was = this.shown.get(e.id)
      if (was && Math.hypot(x - was.x, y - was.y) < SNAP_DISTANCE && !paused) {
        was.x += (x - was.x) * ease
        was.y += (y - was.y) * ease
      } else this.shown.set(e.id, { x, y })
      const shown = this.shown.get(e.id)!
      e.x = shown.x
      e.y = shown.y
    }

    game.clock = present
    const t = present - latest.clock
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
      for (const e of p.echoes) {
        const o = this.base.get(e)
        if (!o) continue
        // El eco del rey se dibuja según lo que recorrió (ver `reyEchoPoints`)
        if (e.rey) {
          e.left = Math.max(0, (o.left ?? e.left) - e.speed * t)
          continue
        }
        const move = Math.min(e.left, e.speed * t)
        e.x = o.x + Math.cos(e.angle) * move
        e.y = o.y + Math.sin(e.angle) * move
      }
      // Las calaveras rebotan en los bordes de la pantalla de quien las lanzó, igual que en el motor
      for (const k of p.skulls) {
        const o = this.base.get(k)
        if (!o) continue
        Object.assign(k, { x: o.x, y: o.y, vx: o.vx, vy: o.vy, age: (o.age ?? 0) + t })
        moveSkull(k, p.view, t)
      }
      for (const b of p.balls) {
        const o = this.base.get(b)
        if (!o) continue
        b.x = o.x + b.vx * t
        b.y = o.y + b.vy * t
        b.age = (o.age ?? 0) + t
      }
      for (const a of p.axes) {
        const o = this.base.get(a)
        if (!o) continue
        a.x = o.x + a.vx * t
        a.y = o.y + a.vy * t + (a.gravity * t * t) / 2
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
  /** Gastó un reroll: vuelve a sortear sus mejoras */
  | { t: 'reroll' }
  /** Descarta la mejora `i`: no vuelve a salir en la partida */
  | { t: 'banish'; i: number }
  /** Mensaje rápido */
  | { t: 'say'; k: SayKind }
  /** Con la Criatura: hablarle, abrir la tienda propia (su personaje), comprar un nivel de una pasiva o cerrar */
  | { t: 'criatura'; k: 'hablar' | 'tienda' | 'comprar' | 'cerrar'; id?: PassiveId }
  /** Menú de desarrollo: el anfitrión aplica el cambio a quien lo pidió */
  | { t: 'dev'; a: DevAction }
  /** Las pasivas que compró en la tienda y la maestría de su personaje (las manda al empezar) */
  | { t: 'shop'; passives: { id: string; level: number }[]; mastery?: Mastery }
  /** Abrió o cerró un menú (cuenta para la pausa compartida) */
  | { t: 'menu'; open: boolean }
  /** Para medir la demora: quien lo recibe lo devuelve tal cual como `pong` (lo usan los dos lados) */
  | { t: 'ping'; c: number }
  | { t: 'pong'; c: number }
  /** Marcó un lugar del mapa (rueda del mouse) */
  | { t: 'mark'; x: number; y: number }

/** Del anfitrión al invitado, aparte de las fotos */
export type HostMessage = { t: 'pong'; c: number } | { t: 'ping'; c: number }

// ---------- Fotos en binario ----------
// La foto viaja como bytes: un JSON chico con los jugadores y el estado general, y después los enemigos, las gemas y los
// recién muertos empaquetados (10, 4 y 7 bytes cada uno, en vez de ~40 en texto). Las posiciones van al píxel, que la
// interpolación suaviza; los tiempos de golpe y muerte, como milisegundos desde la foto. Del enemigo viaja lo que hace
// falta para dibujarlo: su id (los 16 bits de abajo alcanzan para distinguir a los vivos), tipo y fase de animación en
// un byte, la vida como fracción (para la barra) y la vida máxima (hasta 255).

const VERSION = 6
/** Golpes por foto como mucho, y de hace cuánto (s): con unas 45 fotos por segundo, cada golpe viaja en varias */
const HITS_PER_SNAP = 60
const HIT_WINDOW = 0.12
const NO_TIME = 255
const u16 = (n: number) => Math.max(0, Math.min(65535, Math.round(n)))
/** Cuánto pasó desde `at` hasta `clock`, en ms (0-254); 255 si fue hace más o nunca. `unit`: ms por paso (los muertos, de a 2) */
const age = (clock: number, at: number, unit = 1) => {
  const ms = Math.round(((clock - at) * 1000) / unit)
  return ms >= 0 && ms < NO_TIME ? ms : NO_TIME
}

export function encodeRaw(snap: Snapshot): ArrayBuffer {
  const { enemies, gems, dying, hits, ...rest } = snap
  const json = new TextEncoder().encode(JSON.stringify(rest))
  const ne = enemies.length / 8
  const ng = gems.length / 2
  const nd = dying.length / 5
  const nh = hits.length / 5
  const buffer = new ArrayBuffer(1 + 4 + json.length + 2 + ne * 10 + 2 + ng * 4 + 2 + nd * 7 + 2 + nh * 10)
  const view = new DataView(buffer)
  let o = 0
  view.setUint8(o, VERSION)
  view.setUint32(o + 1, json.length)
  o += 5
  new Uint8Array(buffer, o, json.length).set(json)
  o += json.length
  view.setUint16(o, ne)
  o += 2
  for (let i = 0; i < enemies.length; i += 8) {
    const maxHp = Math.max(1, enemies[i + 5])
    view.setUint16(o, enemies[i] & 0xffff)
    // Tipo en los 4 bits de arriba (hasta 16 tipos), fase de animación (0-1) en los 4 de abajo
    view.setUint8(o + 2, (enemies[i + 1] << 4) | Math.round(Math.min(1, Math.max(0, enemies[i + 6])) * 15))
    view.setUint16(o + 3, u16(enemies[i + 2]))
    view.setUint16(o + 5, u16(enemies[i + 3]))
    view.setUint8(o + 7, Math.round(Math.min(1, Math.max(0, enemies[i + 4] / maxHp)) * 255))
    view.setUint8(o + 8, Math.min(255, Math.round(maxHp)))
    view.setUint8(o + 9, age(snap.clock, enemies[i + 7]))
    o += 10
  }
  view.setUint16(o, ng)
  o += 2
  for (let i = 0; i < gems.length; i += 2) {
    view.setUint16(o, u16(gems[i]))
    view.setUint16(o + 2, u16(gems[i + 1]))
    o += 4
  }
  view.setUint16(o, nd)
  o += 2
  for (let i = 0; i < dying.length; i += 5) {
    view.setUint8(o, dying[i])
    view.setUint16(o + 1, u16(dying[i + 1]))
    view.setUint16(o + 3, u16(dying[i + 2]))
    view.setUint8(o + 5, Math.round(Math.min(1, Math.max(0, dying[i + 3])) * 255))
    view.setUint8(o + 6, age(snap.clock, dying[i + 4], 2))
    o += 7
  }
  view.setUint16(o, nh)
  o += 2
  for (let i = 0; i < hits.length; i += 5) {
    view.setUint16(o, u16(hits[i]))
    view.setUint16(o + 2, u16(hits[i + 1]))
    view.setUint32(o + 4, Math.max(0, Math.min(4294967295, hits[i + 2])))
    view.setUint8(o + 8, hits[i + 3])
    view.setUint8(o + 9, age(snap.clock, hits[i + 4]))
    o += 10
  }
  return buffer
}

/** null si no es una foto (o es de otra versión) */
function decodeRaw(buffer: ArrayBuffer): Snapshot | null {
  try {
    const view = new DataView(buffer)
    if (view.getUint8(0) !== VERSION) return null
    const length = view.getUint32(1)
    let o = 5
    const rest = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, o, length))) as Omit<Snapshot, 'enemies' | 'gems' | 'dying' | 'hits'>
    o += length
    const clock = rest.clock
    const time = (ms: number) => (ms === NO_TIME ? -1e9 : clock - ms / 1000)
    const enemies: number[] = []
    const ne = view.getUint16(o)
    o += 2
    for (let i = 0; i < ne; i++, o += 10) {
      const kindPhase = view.getUint8(o + 2)
      const maxHp = view.getUint8(o + 8)
      enemies.push(view.getUint16(o), kindPhase >> 4, view.getUint16(o + 3), view.getUint16(o + 5), (view.getUint8(o + 7) / 255) * maxHp, maxHp, (kindPhase & 15) / 15, time(view.getUint8(o + 9)))
    }
    const gems: number[] = []
    const ng = view.getUint16(o)
    o += 2
    for (let i = 0; i < ng; i++, o += 4) gems.push(view.getUint16(o), view.getUint16(o + 2))
    const dying: number[] = []
    const nd = view.getUint16(o)
    o += 2
    for (let i = 0; i < nd; i++, o += 7) {
      const ms = view.getUint8(o + 6)
      dying.push(view.getUint8(o), view.getUint16(o + 1), view.getUint16(o + 3), view.getUint8(o + 5) / 255, ms === NO_TIME ? -1e9 : clock - (ms * 2) / 1000)
    }
    const hits: number[] = []
    const nh = view.getUint16(o)
    o += 2
    for (let i = 0; i < nh; i++, o += 10) hits.push(view.getUint16(o), view.getUint16(o + 2), view.getUint32(o + 4), view.getUint8(o + 8), time(view.getUint8(o + 9)))
    return { ...rest, enemies, gems, dying, hits }
  } catch {
    return null
  }
}

/** La foto en bytes y comprimida (achica de 2 a 5 veces: las fotos grandes se partían en pedazos y se perdían) */
export function encodeSnapshot(snap: Snapshot): ArrayBuffer {
  const packed = deflateSync(new Uint8Array(encodeRaw(snap)), { level: 3 })
  return packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer
}

export function decodeSnapshot(buffer: ArrayBuffer): Snapshot | null {
  try {
    const raw = inflateSync(new Uint8Array(buffer))
    return decodeRaw(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer)
  } catch {
    return null
  }
}
