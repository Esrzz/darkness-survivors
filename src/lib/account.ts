/**
 * Cuentas propias del juego (nombre y contraseña, sin Discord): las guarda el Worker de este juego (ver worker/accounts.ts).
 * La sesión queda en este navegador. El correo es opcional y se puede cargar después, desde Configuración → Cuenta.
 */
import type { AccountError, AccountInfo } from '../../shared/account'
import type { Session } from './auth'
import type { RankingReview } from '../../shared/ranking'
import type { MyTicket, Ticket, TicketKind, TicketReply } from '../../shared/support'

const KEY = 'ds-account'

export interface StoredAccount extends Session {
  token: string
}

export function readAccount(): StoredAccount | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredAccount | null
    return a && typeof a.id === 'string' && typeof a.name === 'string' && typeof a.token === 'string' ? a : null
  } catch {
    return null
  }
}

export function storeAccount(account: StoredAccount | null): void {
  try {
    if (account) localStorage.setItem(KEY, JSON.stringify(account))
    else localStorage.removeItem(KEY)
  } catch {
    /* sin almacenamiento: dura hasta cerrar la pestaña */
  }
}

export type AccountResult<T> = { ok: true; value: T } | { ok: false; error: AccountError }

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<AccountResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.ok) return { ok: true, value: (res.status === 204 ? null : await res.json()) as T }
    const error = ((await res.json().catch(() => ({}))) as { error?: AccountError }).error
    return { ok: false, error: error ?? 'down' }
  } catch {
    return { ok: false, error: 'down' }
  }
}

export const registerAccount = (name: string, password: string, email: string) =>
  call<{ token: string; account: AccountInfo }>('POST', '/api/account/register', { name, password, email })
export const loginAccount = (name: string, password: string) => call<{ token: string; account: AccountInfo }>('POST', '/api/account/login', { name, password })
export const logoutAccount = (token: string) => call<null>('POST', '/api/account/logout', {}, token)
export const accountMe = (token: string) => call<AccountInfo>('GET', '/api/account/me', undefined, token)
export const setAccountEmail = (token: string, email: string) => call<AccountInfo>('POST', '/api/account/email', { email }, token)

/** Lo que el servidor puede hacer (si no puede mandar correos, no se ofrece recuperar la cuenta) */
export const accountOptions = () => call<{ recover: boolean }>('GET', '/api/account/options')
export const changePassword = (token: string, current: string, password: string) => call<null>('POST', '/api/account/password', { current, password }, token)
/** Cierra la sesión en todos los demás dispositivos */
export const logoutOthers = (token: string) => call<null>('POST', '/api/account/logout-others', {}, token)
/** Sin código, lo manda al correo; con él, lo confirma */
export const verifyEmail = (token: string, code?: string) => call<AccountInfo>('POST', '/api/account/verify', { code }, token)
export const startRecover = (name: string) => call<null>('POST', '/api/account/recover', { name })
export const finishRecover = (name: string, code: string, password: string) => call<{ token: string; account: AccountInfo }>('POST', '/api/account/recover/finish', { name, code, password })
/** Desarrolladores: los tiempos del ranking que esperan revisión */
export const listReviews = (token: string) => call<RankingReview[]>('GET', '/api/review', undefined, token)
export const decideReview = (token: string, id: number, ok: boolean) => call<{ done: boolean }>('POST', '/api/review', { id, ok }, token)

export const sendTicket = (token: string | null, ticket: { name: string; email: string; subject: string; message: string; kind: TicketKind; info: string }) =>
  call<{ id: number }>('POST', '/api/support', ticket, token ?? undefined)
export const listTickets = (token: string) => call<Ticket[]>('GET', '/api/support/tickets', undefined, token)
export const resolveTicket = (token: string, id: number, done: boolean) => call<null>('POST', '/api/support/resolve', { id, done }, token)
/** Le responde dentro del juego (y, con `done`, lo marca resuelto) */
export const replyTicket = (token: string, id: number, text: string, done: boolean) => call<TicketReply>('POST', '/api/support/reply', { id, text, done }, token)
export const noteTicket = (token: string, id: number, note: string) => call<null>('POST', '/api/support/note', { id, note }, token)
/** Los mensajes de soporte de esta cuenta, con las respuestas */
export const myTickets = (token: string) => call<MyTicket[]>('GET', '/api/support/mine', undefined, token)
export const seeTickets = (token: string) => call<null>('POST', '/api/support/seen', {}, token)

export const ACCOUNT_ERRORS: Record<AccountError, string> = {
  'name-taken': 'Ese nombre ya está en uso. Probá con otro.',
  'name-member': 'Ese nombre es de un perfil de Gaming Zone: entrá con Discord o con la contraseña de ese perfil.',
  invalid: 'Revisá los datos: el nombre va de 2 a 20 caracteres y la contraseña de 8 a 72.',
  short: 'La contraseña va de 8 a 72 caracteres.',
  common: 'Esa contraseña es muy fácil de adivinar. Elegí otra.',
  code: 'El código no es correcto o ya venció.',
  wrong: 'Nombre o contraseña incorrectos.',
  locked: 'Demasiados intentos. Probá de nuevo en 15 minutos.',
  'no-account': 'No hay ninguna cuenta con ese nombre.',
  session: 'Tu sesión venció. Iniciá sesión de nuevo.',
  down: 'No se pudo conectar. Probá de nuevo en un rato.',
  forbidden: 'Solo para los desarrolladores.',
  banned: 'Esta cuenta está bloqueada. Si creés que es un error, escribinos desde Soporte.',
}

/**
 * Pasa lo guardado en este navegador de una cuenta a otra (el invitado que crea su cuenta no pierde lo que juntó).
 * Mueve todas las claves con el id viejo.
 */
export function moveLocalData(from: string, to: string): void {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.includes(from)) continue
      localStorage.setItem(k.replaceAll(from, to), localStorage.getItem(k) ?? '')
      localStorage.removeItem(k)
    }
  } catch {
    /* sin almacenamiento: nada que mover */
  }
}
