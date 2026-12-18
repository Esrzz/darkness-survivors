// Soporte: los jugadores mandan un mensaje desde el juego y los desarrolladores lo ven como ticket.
import { GOLD_ADMIN } from './gold'

/** Quiénes ven los tickets (ids de Discord) */
export const SUPPORT_DEVS: readonly string[] = [GOLD_ADMIN]
export const SUPPORT_SUBJECT_MAX = 80
export const SUPPORT_MESSAGE_MAX = 2000
/** Tickets por hora de un mismo jugador o conexión */
export const SUPPORT_PER_HOUR = 5

export interface Ticket {
  id: number
  /** Id de la cuenta, o vacío si es un invitado */
  user: string
  name: string
  email: string
  subject: string
  message: string
  at: number
  done: boolean
}
