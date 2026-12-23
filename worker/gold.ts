// Oro en vivo y control de usuarios (un solo Durable Object): cada jugador con el juego abierto deja una conexión. El
// desarrollador da o quita oro, cambia logros, pasivas, personajes y demás, toca la partida en curso, borra récords y
// bloquea cuentas; el navegador del usuario lo aplica en el momento y, si no está, lo de la cuenta espera a que entre.
import { dayOf } from '../shared/daily'
import { cleanMission, isBaseMission, MISSIONS_MAX, missionsFor, type MissionDef } from '../shared/missions'
import { DurableObject } from 'cloudflare:workers'
import { REWARD_DISCORD } from '../shared/account'
import { profileRef } from '../shared/profile'
import { ROOM_CODE_LENGTH, ROOM_CODE_LETTERS } from '../shared/room'
import {
  FRIENDS_MAX,
  GOLD_ADMIN,
  GOLD_MAX,
  GOLD_MIN,
  GOLD_NOTE_MAX,
  isDiscordId,
  type Friend,
  type FriendNote,
  type Role,
  type AdminOp,
  type GoldClientMessage,
  type GoldServerMessage,
  type GoldUser,
  type LogAction,
  type LogEntry,
  type RunOp,
  type UserState,
} from '../shared/gold'
import type { Accounts } from './accounts'
import { Flood } from './limit'
import type { Ranking } from './index'

export interface GoldEnv {
  ACCOUNTS: DurableObjectNamespace<Accounts>
  RANKING: DurableObjectNamespace<Ranking>
}

/** Cuentas a las que se les puede mandar algo aunque no estén conectadas: las de Discord y las propias */
const ACCOUNT_ID = /^(\d{5,25}|ds-[0-9a-f-]{36})$/

/** Lo que cada conexión lleva pegado, una vez comprobado quién es */
interface Seat {
  id: string
  name: string
  guest: boolean
  coins: number | null
  joined: number
  /** Solo el desarrollador: el usuario que está mirando */
  watch?: string | null
  /** Solo el desarrollador: tiene abierto el panel de Usuarios (la lista se lee y se manda solo a esos) */
  list?: boolean
  /** Está en una partida */
  playing?: boolean
  /** Desde cuándo */
  since?: number
  /** Navegador desde el que entró: la cuenta se usa en uno solo a la vez */
  device?: string
}

/** Los cambios seguidos de los jugadores se juntan en un solo envío de la lista de usuarios */
const LIST_EVERY = 2000
/** Después de mirar un aviso de monedas, cuánto más tiene que sumar para volver a avisar */
const GAIN_AGAIN = 30_000
/** Cada cuánto se puede invitar a la misma persona */
const INVITE_EVERY = 5000
/** Cuánto historial se guarda, y cuánto se junta lo que se le toca seguido a una partida */
const LOG_MAX = 1000
const LOG_SHOWN = 300
const LOG_RUN_MS = 10 * 60 * 1000

/** Lo que se espera a que una conexión nueva diga quién es, y cuántas pueden estar esperando a la vez */
const HELLO_MS = 20_000
const WAITING_MAX = 300
/** Lo más que se guarda de tiempo jugado sin usar (para el ranking, ver `spendPlay`), en segundos */
const PLAY_MAX = 12 * 60 * 60

const nobody = (id: string): GoldUser => ({ id, name: '', coins: null, online: false, playing: false, seen: null, pending: 0, banned: false, role: null, full: false, gain: null })

const clean = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)
const validCoins = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= GOLD_MIN && value <= Number.MAX_SAFE_INTEGER
const word = (value: unknown) => typeof value === 'string' && /^[a-z0-9-]{1,40}$/i.test(value)
const int = (value: unknown, min: number, max: number) => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max

/** Que tenga la forma de un cambio de cuenta (lo demás lo revisa el juego al aplicarlo) */
function validOp(op: AdminOp): boolean {
  if (!op || typeof op !== 'object') return false
  switch (op.k) {
    case 'achievement':
    case 'character':
      return word(op.id) && typeof op.on === 'boolean'
    case 'passive':
      return word(op.id) && int(op.level, 0, 99)
    case 'color':
      return word(op.character) && word(op.color) && typeof op.on === 'boolean'
    case 'mastery':
      return word(op.character) && word(op.id) && int(op.value, 0, 1_000_000)
    case 'rerolls':
    case 'banishes':
      return int(op.value, 0, 100_000)
    case 'records':
    case 'reset':
      return true
    default:
      return false
  }
}

function validRun(op: RunOp): boolean {
  if (!op || typeof op !== 'object') return false
  switch (op.k) {
    case 'weapon':
    case 'passive':
      return int(op.slot, 0, 11) && (op.id === null || word(op.id)) && int(op.level, 1, 99)
    case 'level':
      return int(op.level, 1, 999)
    case 'clock':
      return int(op.seconds, 0, 36000)
    default:
      return false
  }
}

/** Lo que manda el navegador sobre su cuenta: se guarda tal cual para mostrarlo, con un tope de tamaño */
function validState(state: UserState): boolean {
  return !!state && typeof state === 'object' && validCoins(state.coins) && Array.isArray(state.achievements) && JSON.stringify(state).length < 12000
}

export class Gold extends DurableObject<GoldEnv> {
  /** Ya hay un envío de la lista en espera */
  private listTimer = false
  /** Referencia de perfil de cada cuenta (es un cálculo: se hace una vez) */
  private refs = new Map<string, string>()
  /** Última invitación de uno a otro */
  private invites = new Map<string, number>()
  /** Los mensajes seguidos de cada conexión, y las solicitudes de amistad (buscan en todas las cuentas) */
  private flood = new Flood(80, 10)
  private asking = new Flood(10, 0.2)

  constructor(ctx: DurableObjectState, env: GoldEnv) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, coins INTEGER, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS rewards (user TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user, kind))')
    sql.exec('CREATE TABLE IF NOT EXISTS grants (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS ops (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, op TEXT NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS bans (user TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS states (user TEXT PRIMARY KEY, state TEXT NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS devs (user TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, by TEXT NOT NULL, byName TEXT NOT NULL, user TEXT NOT NULL, name TEXT NOT NULL, what TEXT NOT NULL)')
    // Quién tiene el juego completo (`itch`: la cuenta de itch.io que lo compró, una sola cuenta del juego por compra)
    if (!sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'licenses'").toArray().length) {
      sql.exec('CREATE TABLE licenses (user TEXT PRIMARY KEY, on_ INTEGER NOT NULL, source TEXT NOT NULL, itch TEXT UNIQUE, at INTEGER NOT NULL)')
      // Las cuentas que ya existían cuando salió la demo lo tienen (ver también `isVeteran` en accounts.ts)
      for (const [table, column] of [['users', 'id'], ['states', 'user'], ['rewards', 'user'], ['grants', 'user'], ['ops', 'user'], ['bans', 'user'], ['devs', 'user'], ['log', 'user']])
        sql.exec(`INSERT OR IGNORE INTO licenses (user, on_, source, at) SELECT DISTINCT ${column}, 1, 'veterano', ? FROM ${table} WHERE ${column} NOT LIKE 'guest-%'`, Date.now())
    }
    // Amigos: `a` se lo pidió a `b`; ok: 0, sin contestar; 1, aceptada; -1, rechazada (el que la mandó la sigue viendo sin contestar)
    sql.exec('CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (a, b))')
    sql.exec('CREATE INDEX IF NOT EXISTS friends_b ON friends (b)')
    // Misiones que creó o cambió el Owner (`def`: ver shared/missions.ts)
    // Quién cumplió cada misión y cuándo (`date`: el día o el mes); la de id vacío es haber jugado ese día o ese mes
    sql.exec('CREATE TABLE IF NOT EXISTS mission_done (date TEXT NOT NULL, id TEXT NOT NULL, user TEXT NOT NULL, PRIMARY KEY (date, id, user)) WITHOUT ROWID')
    sql.exec('CREATE TABLE IF NOT EXISTS missions (id TEXT PRIMARY KEY, def TEXT NOT NULL, at INTEGER NOT NULL)')
    // Segundos jugados que todavía no se usaron para un tiempo del ranking
    sql.exec('CREATE TABLE IF NOT EXISTS plays (user TEXT PRIMARY KEY, seconds REAL NOT NULL)')
    // Cuentas que sumaron demasiado en un día (`seen`: hasta cuánto ya lo miró un desarrollador) y el oro que recibieron del panel
    sql.exec('CREATE TABLE IF NOT EXISTS gains (user TEXT PRIMARY KEY, day TEXT NOT NULL, amount INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0)')
    sql.exec('CREATE TABLE IF NOT EXISTS taken (user TEXT NOT NULL, day TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY (user, day))')
    // Cambia al cerrar las sesiones de una cuenta: los pases de antes dejan de valer
    sql.exec('CREATE TABLE IF NOT EXISTS epochs (user TEXT PRIMARY KEY, n INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL)')
    sql.exec("INSERT OR IGNORE INTO secrets (name, value) VALUES ('pass', ?)", crypto.randomUUID() + crypto.randomUUID())
    if (!sql.exec<{ name: string }>('PRAGMA table_info(grants)').toArray().some((c) => c.name === 'note')) sql.exec("ALTER TABLE grants ADD COLUMN note TEXT NOT NULL DEFAULT ''")
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(): Promise<Response> {
    if (this.waiting().length >= WAITING_MAX) return new Response('Probá de nuevo en un rato', { status: 503 })
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1], [`desde:${Date.now()}`])
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + HELLO_MS)
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  /** Las que todavía no dijeron quiénes son, con cuándo se abrieron */
  private waiting(): { ws: WebSocket; at: number }[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN && !ws.deserializeAttachment())
      .map((ws) => ({ ws, at: Number(this.ctx.getTags(ws)[0]?.slice('desde:'.length) ?? 0) }))
  }
  async alarm(): Promise<void> {
    const now = Date.now()
    let next = 0
    for (const { ws, at } of this.waiting()) {
      if (now - at >= HELLO_MS - 500) ws.close(1008, 'sin identificarse')
      else next = Math.min(next || Infinity, at + HELLO_MS)
    }
    if (next) await this.ctx.storage.setAlarm(next)
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const flow = this.flood.check(ws)
    if (flow === 'cut') return ws.close(1008, 'demasiados mensajes')
    if (flow === 'drop') return
    if (typeof raw !== 'string' || raw.length > 16000) return
    let msg: GoldClientMessage
    try {
      msg = JSON.parse(raw) as GoldClientMessage
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return
    const seat = ws.deserializeAttachment() as Seat | null
    if (msg.t === 'hello') {
      if (!seat) await this.enter(ws, msg)
      return
    }
    if (!seat) return
    if (msg.t === 'coins' && validCoins(msg.coins)) this.setCoins(ws, seat, msg.coins)
    else if (msg.t === 'ack' && validCoins(msg.coins)) {
      const got = this.ctx.storage.sql.exec<{ amount: number }>('DELETE FROM grants WHERE id = ? AND user = ? RETURNING amount', Number(msg.id), seat.id).toArray()[0]
      if (got) this.ctx.storage.sql.exec('INSERT INTO taken (user, day, amount) VALUES (?, ?, ?) ON CONFLICT (user, day) DO UPDATE SET amount = amount + excluded.amount', seat.id, dayOf(), got.amount)
      this.setCoins(ws, seat, msg.coins)
    } else if (msg.t === 'done') this.ctx.storage.sql.exec('DELETE FROM ops WHERE id = ? AND user = ?', Number(msg.id), seat.id)
    else if (msg.t === 'state' && validState(msg.state)) {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO states (user, state, at) VALUES (?, ?, ?)', seat.id, JSON.stringify(msg.state), Date.now())
      this.setCoins(ws, seat, msg.state.coins)
      this.tellWatchers(seat.id)
    } else if (msg.t === 'playing') {
      if (!!seat.playing === !!msg.on) return
      this.countPlay(seat)
      seat.playing = !!msg.on
      seat.since = seat.playing ? Date.now() : undefined
      ws.serializeAttachment(seat)
      this.tellAdmin()
      await this.tellFriends(seat.id)
    } else if (msg.t === 'friend') {
      if (this.asking.check(ws) === 'ok') await this.friend(ws, seat, msg)
    } else if (msg.t === 'invite') await this.invite(seat, msg)
    else if (msg.t === 'missionsDone') this.missionsDone(seat, msg)
    else if (msg.t === 'missionStats') this.missionStats(ws, seat)
    else if (msg.t === 'mission' || msg.t === 'missionDrop') this.mission(seat, msg)
    else if (this.isAdmin(seat)) await this.admin(ws, seat, msg)
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.left(ws)
    await this.friendLeft(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.left(ws)
    await this.friendLeft(ws)
  }

  /** Regalo de una sola vez por cuenta (`kind`: por qué); false si ya lo tenía */
  async reward(user: string, name: string, kind: string, amount: number): Promise<boolean> {
    if (this.ctx.storage.sql.exec('SELECT 1 FROM rewards WHERE user = ? AND kind = ?', user, kind).toArray().length) return false
    this.ctx.storage.sql.exec('INSERT INTO rewards (user, kind, at) VALUES (?, ?, ?)', user, kind, Date.now())
    this.ctx.storage.sql.exec('INSERT INTO users (id, name, coins, at) VALUES (?, ?, NULL, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name', user, clean(name, 32), Date.now())
    const { id } = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO grants (user, amount, at) VALUES (?, ?, ?) RETURNING id', user, amount, Date.now()).one()
    this.deliver(user, id)
    this.tellAdmin()
    return true
  }

  /** Suma lo jugado hasta ahora en esta partida */
  private countPlay(seat: Seat): void {
    if (!seat.playing || !seat.since || seat.guest) return
    const seconds = Math.max(0, (Date.now() - seat.since) / 1000)
    this.ctx.storage.sql.exec('INSERT INTO plays (user, seconds) VALUES (?, ?) ON CONFLICT (user) DO UPDATE SET seconds = MIN(?, seconds + excluded.seconds)', seat.id, seconds, PLAY_MAX)
  }
  /** Usa `seconds` de lo que jugó para un tiempo del ranking; false si no jugó tanto (con `slack` de margen) */
  async spendPlay(user: string, seconds: number, slack: number): Promise<boolean> {
    for (const { ws, seat } of this.seats()) {
      if (seat.id !== user || !seat.playing) continue
      this.countPlay(seat)
      seat.since = Date.now()
      ws.serializeAttachment(seat)
    }
    const sql = this.ctx.storage.sql
    const has = sql.exec<{ seconds: number }>('SELECT seconds FROM plays WHERE user = ?', user).toArray()[0]?.seconds ?? 0
    sql.exec('UPDATE plays SET seconds = ? WHERE user = ?', Math.max(0, has - seconds), user)
    return seconds <= has + slack / 3
  }

  /** El nombre de cada cuenta */
  async namesOf(users: string[]): Promise<Record<string, string>> {
    return Object.fromEntries(users.map((u) => [u, this.nameOf(u)]))
  }

  /** Se cerraron las sesiones de la cuenta: sus pases dejan de valer y lo que tenga abierto vuelve a identificarse */
  async revoke(user: string): Promise<void> {
    this.ctx.storage.sql.exec('INSERT INTO epochs (user, n) VALUES (?, 1) ON CONFLICT (user) DO UPDATE SET n = n + 1', user)
    for (const s of this.seats()) if (s.seat.id === user) s.ws.close(1012, 'sesiones cerradas')
  }

  /** La cuenta sumó `gain` hoy: si es más de `limit` sin contar lo que le dieron, se avisa en el panel */
  async suspect(user: string, name: string, gain: number, limit: number): Promise<void> {
    const sql = this.ctx.storage.sql
    const today = dayOf()
    sql.exec('DELETE FROM taken WHERE day < ?', dayOf(Date.now() - 2 * 24 * 60 * 60 * 1000))
    const given = sql.exec<{ amount: number }>('SELECT amount FROM taken WHERE user = ? AND day = ?', user, today).toArray()[0]?.amount ?? 0
    const amount = gain - Math.max(0, given)
    if (amount <= limit || this.role(user)) return
    const old = sql.exec<{ day: string; amount: number; seen: number }>('SELECT day, amount, seen FROM gains WHERE user = ?', user).toArray()[0]
    // Si ya se miró, se vuelve a avisar recién con otro tanto
    const seen = old?.day === today ? old.seen : 0
    if (old?.day === today && old.amount >= amount) return
    sql.exec('INSERT OR REPLACE INTO gains (user, day, amount, seen) VALUES (?, ?, ?, ?)', user, today, amount, seen)
    sql.exec('INSERT INTO users (id, name, coins, at) VALUES (?, ?, NULL, ?) ON CONFLICT (id) DO NOTHING', user, clean(name, 32), Date.now())
    this.tellAdmin()
  }

  /** Si la cuenta está bloqueada (también lo pregunta el inicio de sesión) */
  async isBanned(user: string): Promise<boolean> {
    return this.ctx.storage.sql.exec('SELECT 1 FROM bans WHERE user = ?', user).toArray().length > 0
  }

  /** Rango de una cuenta */
  async roleOf(user: string): Promise<Role | null> {
    return this.role(user)
  }

  /** ¿Tiene el juego completo? Los invitados, nunca; los Owner y Developer, siempre */
  async isFull(user: string): Promise<boolean> {
    if (!ACCOUNT_ID.test(user)) return false
    if (this.role(user)) return true
    const row = this.license(user)
    if (row) return row.on_ === 1
    // Una cuenta de antes de la demo que todavía no había pasado por acá
    if (!(await this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')).isVeteran(user))) return false
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO licenses (user, on_, source, at) VALUES (?, 1, 'veterano', ?)", user, Date.now())
    return this.license(user)?.on_ === 1
  }

  private license(user: string) {
    return this.ctx.storage.sql.exec<{ on_: number }>('SELECT on_ FROM licenses WHERE user = ?', user).toArray()[0]
  }

  /** Pase de la cuenta para las salas (prueba que es ella sin mandar la sesión en la dirección) */
  private async passOf(user: string): Promise<string> {
    const { value } = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM secrets WHERE name = 'pass'").one()
    const epoch = this.ctx.storage.sql.exec<{ n: number }>('SELECT n FROM epochs WHERE user = ?', user).toArray()[0]?.n ?? 0
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(epoch ? `${value}:${user}:${epoch}` : `${value}:${user}`))
    return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  }

  /** ¿Puede jugar en red? Es quien dice ser y tiene el juego completo */
  async canJoin(user: string, pass: string): Promise<'ok' | 'demo' | 'pass'> {
    if (!ACCOUNT_ID.test(user)) return 'demo'
    if (pass !== (await this.passOf(user)) || (await this.isBanned(user))) return 'pass'
    return (await this.isFull(user)) ? 'ok' : 'demo'
  }

  /** Compró el juego en itch.io: se lo da a esta cuenta, salvo que esa compra ya sea de otra */
  async claimItch(user: string, name: string, itch: string): Promise<'ok' | 'used'> {
    const sql = this.ctx.storage.sql
    const owner = sql.exec<{ user: string }>('SELECT user FROM licenses WHERE itch = ?', itch).toArray()[0]
    if (owner && owner.user !== user) return 'used'
    sql.exec("INSERT INTO licenses (user, on_, source, itch, at) VALUES (?, 1, 'itch', ?, ?) ON CONFLICT (user) DO UPDATE SET on_ = 1, source = 'itch', itch = excluded.itch, at = excluded.at", user, itch, Date.now())
    sql.exec('INSERT INTO users (id, name, coins, at) VALUES (?, ?, NULL, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name', user, clean(name, 32), Date.now())
    this.tellFull(user, true)
    this.tellAdmin()
    return 'ok'
  }

  private tellFull(user: string, full: boolean): void {
    for (const s of this.seats()) if (s.seat.id === user) this.send(s.ws, { t: 'full', full })
  }

  private role(user: string): Role | null {
    if (user === GOLD_ADMIN) return 'owner'
    return isDiscordId(user) && this.ctx.storage.sql.exec('SELECT 1 FROM devs WHERE user = ?', user).toArray().length ? 'dev' : null
  }

  /** Owner o Developer, con su sesión de Discord o de Gaming Zone */
  private isAdmin(seat: Seat): boolean {
    return !seat.guest && this.role(seat.id) !== null
  }

  /** Un Developer no puede tocar al Owner ni a otros Developer; el Owner, a todos */
  private canTouch(seat: Seat, to: string): boolean {
    return this.role(seat.id) === 'owner' || this.role(to) === null
  }

  /** Una cuenta (esté o no conectada) o un invitado que esté ahora */
  private reachable(to: unknown): to is string {
    return typeof to === 'string' && (ACCOUNT_ID.test(to) || this.seats().some((s) => s.seat.guest && s.seat.id === to))
  }

  private async admin(ws: WebSocket, seat: Seat, msg: GoldClientMessage): Promise<void> {
    if ((msg.t === 'give' || msg.t === 'undo' || msg.t === 'op' || msg.t === 'run' || msg.t === 'ban' || msg.t === 'role' || msg.t === 'full') && (typeof msg.to !== 'string' || !this.canTouch(seat, msg.to))) return
    if (msg.t === 'role') {
      if (this.role(seat.id) !== 'owner' || !isDiscordId(msg.to) || msg.to === GOLD_ADMIN) return
      if (msg.dev) this.ctx.storage.sql.exec('INSERT OR REPLACE INTO devs (user, at) VALUES (?, ?)', msg.to, Date.now())
      else this.ctx.storage.sql.exec('DELETE FROM devs WHERE user = ?', msg.to)
      this.note(seat, msg.to, { k: 'role', dev: !!msg.dev })
      const role = this.role(msg.to)
      for (const s of this.seats().filter((s) => s.seat.id === msg.to && !s.seat.guest)) {
        this.send(s.ws, { t: 'role', role })
        this.send(s.ws, { t: 'full', full: await this.isFull(msg.to) })
        // Dejó de ser Developer: ya no mira a nadie
        if (!role && s.seat.watch) {
          const was = s.seat.watch
          s.seat.watch = null
          s.ws.serializeAttachment(s.seat)
          this.tellWatching(was)
        }
      }
      this.sendList()
      return
    }
    if (msg.t === 'full') {
      if (!ACCOUNT_ID.test(msg.to) || this.role(msg.to)) return
      // Al sacarlo se suelta la compra de itch.io: se puede vincular a otra cuenta
      this.ctx.storage.sql.exec("INSERT INTO licenses (user, on_, source, at) VALUES (?, ?, 'panel', ?) ON CONFLICT (user) DO UPDATE SET on_ = excluded.on_, source = 'panel', at = excluded.at, itch = CASE WHEN excluded.on_ = 1 THEN itch ELSE NULL END", msg.to, msg.on ? 1 : 0, Date.now())
      this.tellFull(msg.to, !!msg.on)
      this.note(seat, msg.to, { k: 'full', on: !!msg.on })
      this.sendList()
    } else if (msg.t === 'give') {
      const { to, amount } = msg
      if (!this.reachable(to) || !Number.isSafeInteger(amount) || !amount || Math.abs(amount) > GOLD_MAX) return
      const why = clean(msg.note, GOLD_NOTE_MAX)
      this.grant(to, amount, why)
      this.note(seat, to, { k: 'give', amount, ...(why ? { note: why } : {}) })
      this.sendList()
    } else if (msg.t === 'undo') {
      const { to, amount } = msg
      if (!this.reachable(to) || !Number.isSafeInteger(amount) || !amount || Math.abs(amount) > GOLD_MAX) return
      const last = this.ctx.storage.sql.exec<{ id: number; amount: number }>('SELECT id, amount FROM grants WHERE user = ? ORDER BY id DESC LIMIT 1', to).toArray()[0]
      // Si todavía no le llegó, se borra; si no, se manda lo contrario
      if (last?.amount === amount && !this.newest(to)) this.ctx.storage.sql.exec('DELETE FROM grants WHERE id = ?', last.id)
      else this.grant(to, -amount, '')
      this.note(seat, to, { k: 'undo', amount })
      this.sendList()
    } else if (msg.t === 'log') {
      const rows = this.ctx.storage.sql.exec<{ id: number; at: number; by: string; byName: string; user: string; name: string; what: string }>('SELECT * FROM log ORDER BY id DESC LIMIT ?', LOG_SHOWN).toArray()
      this.send(ws, { t: 'log', rows: rows.map(({ user, name, what, ...r }): LogEntry => ({ ...r, to: user, toName: name, what: JSON.parse(what) as LogAction })) })
    } else if (msg.t === 'op') {
      if (!this.reachable(msg.to) || !validOp(msg.op)) return
      if (msg.op.k === 'records') await this.dropRecords(msg.to)
      // Reiniciar deja sin efecto lo que estaba esperando
      if (msg.op.k === 'reset') {
        this.ctx.storage.sql.exec('DELETE FROM ops WHERE user = ?', msg.to)
        this.ctx.storage.sql.exec('DELETE FROM grants WHERE user = ?', msg.to)
        await this.dropRecords(msg.to)
      }
      const { id } = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO ops (user, op, at) VALUES (?, ?, ?) RETURNING id', msg.to, JSON.stringify(msg.op), Date.now()).one()
      this.deliver(msg.to, id)
      this.note(seat, msg.to, { k: 'op', op: msg.op })
      this.sendList()
    } else if (msg.t === 'run') {
      if (typeof msg.to !== 'string' || !validRun(msg.op)) return
      const to = this.newest(msg.to)
      if (!to) return
      this.send(to.ws, { t: 'run', op: msg.op })
      this.note(seat, msg.to, { k: 'run' })
    } else if (msg.t === 'ban') {
      if (!this.reachable(msg.to) || msg.to === GOLD_ADMIN) return
      if (msg.on) {
        this.ctx.storage.sql.exec('INSERT OR REPLACE INTO bans (user, at) VALUES (?, ?)', msg.to, Date.now())
        for (const s of this.seats().filter((s) => s.seat.id === msg.to)) this.kick(s.ws)
      } else {
        this.ctx.storage.sql.exec('DELETE FROM bans WHERE user = ?', msg.to)
        // Las sesiones de antes del bloqueo no vuelven: tiene que entrar de nuevo
        await this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')).dropSessions(msg.to)
      }
      this.note(seat, msg.to, { k: 'ban', on: !!msg.on })
      this.sendList()
    } else if (msg.t === 'gainSeen') {
      this.ctx.storage.sql.exec('UPDATE gains SET seen = amount + ? WHERE user = ?', GAIN_AGAIN, String(msg.to))
      this.sendList()
    } else if (msg.t === 'list') {
      seat.list = !!msg.on
      ws.serializeAttachment(seat)
      if (seat.list) this.sendList(ws)
    } else if (msg.t === 'watch') {
      const before = seat.watch
      seat.watch = typeof msg.id === 'string' ? msg.id : null
      ws.serializeAttachment(seat)
      if (before && before !== seat.watch) this.tellWatching(before)
      if (seat.watch) {
        this.tellWatchers(seat.watch, ws)
        this.tellWatching(seat.watch)
      }
    }
  }

  private grant(to: string, amount: number, why: string): void {
    const { id } = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO grants (user, amount, at, note) VALUES (?, ?, ?, ?) RETURNING id', to, amount, Date.now(), why).one()
    this.deliver(to, id)
  }

  /** Anota en el historial lo que hizo `seat` */
  private note(seat: Seat, to: string, what: LogAction): void {
    const sql = this.ctx.storage.sql
    if (what.k === 'run') {
      const last = sql.exec<{ by: string; user: string; what: string; at: number }>('SELECT by, user, what, at FROM log ORDER BY id DESC LIMIT 1').toArray()[0]
      if (last && last.by === seat.id && last.user === to && last.what === '{"k":"run"}' && Date.now() - last.at < LOG_RUN_MS) return
    }
    const { id } = sql.exec<{ id: number }>('INSERT INTO log (at, by, byName, user, name, what) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', Date.now(), seat.id, seat.name, to, this.nameOf(to), JSON.stringify(what)).one()
    sql.exec('DELETE FROM log WHERE id <= ?', id - LOG_MAX)
  }

  private nameOf(user: string): string {
    return this.seats().find((s) => s.seat.id === user)?.seat.name ?? this.ctx.storage.sql.exec<{ name: string }>('SELECT name FROM users WHERE id = ?', user).toArray()[0]?.name ?? ''
  }

  /** Anota cuándo se lo vio por última vez */
  private see(seat: Seat): void {
    if (seat.guest) return
    this.ctx.storage.sql.exec('INSERT INTO users (id, name, coins, at) VALUES (?, ?, NULL, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, at = excluded.at', seat.id, seat.name, Date.now())
  }

  /** Le avisa al usuario si algún desarrollador lo está mirando */
  private tellWatching(user: string, except?: WebSocket): void {
    const seats = this.seats(except)
    const on = seats.some((s) => this.isAdmin(s.seat) && s.seat.watch === user)
    for (const s of seats) if (s.seat.id === user) this.send(s.ws, { t: 'watching', on })
  }

  /** Saca sus tiempos del ranking */
  private async dropRecords(user: string): Promise<void> {
    const name = this.nameOf(user)
    await this.env.RANKING.get(this.env.RANKING.idFromName('global')).removePlayer(user, name)
  }

  private kick(ws: WebSocket): void {
    this.send(ws, { t: 'banned' })
    try {
      ws.close(1000, 'bloqueado')
    } catch {
      /* ya estaba cerrada */
    }
  }

  /** Comprueba quién es (la sesión la valida Gaming Zone o la cuenta del juego) y le entrega lo que tenía pendiente */
  private async enter(ws: WebSocket, msg: Extract<GoldClientMessage, { t: 'hello' }>): Promise<void> {
    let who: { id: string; name: string; guest: boolean } | null = null
    if ('token' in msg) {
      const r = await this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName('global')).whoami(msg.token)
      if (r.ok) who = { id: r.value.id, name: r.value.name, guest: false }
      else if (r.error === 'down') {
        // No se pudo comprobar la sesión: se corta y el juego vuelve a intentar
        ws.close(1013, 'sin respuesta')
        return
      }
    } else if (/^guest-[0-9a-f-]{36}$/.test(String(msg.guest?.id))) who = { id: msg.guest.id, name: clean(msg.guest.name, 32), guest: true }
    if (!who) {
      this.send(ws, { t: 'denied' })
      ws.close(1000, 'sin sesión')
      return
    }
    if (await this.isBanned(who.id)) return this.kick(ws)
    const seat: Seat = { ...who, coins: null, joined: Date.now(), device: clean(msg.device, 40) }
    const full = !who.guest && (await this.isFull(who.id))
    const pass = who.guest ? '' : await this.passOf(who.id)
    // Una cuenta se usa en un solo navegador a la vez: abrirla corta al anterior; una reconexión sola no le saca el lugar
    // a nadie (los juegos abiertos de antes de esto no mandan `device`: no cuentan)
    if (!who.guest && seat.device) {
      const others = this.seats().filter((s) => s.ws !== ws && s.seat.id === who.id && s.seat.device && s.seat.device !== seat.device)
      if (others.length && msg.back) {
        this.send(ws, { t: 'elsewhere' })
        ws.close(1000, 'en otro lado')
        return
      }
      for (const s of others) {
        this.send(s.ws, { t: 'elsewhere' })
        s.ws.close(1000, 'en otro lado')
      }
    }
    ws.serializeAttachment(seat)
    this.send(ws, { t: 'ready', role: who.guest ? null : this.role(who.id), full, pass })
    this.send(ws, { t: 'missions', list: this.missions() })
    this.see(seat)
    this.deliver(seat.id)
    if (!seat.guest) {
      await this.sendFriends(seat.id)
      await this.tellFriends(seat.id)
    }
    this.tellAdmin()
    this.tellWatchers(seat.id)
    if (this.seats().some((s) => this.isAdmin(s.seat) && s.seat.watch === seat.id)) this.send(ws, { t: 'watching', on: true })
    // Regalo por entrar con Discord (también a los que ya jugaban): una sola vez
    if (/^\d{5,25}$/.test(seat.id)) await this.reward(seat.id, seat.name, 'discord', REWARD_DISCORD)
  }

  /** Solo el Owner: guarda o borra una misión y se la manda a todos */
  private mission(seat: Seat, msg: Extract<GoldClientMessage, { t: 'mission' | 'missionDrop' }>): void {
    if (seat.guest || this.role(seat.id) !== 'owner') return
    const sql = this.ctx.storage.sql
    if (msg.t === 'missionDrop') sql.exec('DELETE FROM missions WHERE id = ?', String(msg.id))
    else {
      const def = cleanMission(msg.def)
      if (!def) return
      if (def.id === 'nueva') {
        if (this.missions().filter((m) => !isBaseMission(m.id)).length >= MISSIONS_MAX) return
        def.id = `m-${crypto.randomUUID().slice(0, 12)}`
      } else if (!isBaseMission(def.id) && !sql.exec('SELECT 1 FROM missions WHERE id = ?', def.id).toArray().length) return
      sql.exec('INSERT INTO missions (id, def, at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET def = excluded.def', def.id, JSON.stringify(def), Date.now())
    }
    const list = this.missions()
    for (const s of this.seats()) this.send(s.ws, { t: 'missions', list })
  }

  /** Anota las misiones que cumplió hoy y este mes: solo las que tocan, y una vez por persona */
  private missionsDone(seat: Seat, msg: Extract<GoldClientMessage, { t: 'missionsDone' }>): void {
    const today = dayOf()
    if (seat.guest || msg.day !== today) return
    const month = today.slice(0, 7)
    const now = missionsFor(this.missions(), today)
    const sql = this.ctx.storage.sql
    const note = (date: string, ids: unknown, list: MissionDef[]) => {
      const met = list.filter((m) => Array.isArray(ids) && ids.includes(m.id)).map((m) => m.id)
      for (const id of ['', ...met]) sql.exec('INSERT OR IGNORE INTO mission_done (date, id, user) VALUES (?, ?, ?)', date, id, seat.id)
    }
    note(today, msg.ids, now.day)
    note(month, msg.month, now.month)
  }

  private missionStats(ws: WebSocket, seat: Seat): void {
    if (seat.guest || this.role(seat.id) !== 'owner') return
    const sql = this.ctx.storage.sql
    const today = dayOf()
    const month = today.slice(0, 7)
    const DAY = 24 * 60 * 60 * 1000
    const firstDay = dayOf(Date.now() - 29 * DAY)
    const firstMonth = dayOf(Date.now() - 335 * DAY).slice(0, 7)
    // Lo más viejo ya no se cuenta: se borra
    sql.exec('DELETE FROM mission_done WHERE (length(date) = 10 AND date < ?) OR (length(date) = 7 AND date < ?)', firstDay, firstMonth)
    const rows = sql
      .exec<{ id: string; now: number; total: number }>('SELECT id, SUM(date IN (?, ?)) AS now, COUNT(*) AS total FROM mission_done WHERE id <> \'\' GROUP BY id', today, month)
      .toArray()
    const count = (date: string) => sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM mission_done WHERE date = ? AND id = \'\'', date).one().n
    this.send(ws, { t: 'missionStats', stats: { players: { dia: count(today), mes: count(month) }, rows } })
  }

  private missions(): MissionDef[] {
    return this.ctx.storage.sql.exec<{ def: string }>('SELECT def FROM missions ORDER BY at').toArray().map((r) => JSON.parse(r.def) as MissionDef)
  }

  private async refOf(user: string): Promise<string> {
    let ref = this.refs.get(user)
    if (!ref) this.refs.set(user, (ref = await profileRef(user)))
    return ref
  }

  private pairs(user: string) {
    return this.ctx.storage.sql.exec<{ a: string; b: string; ok: number }>('SELECT a, b, ok FROM friends WHERE a = ? UNION ALL SELECT a, b, ok FROM friends WHERE b = ?', user, user).toArray()
  }

  /** De quién es la referencia, entre los amigos y solicitudes de `user` */
  private async pairOf(user: string, ref: unknown) {
    for (const pair of this.pairs(user)) {
      const other = pair.a === user ? pair.b : pair.a
      if ((await this.refOf(other)) === ref) return { ...pair, other }
    }
    return null
  }

  private async friend(ws: WebSocket, seat: Seat, msg: Extract<GoldClientMessage, { t: 'friend' }>): Promise<void> {
    if (seat.guest) return
    const sql = this.ctx.storage.sql
    const me = seat.id
    if (msg.op !== 'add') {
      const pair = await this.pairOf(me, msg.ref)
      if (!pair) return
      if (msg.op === 'accept') {
        if (pair.b !== me || pair.ok === 1) return
        sql.exec('UPDATE friends SET ok = 1, at = ? WHERE a = ? AND b = ?', Date.now(), pair.a, pair.b)
      } else if (pair.b === me && pair.ok === 0) sql.exec('UPDATE friends SET ok = -1 WHERE a = ? AND b = ?', pair.a, pair.b)
      else if (pair.ok === -1) return
      else sql.exec('DELETE FROM friends WHERE a = ? AND b = ?', pair.a, pair.b)
      await this.sendFriends(me)
      // El que la mandó no se entera de que se la rechazaron
      if (msg.op === 'accept' || pair.ok === 1 || pair.a === me) await this.sendFriends(pair.other)
      return
    }
    const answer = (note: FriendNote, name = '') => this.send(ws, { t: 'friendNote', note, name })
    let found: { id: string; name: string }[]
    if (typeof msg.ref === 'string') {
      found = []
      for (const row of sql.exec<{ id: string; name: string }>("SELECT id, name FROM users WHERE id NOT LIKE 'guest-%'").toArray()) if ((await this.refOf(row.id)) === msg.ref) found.push(row)
    } else {
      const name = clean(msg.name, 32)
      if (!name) return
      found = sql.exec<{ id: string; name: string }>("SELECT id, name FROM users WHERE name = ? COLLATE NOCASE AND id NOT LIKE 'guest-%' LIMIT 3", name).toArray()
    }
    if (!found.length) return answer('unknown')
    if (found.length > 1) return answer('many')
    const [to] = found
    if (to.id === me) return answer('self')
    const mine = this.pairs(me)
    const pair = mine.find((p) => p.a === to.id || p.b === to.id)
    if (pair?.ok === 1 || pair?.a === me) return answer('already', to.name)
    if (!pair && mine.filter((p) => p.ok !== -1 || p.a === me).length >= FRIENDS_MAX) return answer('full')
    // Ya se la había pedido el otro: quedan amigos
    if (pair) sql.exec('UPDATE friends SET ok = 1, at = ? WHERE a = ? AND b = ?', Date.now(), pair.a, pair.b)
    else sql.exec('INSERT INTO friends (a, b, ok, at) VALUES (?, ?, 0, ?)', me, to.id, Date.now())
    answer(pair ? 'added' : 'sent', to.name)
    await this.sendFriends(me)
    await this.sendFriends(to.id)
  }

  private async invite(seat: Seat, msg: Extract<GoldClientMessage, { t: 'invite' }>): Promise<void> {
    const code = String(msg.code ?? '')
    if (seat.guest || code.length !== ROOM_CODE_LENGTH || ![...code].every((c) => ROOM_CODE_LETTERS.includes(c))) return
    const pair = await this.pairOf(seat.id, msg.ref)
    if (pair?.ok !== 1) return
    const key = `${seat.id}>${pair.other}`
    if (Date.now() - (this.invites.get(key) ?? 0) < INVITE_EVERY) return
    this.invites.set(key, Date.now())
    const to = this.newest(pair.other)
    if (to) this.send(to.ws, { t: 'invited', ref: await this.refOf(seat.id), name: seat.name, code })
  }

  /** Le manda sus amigos a `user`, si está conectado */
  private async sendFriends(user: string, except?: WebSocket): Promise<void> {
    if (!this.seats(except).some((s) => s.seat.id === user)) return
    const list: Friend[] = []
    for (const { a, b, ok } of this.pairs(user)) {
      if (ok === -1 && b === user) continue
      const other = a === user ? b : a
      const here = this.seats(except).filter((s) => s.seat.id === other)
      const row = this.ctx.storage.sql.exec<{ name: string; at: number }>('SELECT name, at FROM users WHERE id = ?', other).toArray()[0]
      // A quien todavía no aceptó no se le ve si está conectado
      const friend = ok === 1
      list.push({ ref: await this.refOf(other), name: here[0]?.seat.name ?? row?.name ?? '', state: friend ? 'friend' : a === user ? 'sent' : 'asked', online: friend && here.length > 0, playing: friend && here.some((s) => !!s.seat.playing), seen: friend ? (row?.at ?? null) : null })
    }
    for (const s of this.seats(except)) if (s.seat.id === user && !s.seat.guest) this.send(s.ws, { t: 'friends', list })
  }

  /** Entró, salió o empezó a jugar: se lo cuenta a sus amigos conectados */
  private async tellFriends(user: string, except?: WebSocket): Promise<void> {
    for (const { a, b, ok } of this.pairs(user)) if (ok === 1) await this.sendFriends(a === user ? b : a, except)
  }

  private async friendLeft(ws: WebSocket): Promise<void> {
    const seat = ws.deserializeAttachment() as Seat | null
    if (seat && !seat.guest) await this.tellFriends(seat.id, ws)
  }

  private left(ws: WebSocket): void {
    const seat = ws.deserializeAttachment() as Seat | null
    if (!seat) return
    this.see(seat)
    this.countPlay(seat)
    const still = this.seats(ws).some((s) => s.seat.id === seat.id)
    // Lo de un invitado que se fue no lo recibe nadie: cada entrada es un invitado nuevo
    if (still) this.deliver(seat.id, undefined, ws)
    else if (seat.guest) {
      this.ctx.storage.sql.exec('DELETE FROM grants WHERE user = ?', seat.id)
      this.ctx.storage.sql.exec('DELETE FROM ops WHERE user = ?', seat.id)
    }
    this.tellAdmin()
    this.tellWatchers(seat.id, undefined, ws)
    // Se fue el desarrollador que miraba: el mirado vuelve a informar poco
    if (seat.watch) this.tellWatching(seat.watch, ws)
  }

  private setCoins(ws: WebSocket, seat: Seat, coins: number): void {
    if (seat.coins === coins) return
    seat.coins = coins
    ws.serializeAttachment(seat)
    if (!seat.guest) {
      this.ctx.storage.sql.exec(
        'INSERT INTO users (id, name, coins, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, coins = excluded.coins, at = excluded.at',
        seat.id, seat.name, coins, Date.now(),
      )
    }
    this.tellAdmin()
  }

  /** La conexión más nueva del usuario (lo de la cuenta va a una sola: si no, se aplicaría dos veces) */
  private newest(user: string, except?: WebSocket) {
    return this.seats(except).filter((s) => s.seat.id === user).sort((a, b) => b.seat.joined - a.seat.joined)[0]
  }

  /** Manda lo pendiente (o solo el oro `grant`) a la conexión más nueva del usuario */
  private deliver(user: string, grant?: number, except?: WebSocket): void {
    const to = this.newest(user, except)
    if (!to) return
    const grants = this.ctx.storage.sql.exec<{ id: number; amount: number; note: string }>('SELECT id, amount, note FROM grants WHERE user = ? ORDER BY id', user).toArray()
    for (const g of grants) if (grant === undefined || g.id === grant) this.send(to.ws, { t: 'grant', id: g.id, amount: g.amount, ...(g.note ? { note: g.note } : {}) })
    // Los cambios de cuenta van siempre todos, en orden (reenviar uno ya aplicado no hace nada)
    const ops = this.ctx.storage.sql.exec<{ id: number; op: string }>('SELECT id, op FROM ops WHERE user = ? ORDER BY id', user).toArray()
    for (const o of ops) this.send(to.ws, { t: 'op', id: o.id, op: JSON.parse(o.op) as AdminOp })
  }

  /** Al desarrollador que mira a `user`, cómo está (o solo a `only`) */
  private tellWatchers(user: string, only?: WebSocket, except?: WebSocket): void {
    const admins = only ? [{ ws: only }] : this.seats(except).filter((s) => this.isAdmin(s.seat) && s.seat.watch === user)
    if (!admins.length) return
    const row = this.ctx.storage.sql.exec<{ state: string; at: number }>('SELECT state, at FROM states WHERE user = ?', user).toArray()[0]
    const online = this.seats(except).some((s) => s.seat.id === user)
    const msg: GoldServerMessage = { t: 'watched', id: user, state: row ? (JSON.parse(row.state) as UserState) : null, online, at: row?.at ?? null }
    for (const { ws } of admins) this.send(ws, msg)
  }

  private hasList = (s: { seat: Seat }) => !!s.seat.list && this.isAdmin(s.seat)

  /** Cambió algo de un jugador: la lista sale en un rato, junto con lo que cambie mientras tanto */
  private tellAdmin(): void {
    if (this.listTimer || !this.seats().some(this.hasList)) return
    this.listTimer = true
    setTimeout(() => {
      this.listTimer = false
      this.sendList()
    }, LIST_EVERY)
  }

  /** Manda la lista ya (lee la tabla entera: solo si alguien tiene el panel abierto), a todos los que la miran o solo a `only` */
  private sendList(only?: WebSocket): void {
    const seats = this.seats()
    const admins = only ? [{ ws: only }] : seats.filter(this.hasList)
    if (!admins.length) return
    const users = new Map<string, GoldUser>()
    const saved = this.ctx.storage.sql.exec<{ id: string; name: string; coins: number | null; seen: number }>('SELECT id, name, coins, at AS seen FROM users ORDER BY at DESC LIMIT 300').toArray()
    for (const row of saved) users.set(row.id, { ...nobody(row.id), ...row })
    for (const { seat } of seats) {
      const u = users.get(seat.id) ?? nobody(seat.id)
      users.set(seat.id, { ...u, name: seat.name, coins: u.coins ?? seat.coins, online: true, playing: u.playing || !!seat.playing })
    }
    const waiting = this.ctx.storage.sql.exec<{ user: string; total: number }>('SELECT user, SUM(amount) AS total FROM grants GROUP BY user').toArray()
    for (const row of waiting) {
      const user = users.get(row.user) ?? nobody(row.user)
      users.set(row.user, { ...user, pending: row.total })
    }
    for (const { user } of this.ctx.storage.sql.exec<{ user: string }>('SELECT user FROM bans').toArray()) {
      const u = users.get(user) ?? nobody(user)
      users.set(user, { ...u, banned: true })
    }
    for (const user of [GOLD_ADMIN, ...this.ctx.storage.sql.exec<{ user: string }>('SELECT user FROM devs').toArray().map((r) => r.user)]) {
      const u = users.get(user) ?? nobody(user)
      users.set(user, { ...u, role: this.role(user) })
    }
    const full = new Set(this.ctx.storage.sql.exec<{ user: string }>('SELECT user FROM licenses WHERE on_ = 1').toArray().map((r) => r.user))
    for (const u of users.values()) if (u.role || full.has(u.id)) users.set(u.id, { ...u, full: true })
    for (const { user, amount } of this.ctx.storage.sql.exec<{ user: string; amount: number }>('SELECT user, amount FROM gains WHERE amount > seen').toArray()) users.set(user, { ...(users.get(user) ?? nobody(user)), gain: amount })
    for (const { ws } of admins) this.send(ws, { t: 'users', users: [...users.values()] })
  }

  private seats(except?: WebSocket): { ws: WebSocket; seat: Seat }[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN)
      .map((ws) => ({ ws, seat: ws.deserializeAttachment() as Seat }))
      .filter((s) => s.seat)
  }

  private send(ws: WebSocket, msg: GoldServerMessage): void {
    try {
      ws.send(JSON.stringify(msg))
    } catch {
      /* se cortó justo: lo de la cuenta queda pendiente */
    }
  }
}
