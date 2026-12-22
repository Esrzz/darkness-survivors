/** Qué notas del parche ya se vieron en este navegador. */
const KEY = 'ds-notas-vistas'
/** El commit con el que se armó esta versión (la nota más nueva) */
export const PATCH = __VERSION__.split(' ').pop() ?? ''

export function storeSeenPatch(): void {
  try {
    localStorage.setItem(KEY, PATCH)
  } catch {
    /* sin almacenamiento */
  }
}

/** La última que vio; null si ya jugaba de antes y nunca se anotó. Al que recién llega no se le avisa nada: queda en esta. */
export function readSeenPatch(): string | null {
  try {
    const seen = localStorage.getItem(KEY)
    if (seen) return seen
    if (Object.keys(localStorage).some((k) => k.startsWith('ds-progress:'))) return null
  } catch {
    return PATCH
  }
  storeSeenPatch()
  return PATCH
}
