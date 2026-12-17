// Oro en vivo: lo que se dicen el juego y el Worker. El oro de cada cuenta vive en su navegador (ver src/lib/progress.ts);
// el Worker solo guarda los envíos del desarrollador hasta que el navegador del usuario los aplica.

/** Única cuenta que puede dar y quitar oro (Misunder). El Worker lo comprueba con la sesión; acá solo decide si se ve el botón */
export const GOLD_ADMIN = '955813065255972864'
/** Lo más que se puede dar o quitar de una vez */
export const GOLD_MAX = 1_000_000

export interface GoldUser {
  id: string
  name: string
  /** Lo último que informó su navegador; null si nunca entró desde que existe esto */
  coins: number | null
  online: boolean
  /** Suma de los envíos que todavía no recibió */
  pending: number
}

export type GoldClientMessage =
  /** Primer mensaje: la sesión de Gaming Zone o, sin ella, el invitado */
  | { t: 'hello'; token: string }
  | { t: 'hello'; guest: { id: string; name: string } }
  | { t: 'coins'; coins: number }
  /** Envío ya aplicado */
  | { t: 'ack'; id: number; coins: number }
  /** Solo el desarrollador; negativo quita */
  | { t: 'give'; to: string; amount: number }

export type GoldServerMessage =
  | { t: 'ready' }
  | { t: 'denied' }
  | { t: 'grant'; id: number; amount: number }
  /** Solo al desarrollador, cada vez que algo cambia */
  | { t: 'users'; users: GoldUser[] }
