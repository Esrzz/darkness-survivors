// Demo o juego completo, del lado del navegador: lo último que dijo el Worker (para no mostrar la demo mientras se conecta)
// y la ida y vuelta a itch.io para vincular la compra.
import { ITCH, itchReturn, type ItchError } from '../../shared/full'

/** Sin el id de la cuenta en la clave: no viaja al servidor (ver cloud.ts) */
const KEY = 'ds-full'
const FLOW = 'ds-itch'

export interface Pass {
  id: string
  full: boolean
  /** Pase para las salas */
  pass: string
}

export function readPass(id: string): Pass | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Pass | null
    return p && p.id === id ? { id, full: p.full === true, pass: String(p.pass ?? '') } : null
  } catch {
    return null
  }
}
export function storePass(pass: Pass): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(pass))
  } catch {
    /* sin almacenamiento: se vuelve a preguntar */
  }
}

const b64url = (data: Uint8Array) => btoa(String.fromCharCode(...data)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

/** Va a itch.io a confirmar la compra; al volver, `takeItch` tiene el código */
export async function goToItch(account: string): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  sessionStorage.setItem(FLOW, JSON.stringify({ verifier, state, account }))
  const params = new URLSearchParams({
    client_id: ITCH.client,
    scope: 'profile:me game:view:ownership',
    redirect_uri: itchReturn(location.origin),
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })
  location.href = `https://itch.io/user/oauth?${params}`
}

export interface ItchReturn {
  account: string
  verifier: string
  /** null: no dio permiso en itch.io */
  code: string | null
}

/** Si acaba de volver de itch.io, con qué (y saca el código de la dirección) */
export function takeItch(): ItchReturn | null {
  try {
    const url = new URL(location.href)
    const state = url.searchParams.get('state')
    const flow = JSON.parse(sessionStorage.getItem(FLOW) ?? 'null') as { verifier: string; state: string; account: string } | null
    if (!state || !flow || flow.state !== state) return null
    sessionStorage.removeItem(FLOW)
    const code = url.searchParams.get('code')
    for (const k of ['code', 'state', 'error', 'error_description']) url.searchParams.delete(k)
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    return { account: flow.account, verifier: flow.verifier, code }
  } catch {
    return null
  }
}

export async function linkItch(token: string, back: ItchReturn): Promise<ItchError | null> {
  if (!back.code) return 'expired'
  try {
    const res = await fetch('/api/account/itch', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: back.code, verifier: back.verifier }) })
    if (res.ok) return null
    return ((await res.json()) as { error?: ItchError }).error ?? 'down'
  } catch {
    return 'down'
  }
}

export const ITCH_ERRORS: Record<ItchError, string> = {
  closed: 'La venta todavía no está abierta.',
  session: 'Tu sesión venció. Iniciá sesión de nuevo.',
  down: 'No pudimos hablar con itch.io. Probá de nuevo en un rato.',
  expired: 'No se pudo confirmar con itch.io. Probá de nuevo.',
  'not-owned': 'Esa cuenta de itch.io no tiene el juego. Fijate que sea la misma con la que lo compraste.',
  used: 'Esa compra ya está vinculada a otra cuenta del juego. Si es tuya, escribinos desde Soporte.',
  banned: 'Esta cuenta está bloqueada.',
}
