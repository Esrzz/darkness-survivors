// Demo y juego completo. La demo es gratis: un mapa y un personaje, jugando solo. El juego completo se compra en itch.io
// (o lo da un Owner o Developer desde Usuarios). Quién lo tiene lo guarda y lo comprueba el Worker (ver worker/gold.ts).
import type { RoomMapId } from './room'

export const DEMO_MAP: RoomMapId = 'pradera'

/**
 * La venta en itch.io. Vacío: no se puede vincular ninguna compra. Los tres datos son públicos (la app de OAuth no usa clave secreta):
 * `client`, el Client ID de la app de OAuth; `game`, el número del juego; `page`, su página.
 */
export const ITCH = { client: 'b4529e3ec54f31b8aaae91870160b8ca', game: '5650838', page: 'https://esrzz.itch.io/darkness-survivors' }
/** La página ya es pública: se muestra «Comprar en itch.io». Mientras sea un borrador, solo se puede vincular una compra */
export const ITCH_PUBLIC: boolean = false
export const itchOpen = (): boolean => !!(ITCH.client && ITCH.game && ITCH.page)
/** Adónde vuelve itch.io después de confirmar (hay que cargar la misma en la app de OAuth) */
export const itchReturn = (origin: string): string => `${origin}/`

/** Por qué no se pudo vincular la compra */
export type ItchError = 'closed' | 'session' | 'down' | 'expired' | 'not-owned' | 'used' | 'banned'
