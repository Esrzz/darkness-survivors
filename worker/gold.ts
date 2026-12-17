// Oro en vivo (un solo Durable Object): cada jugador con el juego abierto deja una conexión. El desarrollador manda o
// quita oro y el navegador del usuario lo aplica en el momento; si no está, el envío espera a que entre.
import { DurableObject } from 'cloudflare:workers'
import { REWARD_DISCORD } from '../shared/account'
import { GOLD_ADMIN, GOLD_MAX, type GoldClientMessage, type GoldServerMessage, type GoldUser } from '../shared/gold'
import type { Accounts } from './accounts'

export interface GoldEnv {
  ACCOUNTS: DurableObjectNamespace<Accounts>
}

/** Cuentas a las que se les puede dar oro aunque no estén conectadas: las de Discord y las propias */
const ACCOUNT_ID = /^(\d{5,25}|ds-[0-9a-f-]{36})$/

/** Lo que cada conexión lleva pegado, una vez comprobado quién es */
interface Seat {
  id: string
  name: string
  guest: boolean
  coins: number | null
  joined: number
}

const clean = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)
const validCoins = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export class Gold extends DurableObject<GoldEnv> {
  constructor(ctx: DurableObjectState, env: GoldEnv) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, coins INTEGER, at INTEGER NOT NULL)')
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rewards (user TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user, kind))')
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS grants (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL)')
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    return new Response(null, { status: 101, webSocket: pair[0] })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 4000) return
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
    } else if (msg.t === 'give' && this.isAdmin(seat)) {
      const { to, amount } = msg
      if (typeof to !== 'string' || !Number.isSafeInteger(amount) || !amount || Math.abs(amount) > GOLD_MAX) return
      // Una cuenta de Discord (esté o no conectada) o un invitado que esté ahora
      if (!ACCOUNT_ID.test(to) && !this.seats().some((s) => s.seat.guest && s.seat.id === to)) return
      const { id } = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO grants (user, amount, at) VALUES (?, ?, ?) RETURNING id', to, amount, Date.now()).one()
      this.deliver(to, id)
      this.tellAdmin()
    }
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

  private isAdmin(seat: Seat): boolean {
    return !seat.guest && seat.id === GOLD_ADMIN
  }

  /** Comprueba quién es (la sesión la valida Gaming Zone) y le entrega lo que tenía pendiente */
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
    const seat: Seat = { ...who, coins: null, joined: Date.now() }
    ws.serializeAttachment(seat)
    this.send(ws, { t: 'ready' })
    this.deliver(seat.id)
    this.tellAdmin()
    // Regalo por entrar con Discord (también a los que ya jugaban): una sola vez
    if (/^\d{5,25}$/.test(seat.id)) await this.reward(seat.id, seat.name, 'discord', REWARD_DISCORD)
  }

  private left(ws: WebSocket): void {
    const seat = ws.deserializeAttachment() as Seat | null
    if (!seat) return
    const still = this.seats(ws).some((s) => s.seat.id === seat.id)
    // Lo de un invitado que se fue no lo recibe nadie: cada entrada es un invitado nuevo
    if (still) this.deliver(seat.id, undefined, ws)
    else if (seat.guest) this.ctx.storage.sql.exec('DELETE FROM grants WHERE user = ?', seat.id)
    this.tellAdmin(ws)
  }

  private setCoins(ws: WebSocket, seat: Seat, coins: number): void {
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

  /** Manda los envíos pendientes (o solo `id`) a una sola conexión del usuario, la más nueva: si no, se sumarían dos veces */
  private deliver(user: string, id?: number, except?: WebSocket): void {
    const to = this.seats(except).filter((s) => s.seat.id === user).sort((a, b) => b.seat.joined - a.seat.joined)[0]
    if (!to) return
    const grants = this.ctx.storage.sql.exec<{ id: number; amount: number }>('SELECT id, amount FROM grants WHERE user = ? ORDER BY id', user).toArray()
    for (const grant of grants) if (id === undefined || grant.id === id) this.send(to.ws, { t: 'grant', id: grant.id, amount: grant.amount })
  }

  private tellAdmin(except?: WebSocket): void {
    const seats = this.seats(except)
    const admins = seats.filter((s) => this.isAdmin(s.seat))
    if (!admins.length) return
    const users = new Map<string, GoldUser>()
    const saved = this.ctx.storage.sql.exec<{ id: string; name: string; coins: number | null }>('SELECT id, name, coins FROM users ORDER BY at DESC LIMIT 300').toArray()
    for (const row of saved) users.set(row.id, { ...row, online: false, pending: 0 })
    for (const { seat } of seats) users.set(seat.id, { id: seat.id, name: seat.name, coins: users.get(seat.id)?.coins ?? seat.coins, online: true, pending: 0 })
    const waiting = this.ctx.storage.sql.exec<{ user: string; total: number }>('SELECT user, SUM(amount) AS total FROM grants GROUP BY user').toArray()
    for (const row of waiting) {
      const user = users.get(row.user) ?? { id: row.user, name: '', coins: null, online: false, pending: 0 }
      users.set(row.user, { ...user, pending: row.total })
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
      /* se cortó justo: el envío queda pendiente */
    }
  }
}
