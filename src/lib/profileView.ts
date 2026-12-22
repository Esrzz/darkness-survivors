// Perfil abierto (uno solo, por encima de todo): cualquier nombre de jugador lo abre con `openProfile`.
import { profileOf, profileRef, type PublicProfile } from '../../shared/profile'
import { readProgress } from './progress'
import { readBest } from './ranking'

export interface ProfileTarget {
  name: string
  /** De quién es: su id (los de la sala, el propio) o la referencia que da el ranking */
  id?: string
  ref?: string
}

let shown: ProfileTarget | null = null
const listeners = new Set<() => void>()
export const shownProfile = () => shown
export function openProfile(target: ProfileTarget | null): void {
  shown = target
  listeners.forEach((l) => l())
}
export function onProfile(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** El propio, con lo de este navegador (también sirve para los invitados) */
export const ownProfile = (accountId: string, name: string): PublicProfile =>
  profileOf(readProgress(accountId), (map, mode) => readBest(accountId, map, mode) ?? 0, name, null)

/** El de otro: null si no se pudo pedir; «none» si no hay (nunca guardó nada en el servidor) */
export async function fetchProfile(target: ProfileTarget): Promise<PublicProfile | 'none' | null> {
  try {
    const ref = target.ref ?? (target.id ? await profileRef(target.id) : '')
    if (!ref) return 'none'
    const res = await fetch(`/api/profile/${ref}`, { cache: 'no-store' })
    if (res.status === 404) return 'none'
    return res.ok ? ((await res.json()) as PublicProfile) : null
  } catch {
    return null
  }
}
