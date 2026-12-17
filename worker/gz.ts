// Sesiones de Gaming Zone (Discord o perfil con contraseña): las valida su Worker. Este solo lee el id y el nombre.

export interface GzEnv {
  /** Otra dirección para comprobar la sesión (solo para probar en esta computadora) */
  GAMING_ZONE_API?: string
}

export const gzApi = (env: GzEnv) => env.GAMING_ZONE_API ?? 'https://gaming-zone-api.gamingzone.workers.dev'
export const clean = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

/** Quién es el dueño de la sesión; null si no vale; 'down' si Gaming Zone no respondió */
export async function gzWho(env: GzEnv, token: string): Promise<{ id: string; name: string } | null | 'down'> {
  token = clean(token, 3000)
  try {
    const res = await fetch(`${gzApi(env)}/auth/me`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) })
    if (res.status === 401) return null
    if (res.status !== 200) return 'down'
    const part = token.split('.')[0].replaceAll('-', '+').replaceAll('_', '/')
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0)))) as { sub?: unknown; n?: unknown }
    return typeof data.sub === 'string' && /^\d{5,25}$/.test(data.sub) ? { id: data.sub, name: clean(data.n, 32) } : null
  } catch {
    return 'down'
  }
}

/** ¿Ese nombre es de un perfil de Gaming Zone? null si no se pudo saber */
export async function gzMember(env: GzEnv, name: string): Promise<boolean | null> {
  try {
    const res = await fetch(`${gzApi(env)}/nz/pw/status?name=${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(8000) })
    return res.ok ? !!((await res.json()) as { member?: boolean }).member : null
  } catch {
    return null
  }
}
