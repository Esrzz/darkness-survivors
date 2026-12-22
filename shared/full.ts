// Demo y juego completo. La demo es gratis: un mapa y un personaje, jugando solo. El juego completo se compra en itch.io
// (o lo da un Owner o Developer desde Usuarios). Quién lo tiene lo guarda y lo comprueba el Worker (ver worker/gold.ts).
import type { RoomMapId } from './room'

export const DEMO_MAP: RoomMapId = 'pradera'

/**
 * La venta en itch.io. Vacío: todavía no está abierta. Los tres datos son públicos (la app de OAuth no usa clave secreta):
 * `client`, el Client ID de la app de OAuth; `game`, el número del juego; `page`, su página.
 */
export const ITCH = { client: '', game: '', page: '' }
export const itchOpen = (): boolean => !!(ITCH.client && ITCH.game && ITCH.page)
/** Adónde vuelve itch.io después de confirmar (hay que cargar la misma en la app de OAuth) */
export const itchReturn = (origin: string): string => `${origin}/`

/** Por qué no se pudo vincular la compra */
export type ItchError = 'closed' | 'session' | 'down' | 'expired' | 'not-owned' | 'used' | 'banned'
