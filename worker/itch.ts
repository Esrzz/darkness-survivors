// Compra en itch.io: el jugador entra a su cuenta de itch.io y vuelve con un código; acá se cambia por un permiso de un
// rato, se le pregunta a itch.io quién es y si tiene el juego, y el permiso se anula (no se guarda).
import { ITCH, itchOpen, itchReturn, type ItchError } from '../shared/full'

const API = 'https://api.itch.io'

export async function itchOwner(code: unknown, verifier: unknown, origin: string): Promise<{ ok: true; user: string } | { ok: false; error: ItchError }> {
  if (!itchOpen()) return { ok: false, error: 'closed' }
  if (typeof code !== 'string' || typeof verifier !== 'string' || !code || code.length > 500 || !/^[\w.~-]{43,128}$/.test(verifier)) return { ok: false, error: 'expired' }
  const call = (path: string, init: RequestInit = {}) => fetch(API + path, { ...init, signal: AbortSignal.timeout(8000) })
  try {
    const res = await call('/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: itchReturn(origin), client_id: ITCH.client }),
    })
    if (res.status >= 500) return { ok: false, error: 'down' }
    const token = ((await res.json().catch(() => null)) as { access_token?: unknown } | null)?.access_token
    if (!res.ok || typeof token !== 'string') return { ok: false, error: 'expired' }
    const headers = { Authorization: `Bearer ${token}` }
    try {
      const [profile, ownership] = await Promise.all([call('/profile', { headers }), call(`/games/${ITCH.game}/ownership`, { headers })])
      if (!profile.ok || !ownership.ok) return { ok: false, error: 'down' }
      const { user } = (await profile.json()) as { user?: { id?: number } }
      const { owns } = (await ownership.json()) as { owns?: boolean }
      if (!user?.id) return { ok: false, error: 'down' }
      return owns === true ? { ok: true, user: String(user.id) } : { ok: false, error: 'not-owned' }
    } finally {
      await call('/oauth/revoke', { method: 'POST', headers, body: new URLSearchParams({ token, client_id: ITCH.client }) }).catch(() => undefined)
    }
  } catch {
    return { ok: false, error: 'down' }
  }
}
