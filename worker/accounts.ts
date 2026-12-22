// Cuentas del juego (un solo Durable Object, con SQLite): las propias, con nombre y contraseña, y el guardado del progreso
// de todas, también el de las de Discord. La contraseña se guarda solo como hash (PBKDF2) y la sesión, como hash del token.
import { DurableObject } from 'cloudflare:workers'
import {
  ACCOUNT_ID_PREFIX,
  ACCOUNT_TOKEN_PREFIX,
  REWARD_EMAIL,
  SAVE_MAX,
  validAccountName,
  validAccountPassword,
  validEmail,
  type AccountError,
  type AccountInfo,
} from '../shared/account'
import { SUPPORT_DEVS, SUPPORT_INFO_MAX, SUPPORT_MESSAGE_MAX, SUPPORT_NOTE_MAX, SUPPORT_PER_HOUR, SUPPORT_SUBJECT_MAX, TICKET_KINDS, type MyTicket, type Ticket, type TicketReply } from '../shared/support'
import type { Gold } from './gold'
import { profileOf, profileRef, type PublicProfile } from '../shared/profile'
import { clean, gzMember, gzWho, type GzEnv } from './gz'

export interface AccountsEnv extends GzEnv {
  GOLD: DurableObjectNamespace<Gold>
}

type Result<T> = { ok: true; value: T } | { ok: false; error: AccountError }

/** Quién es (las de Discord no tienen correo guardado acá si nunca cargaron uno) */
interface Who {
  id: string
  name: string
  own: boolean
}

const ITERATIONS = 100_000
/** Intentos fallidos seguidos antes de esperar */
const MAX_FAILS = 6
const LOCK_MS = 15 * 60 * 1000
/** Lo que dura sin usarse una sesión propia */
const SESSION_MS = 180 * 24 * 60 * 60 * 1000
/** Una sesión de Gaming Zone ya comprobada no se vuelve a preguntar por este tiempo */
const GZ_CACHE_MS = 10 * 60 * 1000

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const b64 = (data: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const sha = async (text: string) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ITERATIONS }, key, 256)
  return b64(bits)
}

/** Para comparar nombres: sin mayúsculas, acentos, espacios ni símbolos ("Kawaga." y "kawaga" son el mismo) */
const nameKey = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ]/g, '')

export class Accounts extends DurableObject<AccountsEnv> {
  /** Referencia pública → cuenta (se arma la primera vez que hace falta) */
  private refs = new Map<string, string>()
  private gzCache = new Map<string, { who: Who; until: number }>()

  constructor(ctx: DurableObjectState, env: AccountsEnv) {
    super(ctx, env)
    const sql = ctx.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, id TEXT NOT NULL, used INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS emails (id TEXT PRIMARY KEY, email TEXT NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS saves (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS fails (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL, message TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0)')
    const columns = sql.exec<{ name: string }>('PRAGMA table_info(tickets)').toArray().map((c) => c.name)
    if (!columns.includes('seen')) sql.exec('ALTER TABLE tickets ADD COLUMN seen INTEGER NOT NULL DEFAULT 0')
    sql.exec('CREATE TABLE IF NOT EXISTS replies (id INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER NOT NULL, by TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)')
    // Las cuentas que ya existían cuando salió la demo tienen el juego completo
    if (!sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'veterans'").toArray().length) {
      sql.exec('CREATE TABLE veterans (id TEXT PRIMARY KEY)')
      for (const [table, column] of [['accounts', 'id'], ['sessions', 'id'], ['emails', 'id'], ['saves', 'id'], ['tickets', 'user']])
        sql.exec(`INSERT OR IGNORE INTO veterans (id) SELECT DISTINCT ${column} FROM ${table} WHERE ${column} != '' AND ${column} NOT LIKE 'guest-%'`)
    }
    for (const column of ['kind', 'info', 'note']) if (!columns.includes(column)) sql.exec(`ALTER TABLE tickets ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`)
  }

  /** ¿La cuenta ya existía cuando salió la demo? */
  async isVeteran(id: string): Promise<boolean> {
    return this.ctx.storage.sql.exec('SELECT 1 FROM veterans WHERE id = ?', id).toArray().length > 0
  }

  async register(name: unknown, password: unknown, email: unknown): Promise<Result<{ token: string; account: AccountInfo }>> {
    const shown = clean(name, 40)
    const pw = String(password ?? '')
    const mail = clean(email, 120)
    if (!validAccountName(shown) || !validAccountPassword(pw) || (mail && !validEmail(mail)) || !nameKey(shown)) return { ok: false, error: 'invalid' }
    const key = nameKey(shown)
    if (this.ctx.storage.sql.exec('SELECT 1 FROM accounts WHERE key = ?', key).toArray().length) return { ok: false, error: 'name-taken' }
    // Los nombres de los perfiles de Gaming Zone son de sus dueños: entran con Discord o con su contraseña de Gaming Zone
    const member = await gzMember(this.env, shown)
    if (member === null) return { ok: false, error: 'down' }
    if (member) return { ok: false, error: 'name-member' }
    const id = ACCOUNT_ID_PREFIX + crypto.randomUUID()
    const salt = b64(bytes(16))
    const hash = await hashPassword(pw, salt)
    // Mientras se calculaba el hash pudo registrarse otro con el mismo nombre
    if (this.ctx.storage.sql.exec('SELECT 1 FROM accounts WHERE key = ?', key).toArray().length) return { ok: false, error: 'name-taken' }
    this.ctx.storage.sql.exec('INSERT INTO accounts (id, name, key, salt, hash, at) VALUES (?, ?, ?, ?, ?, ?)', id, shown, key, salt, hash, Date.now())
    if (mail) await this.saveEmail({ id, name: shown, own: true }, mail)
    return { ok: true, value: { token: await this.newSession(id), account: { id, name: shown, email: mail || null } } }
  }

  async login(name: unknown, password: unknown): Promise<Result<{ token: string; account: AccountInfo }>> {
    const key = nameKey(clean(name, 40))
    const row = this.ctx.storage.sql.exec<{ id: string; name: string; salt: string; hash: string }>('SELECT id, name, salt, hash FROM accounts WHERE key = ?', key).toArray()[0]
    if (!row) return { ok: false, error: 'no-account' }
    const fail = this.ctx.storage.sql.exec<{ count: number; until: number }>('SELECT count, until FROM fails WHERE key = ?', key).toArray()[0]
    if (fail && fail.count >= MAX_FAILS && fail.until > Date.now()) return { ok: false, error: 'locked' }
    if ((await hashPassword(String(password ?? ''), row.salt)) !== row.hash) {
      const count = fail && fail.until > Date.now() ? fail.count + 1 : 1
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO fails (key, count, until) VALUES (?, ?, ?)', key, count, Date.now() + LOCK_MS)
      return { ok: false, error: count >= MAX_FAILS ? 'locked' : 'wrong' }
    }
    this.ctx.storage.sql.exec('DELETE FROM fails WHERE key = ?', key)
    if (await this.env.GOLD.get(this.env.GOLD.idFromName('global')).isBanned(row.id)) return { ok: false, error: 'banned' }
    return { ok: true, value: { token: await this.newSession(row.id), account: this.info({ id: row.id, name: row.name, own: true }) } }
  }

  async logout(token: unknown): Promise<void> {
    const t = String(token ?? '')
    if (t.startsWith(ACCOUNT_TOKEN_PREFIX)) this.ctx.storage.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha(t))
  }

  /** Quién es el dueño de la sesión (propia o de Gaming Zone) */
  async whoami(token: unknown): Promise<Result<Who>> {
    const t = clean(token, 3000)
    if (!t) return { ok: false, error: 'session' }
    if (t.startsWith(ACCOUNT_TOKEN_PREFIX)) {
      const hash = await sha(t)
      const row = this.ctx.storage.sql
        .exec<{ id: string; name: string; used: number }>('SELECT a.id AS id, a.name AS name, s.used AS used FROM sessions s JOIN accounts a ON a.id = s.id WHERE s.hash = ?', hash)
        .toArray()[0]
      if (!row || row.used + SESSION_MS < Date.now()) return { ok: false, error: 'session' }
      // Se anota el uso como mucho una vez por día (cada escritura cuenta)
      if (Date.now() - row.used > 24 * 60 * 60 * 1000) this.ctx.storage.sql.exec('UPDATE sessions SET used = ? WHERE hash = ?', Date.now(), hash)
      return { ok: true, value: { id: row.id, name: row.name, own: true } }
    }
    const cached = this.gzCache.get(t)
    if (cached && cached.until > Date.now()) return { ok: true, value: cached.who }
    const who = await gzWho(this.env, t)
    if (who === 'down') return { ok: false, error: 'down' }
    if (!who) return { ok: false, error: 'session' }
    const value = { ...who, own: false }
    if (this.gzCache.size > 500) this.gzCache.clear()
    this.gzCache.set(t, { who: value, until: Date.now() + GZ_CACHE_MS })
    return { ok: true, value }
  }

  async me(token: unknown): Promise<Result<AccountInfo>> {
    const who = await this.whoami(token)
    return who.ok ? { ok: true, value: this.info(who.value) } : who
  }

  /** Carga o cambia el correo; la primera vez de cada cuenta regala oro */
  async setEmail(token: unknown, email: unknown): Promise<Result<AccountInfo>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    const mail = clean(email, 120)
    if (!validEmail(mail)) return { ok: false, error: 'invalid' }
    await this.saveEmail(who.value, mail)
    return { ok: true, value: this.info(who.value) }
  }

  async getSave(token: unknown): Promise<Result<{ data: string | null; version: number }>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    const row = this.ctx.storage.sql.exec<{ data: string; version: number }>('SELECT data, version FROM saves WHERE id = ?', who.value.id).toArray()[0]
    return { ok: true, value: row ? { data: row.data, version: row.version } : { data: null, version: 0 } }
  }

  /** Guarda si nadie lo cambió desde `base`; si no, devuelve lo que hay (otro dispositivo guardó antes) */
  async putSave(token: unknown, data: unknown, base: unknown): Promise<Result<{ saved: boolean; data: string | null; version: number }>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    if (typeof data !== 'string' || data.length > SAVE_MAX) return { ok: false, error: 'invalid' }
    const row = this.ctx.storage.sql.exec<{ data: string; version: number }>('SELECT data, version FROM saves WHERE id = ?', who.value.id).toArray()[0]
    const current = row?.version ?? 0
    if (Number(base) !== current) return { ok: true, value: { saved: false, data: row?.data ?? null, version: current } }
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO saves (id, data, version, at) VALUES (?, ?, ?, ?)', who.value.id, data, current + 1, Date.now())
    return { ok: true, value: { saved: true, data: null, version: current + 1 } }
  }

  /** Perfil público por su referencia (ver shared/profile.ts), o null si esa cuenta no guardó nada */
  async profile(ref: string): Promise<PublicProfile | null> {
    if (!this.refs.has(ref)) {
      const known = new Set(this.refs.values())
      for (const { id } of this.ctx.storage.sql.exec<{ id: string }>('SELECT id FROM saves').toArray()) if (!known.has(id)) this.refs.set(await profileRef(id), id)
    }
    const id = this.refs.get(ref)
    if (!id) return null
    const row = this.ctx.storage.sql.exec<{ data: string; at: number }>('SELECT data, at FROM saves WHERE id = ?', id).toArray()[0]
    if (!row) return null
    try {
      const keys = (JSON.parse(row.data) as { keys?: Record<string, string> }).keys ?? {}
      const name = this.ctx.storage.sql.exec<{ name: string }>('SELECT name FROM accounts WHERE id = ?', id).toArray()[0]?.name ?? null
      return profileOf(JSON.parse(keys['ds-progress:{id}'] ?? '{}'), (map, mode) => Number(keys[`ds-best:{id}:${map}:${mode}`]), name, row.at)
    } catch {
      return null
    }
  }

  /** Un pedido de soporte. Sin sesión, va como invitado con el nombre que mande. */
  async sendTicket(token: unknown, guestName: unknown, email: unknown, subject: unknown, message: unknown, kind: unknown, info: unknown, ip: string): Promise<Result<{ id: number }>> {
    const who = token ? await this.whoami(token) : null
    if (who && !who.ok) return who
    const user = who?.value.id ?? ''
    const name = who?.value.name ?? (clean(guestName, 40) || 'Invitado')
    const mail = clean(email, 120)
    const title = clean(subject, SUPPORT_SUBJECT_MAX)
    const text = String(message ?? '').trim().slice(0, SUPPORT_MESSAGE_MAX)
    if (!validEmail(mail) || !title || text.length < 5) return { ok: false, error: 'invalid' }
    const hourAgo = Date.now() - 60 * 60 * 1000
    const recent = this.ctx.storage.sql
      .exec<{ n: number }>('SELECT COUNT(*) AS n FROM tickets WHERE at > ? AND ((user != \'\' AND user = ?) OR ip = ?)', hourAgo, user, ip)
      .one().n
    if (recent >= SUPPORT_PER_HOUR) return { ok: false, error: 'locked' }
    const id = this.ctx.storage.sql
      .exec<{ id: number }>('INSERT INTO tickets (user, name, email, subject, message, ip, at, kind, info) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', user, name, mail, title, text, ip, Date.now(), TICKET_KINDS.some((k) => k.id === kind) ? String(kind) : '', clean(info, SUPPORT_INFO_MAX))
      .one().id
    return { ok: true, value: { id } }
  }

  /** Los tickets, para los desarrolladores: primero los abiertos, del más nuevo al más viejo */
  async listTickets(token: unknown): Promise<Result<Ticket[]>> {
    const dev = await this.dev(token)
    if (!dev.ok) return dev
    const rows = this.ctx.storage.sql
      .exec<Omit<Ticket, 'done' | 'replies'> & { done: number }>('SELECT id, user, name, email, subject, message, kind, info, note, at, done FROM tickets ORDER BY done ASC, id DESC LIMIT 300')
      .toArray()
    const replies = this.repliesOf(rows.map((r) => r.id))
    return { ok: true, value: rows.map((r) => ({ ...r, done: !!r.done, replies: replies.get(r.id) ?? [] })) }
  }

  private repliesOf(tickets: number[]): Map<number, TicketReply[]> {
    const out = new Map<number, TicketReply[]>()
    if (!tickets.length) return out
    const wanted = new Set(tickets)
    for (const { ticket, ...r } of this.ctx.storage.sql.exec<{ id: number; ticket: number; by: string; text: string; at: number }>('SELECT id, ticket, by, text, at FROM replies WHERE ticket >= ? ORDER BY id', Math.min(...tickets)).toArray()) {
      if (wanted.has(ticket)) out.set(ticket, [...(out.get(ticket) ?? []), r])
    }
    return out
  }

  /** Responde un ticket: el jugador lo lee en Soporte. A un invitado no se puede (no hay cuenta donde dejarlo). */
  async replyTicket(token: unknown, id: unknown, text: unknown, done: unknown): Promise<Result<TicketReply>> {
    const dev = await this.dev(token)
    if (!dev.ok) return dev
    const said = String(text ?? '').trim().slice(0, SUPPORT_MESSAGE_MAX)
    const ticket = Math.floor(Number(id))
    if (!said || !this.ctx.storage.sql.exec("SELECT 1 FROM tickets WHERE id = ? AND user != ''", ticket).toArray().length) return { ok: false, error: 'invalid' }
    const reply = { by: dev.value.name, text: said, at: Date.now() }
    const row = this.ctx.storage.sql.exec<{ id: number }>('INSERT INTO replies (ticket, by, text, at) VALUES (?, ?, ?, ?) RETURNING id', ticket, reply.by, reply.text, reply.at).one()
    if (done) this.ctx.storage.sql.exec('UPDATE tickets SET done = 1 WHERE id = ?', ticket)
    return { ok: true, value: { id: row.id, ...reply } }
  }

  async noteTicket(token: unknown, id: unknown, note: unknown): Promise<Result<null>> {
    const dev = await this.dev(token)
    if (!dev.ok) return dev
    this.ctx.storage.sql.exec('UPDATE tickets SET note = ? WHERE id = ?', String(note ?? '').trim().slice(0, SUPPORT_NOTE_MAX), Math.floor(Number(id)))
    return { ok: true, value: null }
  }

  /** Los mensajes de soporte de la propia cuenta, con sus respuestas */
  async myTickets(token: unknown): Promise<Result<MyTicket[]>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    const rows = this.ctx.storage.sql
      .exec<{ id: number; subject: string; message: string; at: number; done: number; seen: number }>('SELECT id, subject, message, at, done, seen FROM tickets WHERE user = ? ORDER BY id DESC LIMIT 30', who.value.id)
      .toArray()
    const replies = this.repliesOf(rows.map((r) => r.id))
    return {
      ok: true,
      value: rows.map(({ seen, ...r }) => {
        const mine = (replies.get(r.id) ?? []).map(({ by: _by, ...reply }) => reply)
        return { ...r, done: !!r.done, replies: mine, unread: mine.some((reply) => reply.at > seen) }
      }),
    }
  }

  /** Vio las respuestas */
  async seeTickets(token: unknown): Promise<Result<null>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    this.ctx.storage.sql.exec('UPDATE tickets SET seen = ? WHERE user = ?', Date.now(), who.value.id)
    return { ok: true, value: null }
  }

  async resolveTicket(token: unknown, id: unknown, done: unknown): Promise<Result<null>> {
    const dev = await this.dev(token)
    if (!dev.ok) return dev
    this.ctx.storage.sql.exec('UPDATE tickets SET done = ? WHERE id = ?', done ? 1 : 0, Math.floor(Number(id)))
    return { ok: true, value: null }
  }

  /** Solo los desarrolladores, con su sesión de Discord o de Gaming Zone (las cuentas propias nunca) */
  private async dev(token: unknown): Promise<Result<Who>> {
    const who = await this.whoami(token)
    if (!who.ok) return who
    if (who.value.own) return { ok: false, error: 'forbidden' }
    // El Owner y los Developer (los nombra el Owner; se guardan con el oro)
    if (SUPPORT_DEVS.includes(who.value.id) || (await this.env.GOLD.get(this.env.GOLD.idFromName('global')).roleOf(who.value.id))) return who
    return { ok: false, error: 'forbidden' }
  }

  private async newSession(id: string): Promise<string> {
    const token = ACCOUNT_TOKEN_PREFIX + b64(bytes(32))
    this.ctx.storage.sql.exec('INSERT INTO sessions (hash, id, used) VALUES (?, ?, ?)', await sha(token), id, Date.now())
    return token
  }

  private info(who: Who): AccountInfo {
    const email = this.ctx.storage.sql.exec<{ email: string }>('SELECT email FROM emails WHERE id = ?', who.id).toArray()[0]?.email ?? null
    return { id: who.id, name: who.name, email }
  }

  private async saveEmail(who: Who, email: string): Promise<void> {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO emails (id, email, at) VALUES (?, ?, ?)', who.id, email, Date.now())
    await this.env.GOLD.get(this.env.GOLD.idFromName('global')).reward(who.id, who.name, 'email', REWARD_EMAIL)
  }
}
