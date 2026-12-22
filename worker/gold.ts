// Oro en vivo y control de usuarios (un solo Durable Object): cada jugador con el juego abierto deja una conexión. El
// desarrollador da o quita oro, cambia logros, pasivas, personajes y demás, toca la partida en curso, borra récords y
// bloquea cuentas; el navegador del usuario lo aplica en el momento y, si no está, lo de la cuenta espera a que entre.
import { DurableObject } from 'cloudflare:workers'
import { REWARD_DISCORD } from '../shared/account'
import {
  GOLD_ADMIN,
  GOLD_MAX,
  GOLD_MIN,
  isDiscordId,
  type Role,
  type AdminOp,
  type GoldClientMessage,
  type GoldServerMessage,
  type GoldUser,
  type RunOp,
  type UserState,
} from '../shared/gold'
import type { Accounts } from './accounts'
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
}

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
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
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
      this.ctx.storage.sql.exec('DELETE FROM grants WHERE id = ? AND user = ?', Number(msg.id), seat.id)
      this.setCoins(ws, seat, msg.coins)
    } else if (msg.t === 'done') this.ctx.storage.sql.exec('DELETE FROM ops WHERE id = ? AND user = ?', Number(msg.id), seat.id)
    else if (msg.t === 'state' && validState(msg.state)) {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO states (user, state, at) VALUES (?, ?, ?)', seat.id, JSON.stringify(msg.state), Date.now())
      this.setCoins(ws, seat, msg.state.coins)
      this.tellWatchers(seat.id)
    } else if (this.isAdmin(seat)) await this.admin(ws, seat, msg)
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.left(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.left(ws)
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

  /** Si la cuenta está bloqueada (también lo pregunta el inicio de sesión) */
  async isBanned(user: string): Promise<boolean> {
    return this.ctx.storage.sql.exec('SELECT 1 FROM bans WHERE user = ?', user).toArray().length > 0
  }

  /** Rango de una cuenta */
  async roleOf(user: string): Promise<Role | null> {
    return this.role(user)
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
    if ((msg.t === 'give' || msg.t === 'op' || msg.t === 'run' || msg.t === 'ban' || msg.t === 'role') && (typeof msg.to !== 'string' || !this.canTouch(seat, msg.to))) return
    if (msg.t === 'role') {
      if (this.role(seat.id) !== 'owner' || !isDiscordId(msg.to) || msg.to === GOLD_ADMIN) return
      if (msg.dev) this.ctx.storage.sql.exec('INSERT OR REPLACE INTO devs (user, at) VALUES (?, ?)', msg.to, Date.now())
      else this.ctx.storage.sql.exec('DELETE FROM devs WHERE user = ?', msg.to)
      const role = this.role(msg.to)
      for (const s of this.seats().filter((s) => s.seat.id === msg.to && !s.seat.guest)) {
        this.send(s.ws, { t: 'role', role })
        // Dejó de ser Developer: ya no mira a nadie
        if (!role && s.seat.watch) {
          const was = s.seat.watch
          s.seat.watch = null
          s.ws.serializeAttachment(s.seat)
          this.tellWatching(was)
        }
      }
      // También al nuevo Developer, que ahora recibe la lista
      this.tellAdmin()
      return
    }
    if (msg.t === 'give') {
      const { to, amount } = msg
      if (!this.reachable(to) || !Number.isSafeInteger(amount) || !amount || Math.abs(amount) > GOLD_MAX) return
      const { id } = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO grants (user, amount, at) VALUES (?, ?, ?) RETURNING id', to, amount, Date.now()).one()
      this.deliver(to, id)
      this.tellAdmin()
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
      this.tellAdmin()
    } else if (msg.t === 'run') {
      if (typeof msg.to !== 'string' || !validRun(msg.op)) return
      const to = this.newest(msg.to)
      if (to) this.send(to.ws, { t: 'run', op: msg.op })
    } else if (msg.t === 'ban') {
      if (!this.reachable(msg.to) || msg.to === GOLD_ADMIN) return
      if (msg.on) {
        this.ctx.storage.sql.exec('INSERT OR REPLACE INTO bans (user, at) VALUES (?, ?)', msg.to, Date.now())
        for (const s of this.seats().filter((s) => s.seat.id === msg.to)) this.kick(s.ws)
      } else this.ctx.storage.sql.exec('DELETE FROM bans WHERE user = ?', msg.to)
      this.tellAdmin()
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

  /** Le avisa al usuario si algún desarrollador lo está mirando */
  private tellWatching(user: string, except?: WebSocket): void {
    const seats = this.seats(except)
    const on = seats.some((s) => this.isAdmin(s.seat) && s.seat.watch === user)
    for (const s of seats) if (s.seat.id === user) this.send(s.ws, { t: 'watching', on })
  }

  /** Saca sus tiempos del ranking */
  private async dropRecords(user: string): Promise<void> {
    const name = this.ctx.storage.sql.exec<{ name: string }>('SELECT name FROM users WHERE id = ?', user).toArray()[0]?.name ?? this.seats().find((s) => s.seat.id === user)?.seat.name ?? ''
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
    const seat: Seat = { ...who, coins: null, joined: Date.now() }
    ws.serializeAttachment(seat)
    this.send(ws, { t: 'ready', role: who.guest ? null : this.role(who.id) })
    this.deliver(seat.id)
    this.tellAdmin()
    this.tellWatchers(seat.id)
    if (this.seats().some((s) => this.isAdmin(s.seat) && s.seat.watch === seat.id)) this.send(ws, { t: 'watching', on: true })
    // Regalo por entrar con Discord (también a los que ya jugaban): una sola vez
    if (/^\d{5,25}$/.test(seat.id)) await this.reward(seat.id, seat.name, 'discord', REWARD_DISCORD)
  }

  private left(ws: WebSocket): void {
    const seat = ws.deserializeAttachment() as Seat | null
    if (!seat) return
    const still = this.seats(ws).some((s) => s.seat.id === seat.id)
    // Lo de un invitado que se fue no lo recibe nadie: cada entrada es un invitado nuevo
    if (still) this.deliver(seat.id, undefined, ws)
    else if (seat.guest) {
      this.ctx.storage.sql.exec('DELETE FROM grants WHERE user = ?', seat.id)
      this.ctx.storage.sql.exec('DELETE FROM ops WHERE user = ?', seat.id)
    }
    this.tellAdmin(ws)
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
    const grants = this.ctx.storage.sql.exec<{ id: number; amount: number }>('SELECT id, amount FROM grants WHERE user = ? ORDER BY id', user).toArray()
    for (const g of grants) if (grant === undefined || g.id === grant) this.send(to.ws, { t: 'grant', id: g.id, amount: g.amount })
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

  private tellAdmin(except?: WebSocket): void {
    const seats = this.seats(except)
    const admins = seats.filter((s) => this.isAdmin(s.seat))
    if (!admins.length) return
    const users = new Map<string, GoldUser>()
    const saved = this.ctx.storage.sql.exec<{ id: string; name: string; coins: number | null }>('SELECT id, name, coins FROM users ORDER BY at DESC LIMIT 300').toArray()
    for (const row of saved) users.set(row.id, { ...row, online: false, pending: 0, banned: false, role: null })
    for (const { seat } of seats) users.set(seat.id, { id: seat.id, name: seat.name, coins: users.get(seat.id)?.coins ?? seat.coins, online: true, pending: 0, banned: false, role: null })
    const waiting = this.ctx.storage.sql.exec<{ user: string; total: number }>('SELECT user, SUM(amount) AS total FROM grants GROUP BY user').toArray()
    for (const row of waiting) {
      const user = users.get(row.user) ?? { id: row.user, name: '', coins: null, online: false, pending: 0, banned: false, role: null }
      users.set(row.user, { ...user, pending: row.total })
    }
    for (const { user } of this.ctx.storage.sql.exec<{ user: string }>('SELECT user FROM bans').toArray()) {
      const u = users.get(user) ?? { id: user, name: '', coins: null, online: false, pending: 0, banned: false, role: null }
      users.set(user, { ...u, banned: true })
    }
    for (const user of [GOLD_ADMIN, ...this.ctx.storage.sql.exec<{ user: string }>('SELECT user FROM devs').toArray().map((r) => r.user)]) {
      const u = users.get(user) ?? { id: user, name: '', coins: null, online: false, pending: 0, banned: false, role: null }
      users.set(user, { ...u, role: this.role(user) })
    }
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
