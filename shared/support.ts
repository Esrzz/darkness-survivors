// Soporte: los jugadores mandan un mensaje desde el juego y los desarrolladores lo ven como ticket.
import { GOLD_ADMIN } from './gold'

/** Quiénes ven los tickets (ids de Discord) */
export const SUPPORT_DEVS: readonly string[] = [GOLD_ADMIN]
export const SUPPORT_SUBJECT_MAX = 80
export const SUPPORT_MESSAGE_MAX = 2000
/** Tickets por hora de un mismo jugador o conexión */
export const SUPPORT_PER_HOUR = 5

export type TicketKind = 'error' | 'idea' | 'otro'
export const TICKET_KINDS: { id: TicketKind; label: string }[] = [
  { id: 'error', label: 'Un error' },
  { id: 'idea', label: 'Una idea' },
  { id: 'otro', label: 'Otra cosa' },
]
export const SUPPORT_INFO_MAX = 300
/** Largo máximo de una nota interna */
export const SUPPORT_NOTE_MAX = 500

export interface TicketReply {
  id: number
  text: string
  at: number
  /** Quién respondió (solo lo ven los desarrolladores) */
  by?: string
}

/** Un mensaje de soporte propio, como lo ve el jugador */
export interface MyTicket {
  id: number
  subject: string
  message: string
  at: number
  done: boolean
  replies: TicketReply[]
  /** Tiene una respuesta que todavía no vio */
  unread: boolean
}

export interface Ticket {
  id: number
  /** Id de la cuenta, o vacío si es un invitado */
  user: string
  name: string
  email: string
  subject: string
  message: string
  /** Los de antes no lo tienen */
  kind: TicketKind | ''
  /** Versión del juego, calidad gráfica, navegador y pantalla */
  info: string
  /** Nota interna: el jugador no la ve */
  note: string
  replies: TicketReply[]
  at: number
  done: boolean
}
