// Cuentas del juego (un solo Durable Object, con SQLite): las propias, con nombre y contraseña, y el guardado del progreso
// de todas, también el de las de Discord. La contraseña se guarda solo como hash (PBKDF2) y la sesión, como hash del token.
import { DurableObject } from 'cloudflare:workers'
import {
  ACCOUNT_ID_PREFIX,
  ACCOUNT_PW_MAX,
  ACCOUNT_TOKEN_PREFIX,
  REWARD_EMAIL,
  SAVE_MAX,
  validAccountName,
  passwordProblem,
  validEmail,
  type AccountError,
  type AccountInfo,
} from '../shared/account'
import { SUPPORT_DEVS, SUPPORT_INFO_MAX, SUPPORT_MESSAGE_MAX, SUPPORT_NOTE_MAX, SUPPORT_PER_HOUR, SUPPORT_SUBJECT_MAX, TICKET_KINDS, type MyTicket, type Ticket, type TicketReply } from '../shared/support'
import { checkSave } from '../shared/save'
import { dayOf } from '../shared/daily'
import type { Gold } from './gold'
import { canMail, sendMail, type MailEnv } from './mail'
import { profileOf, profileRef, type PublicProfile } from '../shared/profile'
import { clean, gzMember, gzWho, type GzEnv } from './gz'

export interface AccountsEnv extends GzEnv, MailEnv {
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
/** Intentos fallidos de una misma conexión con una misma cuenta antes de esperar: así nadie puede dejar afuera a otro */
const MAX_FAILS = 6
/** Los de una conexión con cualquier cuenta (puede ser una casa o un colegio entero) */
const MAX_FAILS_IP = 40
/** Los de una cuenta desde cualquier lado: después solo se puede desde donde ya entró su dueño */
const MAX_FAILS_ACCOUNT = 60
const LOCK_MS = 15 * 60 * 1000
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/** Cuentas nuevas por hora desde una misma conexión */
const MAX_REGISTERS = 10
/** Desde dónde entró el dueño: se recuerda este tiempo */
const PLACE_MS = 90 * DAY
/** Códigos por correo: lo que duran, los intentos de cada uno y cuántos por día se mandan a una cuenta */
const CODE_MS = 15 * 60 * 1000
const CODE_TRIES = 5
const CODES_PER_DAY = 5
/** Lo que se guardan la conexión de un ticket (solo para el tope por hora) y el correo de uno resuelto */
const TICKET_IP_MS = DAY
const TICKET_EMAIL_MS = 90 * DAY
/** Lo que puede sumar una cuenta en un día sin que se avise en el panel */
const GAIN_ALERT = 30_000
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
    if (!sql.exec<{ name: string }>('PRAGMA table_info(emails)').toArray().some((c) => c.name === 'verified')) sql.exec('ALTER TABLE emails ADD COLUMN verified INTEGER NOT NULL DEFAULT 0')
    sql.exec('CREATE TABLE IF NOT EXISTS places (key TEXT PRIMARY KEY, at INTEGER NOT NULL)')
    sql.exec('CREATE TABLE IF NOT EXISTS codes (id TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT NOT NULL, until INTEGER NOT NULL, tries INTEGER NOT NULL, PRIMARY KEY (id, kind))')
    // Con cuánto empezó el día cada cuenta, para avisar si sube demasiado
    sql.exec('CREATE TABLE IF NOT EXISTS wealth (id TEXT PRIMARY KEY, day TEXT NOT NULL, start INTEGER NOT NULL)')
    // Una vez por día se borra lo que ya no hace falta
    void ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 60_000)
    })
    for (const column of ['kind', 'info', 'note']) if (!columns.includes(column)) sql.exec(`ALTER TABLE tickets ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`)
  }

  /** ¿La cuenta ya existía cuando salió la demo? */
  async isVeteran(id: string): Promise<boolean> {
    return this.ctx.storage.sql.exec('SELECT 1 FROM veterans WHERE id = ?', id).toArray().length > 0
  }

  async alarm(): Promise<void> {
    const sql = this.ctx.storage.sql
    const now = Date.now()
    sql.exec("UPDATE tickets SET ip = '' WHERE ip != '' AND at < ?", now - TICKET_IP_MS)
    sql.exec("UPDATE tickets SET email = '' WHERE done = 1 AND email != '' AND at < ?", now - TICKET_EMAIL_MS)
    sql.exec('DELETE FROM sessions WHERE used < ?', now - SESSION_MS)
    sql.exec('DELETE FROM fails WHERE until < ?', now)
    sql.exec('DELETE FROM codes WHERE until < ?', now)
    sql.exec('DELETE FROM places WHERE at < ?', now - PLACE_MS)
    await this.ctx.storage.setAlarm(now + DAY)
  }

  /** Cuántos lleva `key` en su ventana de tiempo */
  private count(key: string): number {
    const row = this.ctx.storage.sql.exec<{ count: number; until: number }>('SELECT count, until FROM fails WHERE key = ?', key).toArray()[0]
    return row && row.until > Date.now() ? row.count : 0
  }
  /** Suma uno (la ventana se cuenta desde el primero) y devuelve cuántos van */
  private hit(key: string, window: number): number {
    const row = this.ctx.storage.sql.exec<{ count: number; until: number }>('SELECT count, until FROM fails WHERE key = ?', key).toArray()[0]
    const now = Date.now()
    const open = row && row.until > now
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO fails (key, count, until) VALUES (?, ?, ?)', key, open ? row.count + 1 : 1, open ? row.until : now + window)
    return open ? row.count + 1 : 1
  }

  /** ¿Hay que esperar para probar una contraseña de esa cuenta desde ahí? */
  private locked(account: string, ip: string): boolean {
    if (this.count(`c:${account}|${ip}`) >= MAX_FAILS || this.count(`i:${ip}`) >= MAX_FAILS_IP) return true
    if (this.count(`a:${account}`) < MAX_FAILS_ACCOUNT) return false
    return !this.ctx.storage.sql.exec('SELECT 1 FROM places WHERE key = ?', `${account}|${ip}`).toArray().length
  }
  private failed(account: string, ip: string): AccountError {
    this.hit(`i:${ip}`, LOCK_MS)
    this.hit(`a:${account}`, LOCK_MS)
    return this.hit(`c:${account}|${ip}`, LOCK_MS) >= MAX_FAILS ? 'locked' : 'wrong'
  }
  /** Entró bien: desde ahí se confía */
  private trusted(account: string, ip: string): void {
    this.ctx.storage.sql.exec('DELETE FROM fails WHERE key = ?', `c:${account}|${ip}`)
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO places (key, at) VALUES (?, ?)', `${account}|${ip}`, Date.now())
  }
  private gold() {
    return this.env.GOLD.get(this.env.GOLD.idFromName('global'))
  }

  /** Lo que el juego puede ofrecer (sin correos configurados, no hay recuperación) */
  async options(): Promise<{ recover: boolean }> {
    return { recover: canMail(this.env) }
  }

  async register(name: unknown, password: unknown, email: unknown, ip: string): Promise<Result<{ token: string; account: AccountInfo }>> {
    const shown = clean(name, 40)
    const pw = String(password ?? '')
    const mail = clean(email, 120)
    if (!validAccountName(shown) || (mail && !validEmail(mail)) || !nameKey(shown)) return { ok: false, error: 'invalid' }
    const weak = passwordProblem(pw, shown)
    if (weak) return { ok: false, error: weak }
    if (this.count(`r:${ip}`) >= MAX_REGISTERS) return { ok: false, error: 'locked' }
    const key = nameKey(shown)
    if (this.ctx.storage.sql.exec('SELECT 1 FROM accounts WHERE key = ?', key).toArray().length) return { ok: false, error: 'name-taken' }
    // Los nombres de los perfiles de Gaming Zone son de sus dueños: entran con Discord o con su contraseña de Gaming Zone
    const member = await gzMember(this.env, shown)
    if (member === null) return { ok: false, error: 'down' }
    if (member) return { ok: false, error: 'name-member' }
    const id = ACCOUNT_ID_PREFIX + crypto.randomUUID()
    const salt = b64(bytes(16))
    const hash = await hashPassword(pw, salt)
    this.hit(`r:${ip}`, HOUR)
    // Mientras se calculaba el hash pudo registrarse otro con el mismo nombre
    if (this.ctx.storage.sql.exec('SELECT 1 FROM accounts WHERE key = ?', key).toArray().length) return { ok: false, error: 'name-taken' }
    this.ctx.storage.sql.exec('INSERT INTO accounts (id, name, key, salt, hash, at) VALUES (?, ?, ?, ?, ?, ?)', id, shown, key, salt, hash, Date.now())
    this.trusted(id, ip)
    if (mail) await this.saveEmail({ id, name: shown, own: true }, mail)
    return { ok: true, value: { token: await this.newSession(id), account: this.info({ id, name: shown, own: true }) } }
  }

  async login(name: unknown, password: unknown, ip: string): Promise<Result<{ token: string; account: AccountInfo }>> {
    const key = nameKey(clean(name, 40))
    const row = this.ctx.storage.sql.exec<{ id: string; name: string; salt: string; hash: string }>('SELECT id, name, salt, hash FROM accounts WHERE key = ?', key).toArray()[0]
    if (!row) return { ok: false, error: 'no-account' }
    if (this.locked(row.id, ip)) return { ok: false, error: 'locked' }
    if ((await hashPassword(String(password ?? '').slice(0, ACCOUNT_PW_MAX), row.salt)) !== row.hash) return { ok: false, error: this.failed(row.id, ip) }
    this.trusted(row.id, ip)
    if (await this.gold().isBanned(row.id)) return { ok: false, error: 'banned' }
    return { ok: true, value: { token: await this.newSession(row.id), account: this.info({ id: row.id, name: row.name, own: true }) } }
  }

  async logout(token: unknown): Promise<void> {
    const t = String(token ?? '')
    if (t.startsWith(ACCOUNT_TOKEN_PREFIX)) this.ctx.storage.sql.exec('DELETE FROM sessions WHERE hash = ?', await sha(t))
  }

  /** Como `whoami`, pero una cuenta bloqueada no pasa: sus sesiones solo sirven para escribir a Soporte */
  async active(token: unknown): Promise<Result<Who>> {
    const who = await this.whoami(token)
    return who.ok && (await this.gold().isBanned(who.value.id)) ? { ok: false, error: 'banned' } : who
  }

  /** Cambia la contraseña de una cuenta propia; las demás sesiones se cierran */
  async changePassword(token: unknown, current: unknown, password: unknown, ip: string): Promise<Result<null>> {
    const who = await this.active(token)
    if (!who.ok) return who
    if (!who.value.own) return { ok: false, error: 'forbidden' }
    const pw = String(password ?? '')
    const weak = passwordProblem(pw, who.value.name)
    if (weak) return { ok: false, error: weak }
    const { id } = who.value
    if (this.locked(id, ip)) return { ok: false, error: 'locked' }
    const row = this.ctx.storage.sql.exec<{ salt: string; hash: string }>('SELECT salt, hash FROM accounts WHERE id = ?', id).one()
    if ((await hashPassword(String(current ?? '').slice(0, ACCOUNT_PW_MAX), row.salt)) !== row.hash) return { ok: false, error: this.failed(id, ip) }
    this.trusted(id, ip)
    await this.setPassword(id, pw)
    await this.closeOthers(id, token)
    return { ok: true, value: null }
  }

  private async setPassword(id: string, pw: string): Promise<void> {
    const salt = b64(bytes(16))
    this.ctx.storage.sql.exec('UPDATE accounts SET salt = ?, hash = ? WHERE id = ?', salt, await hashPassword(pw, salt), id)
  }
  /** Cierra las sesiones de la cuenta, menos la de `keep`, y corta lo que tengan abierto */
  private async closeOthers(id: string, keep?: unknown): Promise<void> {
    this.ctx.storage.sql.exec('DELETE FROM sessions WHERE id = ? AND hash != ?', id, keep ? await sha(clean(keep, 3000)) : '')
    await this.gold().revoke(id)
  }

  /** Cierra todas las sesiones de una cuenta (lo pide el Worker, no el navegador) */
  async dropSessions(id: string): Promise<void> {
    await this.closeOthers(id)
  }

  async logoutOthers(token: unknown): Promise<Result<null>> {
    const who = await this.active(token)
    if (!who.ok) return who
    if (!who.value.own) return { ok: false, error: 'forbidden' }
    await this.closeOthers(who.value.id, token)
    return { ok: true, value: null }
  }

  /** Manda un código de seis números; false si ya se mandaron muchos o no salió */
  private async sendCode(id: string, kind: 'verify' | 'recover', email: string, name: string): Promise<'ok' | 'locked' | 'down'> {
    if (!canMail(this.env)) return 'down'
    if (this.count(`m:${id}`) >= CODES_PER_DAY) return 'locked'
    this.hit(`m:${id}`, DAY)
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO codes (id, kind, hash, until, tries) VALUES (?, ?, ?, ?, 0)', id, kind, await sha(`${id}:${kind}:${code}`), Date.now() + CODE_MS)
    const [subject, about] = kind === 'verify' ? ['Confirmá tu correo', 'Para confirmar tu correo, escribí este código en el juego'] : ['Recuperá tu cuenta', 'Para elegir una contraseña nueva, escribí este código en el juego']
    return (await sendMail(this.env, email, `${subject} · Darkness Survivors`, `Hola, ${name}.\n\n${about}: ${code}\n\nVale por 15 minutos. Si no lo pediste, no hagas nada: tu cuenta sigue igual.`)) ? 'ok' : 'down'
  }
  /** ¿Es el código que se le mandó? Vale una sola vez y se puede errar pocas veces */
  private async useCode(id: string, kind: 'verify' | 'recover', code: unknown): Promise<boolean> {
    const hash = await sha(`${id}:${kind}:${clean(code, 12).replace(/\s/g, '')}`)
    const sql = this.ctx.storage.sql
    const row = sql.exec<{ hash: string; until: number; tries: number }>('SELECT hash, until, tries FROM codes WHERE id = ? AND kind = ?', id, kind).toArray()[0]
    if (!row || row.until < Date.now() || row.tries >= CODE_TRIES) return false
    if (row.hash !== hash) {
      sql.exec('UPDATE codes SET tries = tries + 1 WHERE id = ? AND kind = ?', id, kind)
      return false
    }
    sql.exec('DELETE FROM codes WHERE id = ? AND kind = ?', id, kind)
    return true
  }

  /** Sin `code`, manda uno al correo de la cuenta; con él, lo confirma */
  async verifyEmail(token: unknown, code: unknown): Promise<Result<AccountInfo>> {
    const who = await this.active(token)
    if (!who.ok) return who
    const { id, name } = who.value
    const row = this.ctx.storage.sql.exec<{ email: string }>('SELECT email FROM emails WHERE id = ?', id).toArray()[0]
    if (!row) return { ok: false, error: 'invalid' }
    if (code === undefined) {
      const sent = await this.sendCode(id, 'verify', row.email, name)
      return sent === 'ok' ? { ok: true, value: this.info(who.value) } : { ok: false, error: sent }
    }
    if (!(await this.useCode(id, 'verify', code))) return { ok: false, error: 'code' }
    this.ctx.storage.sql.exec('UPDATE emails SET verified = 1 WHERE id = ? AND email = ?', id, row.email)
    return { ok: true, value: this.info(who.value) }
  }

  private byName(name: unknown) {
    return this.ctx.storage.sql.exec<{ id: string; name: string; email: string | null }>('SELECT a.id AS id, a.name AS name, e.email AS email FROM accounts a LEFT JOIN emails e ON e.id = a.id AND e.verified = 1 WHERE a.key = ?', nameKey(clean(name, 40))).toArray()[0]
  }

  /** Olvidó la contraseña: le manda un código si la cuenta tiene un correo confirmado. Conteste lo que conteste, no dice si lo tiene */
  async recover(name: unknown, ip: string): Promise<Result<null>> {
    if (!canMail(this.env)) return { ok: false, error: 'down' }
    if (this.hit(`o:${ip}`, HOUR) > 10) return { ok: false, error: 'locked' }
    const row = this.byName(name)
    if (row?.email) this.ctx.waitUntil(this.sendCode(row.id, 'recover', row.email, row.name))
    return { ok: true, value: null }
  }

  async finishRecover(name: unknown, code: unknown, password: unknown, ip: string): Promise<Result<{ token: string; account: AccountInfo }>> {
    if (this.count(`i:${ip}`) >= MAX_FAILS_IP) return { ok: false, error: 'locked' }
    const row = this.byName(name)
    const pw = String(password ?? '')
    const weak = passwordProblem(pw, clean(name, 40))
    if (weak) return { ok: false, error: weak }
    if (!row?.email || !(await this.useCode(row.id, 'recover', code))) {
      this.hit(`i:${ip}`, LOCK_MS)
      return { ok: false, error: 'code' }
    }
    if (await this.gold().isBanned(row.id)) return { ok: false, error: 'banned' }
    await this.setPassword(row.id, pw)
    await this.closeOthers(row.id)
    this.trusted(row.id, ip)
    return { ok: true, value: { token: await this.newSession(row.id), account: this.info({ id: row.id, name: row.name, own: true }) } }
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
    const who = await this.active(token)
    if (!who.ok) return who
    const mail = clean(email, 120)
    if (!validEmail(mail)) return { ok: false, error: 'invalid' }
    await this.saveEmail(who.value, mail)
    return { ok: true, value: this.info(who.value) }
  }

  async getSave(token: unknown): Promise<Result<{ data: string | null; version: number }>> {
    const who = await this.active(token)
    if (!who.ok) return who
    const row = this.ctx.storage.sql.exec<{ data: string; version: number }>('SELECT data, version FROM saves WHERE id = ?', who.value.id).toArray()[0]
    return { ok: true, value: row ? { data: row.data, version: row.version } : { data: null, version: 0 } }
  }

  /** Guarda si nadie lo cambió desde `base`; si no, devuelve lo que hay (otro dispositivo guardó antes) */
  async putSave(token: unknown, data: unknown, base: unknown): Promise<Result<{ saved: boolean; data: string | null; version: number }>> {
    const who = await this.active(token)
    if (!who.ok) return who
    if (typeof data !== 'string' || data.length > SAVE_MAX) return { ok: false, error: 'invalid' }
    const checked = checkSave(data)
    if (!checked) return { ok: false, error: 'invalid' }
    const row = this.ctx.storage.sql.exec<{ data: string; version: number }>('SELECT data, version FROM saves WHERE id = ?', who.value.id).toArray()[0]
    const current = row?.version ?? 0
    if (Number(base) !== current) return { ok: true, value: { saved: false, data: row?.data ?? null, version: current } }
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO saves (id, data, version, at) VALUES (?, ?, ?, ?)', who.value.id, data, current + 1, Date.now())
    if (checked.wealth !== null) await this.watchGain(who.value, checked.wealth, row?.data)
    return { ok: true, value: { saved: true, data: null, version: current + 1 } }
  }

  /** Avisa en el panel si la cuenta sumó demasiado en el día (lo que le dieron desde el panel no cuenta) */
  private async watchGain(who: Who, wealth: number, before: string | undefined): Promise<void> {
    const sql = this.ctx.storage.sql
    const today = dayOf()
    let start = sql.exec<{ start: number }>('SELECT start FROM wealth WHERE id = ? AND day = ?', who.id, today).toArray()[0]?.start
    if (start === undefined) {
      start = Math.floor((before && checkSave(before)?.wealth) || 0)
      sql.exec('INSERT OR REPLACE INTO wealth (id, day, start) VALUES (?, ?, ?)', who.id, today, start)
    }
    const gain = Math.floor(wealth - start)
    if (gain > GAIN_ALERT) await this.gold().suspect(who.id, who.name, gain, GAIN_ALERT)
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
  async dev(token: unknown): Promise<Result<Who>> {
    const who = await this.active(token)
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
    const row = this.ctx.storage.sql.exec<{ email: string; verified: number }>('SELECT email, verified FROM emails WHERE id = ?', who.id).toArray()[0]
    return { id: who.id, name: who.name, email: row?.email ?? null, own: who.own, verified: !!row?.verified, mail: canMail(this.env) }
  }

  private async saveEmail(who: Who, email: string): Promise<void> {
    // Cambiarlo lo deja sin confirmar
    this.ctx.storage.sql.exec('INSERT INTO emails (id, email, at, verified) VALUES (?, ?, ?, 0) ON CONFLICT (id) DO UPDATE SET verified = CASE WHEN email = excluded.email THEN verified ELSE 0 END, email = excluded.email, at = excluded.at', who.id, email, Date.now())
    await this.env.GOLD.get(this.env.GOLD.idFromName('global')).reward(who.id, who.name, 'email', REWARD_EMAIL)
  }
}
