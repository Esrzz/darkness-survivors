// Oro en vivo y control de usuarios: lo que se dicen el juego y el Worker. El progreso de cada cuenta vive en su navegador
// (ver src/lib/progress.ts); el Worker guarda lo que manda el desarrollador hasta que el navegador del usuario lo aplica.

import type { MissionDef } from './missions'

/** Cuántos cumplieron cada misión: `now`, hoy (o este mes); `total`, los últimos 30 días (o 12 meses). `players`: cuántos jugaron hoy y este mes */
export interface MissionStats {
  players: { dia: number; mes: number }
  rows: { id: string; now: number; total: number }[]
}

/** El Owner (Misunder): controla a todos y da o saca el rango Developer. El Worker lo comprueba con la sesión */
export const GOLD_ADMIN = '955813065255972864'
/** Rango de una cuenta: el Owner es uno solo; los Developer los nombra él (solo cuentas de Discord) */
export type Role = 'owner' | 'dev'
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', dev: 'Developer' }
/** Las cuentas de Discord (y perfiles de Gaming Zone): las únicas que pueden ser Developer */
export const isDiscordId = (id: string) => /^\d{5,25}$/.test(id)
/** Lo más que se puede dar o quitar de una vez */
export const GOLD_MAX = 1_000_000
/** El oro puede quedar en negativo (deuda), hasta acá */
export const GOLD_MIN = -100_000_000

export interface GoldUser {
  id: string
  name: string
  /** Lo último que informó su navegador; null si nunca entró desde que existe esto */
  coins: number | null
  online: boolean
  /** Está en una partida */
  playing: boolean
  /** Última vez que entró o salió (null si no se sabe) */
  seen: number | null
  /** Suma de los envíos de oro que todavía no recibió */
  pending: number
  banned: boolean
  role: Role | null
  /** Tiene el juego completo (si no, la demo) */
  full: boolean
  /** Sumó demasiadas monedas en un día y nadie lo miró todavía (null: nada raro) */
  gain: number | null
}

/** Un arma o pasiva de la partida, con su nivel */
export interface RunSlot {
  id: string
  level: number
}

/** La partida que está jugando ahora */
export interface RunState {
  map: string
  /** Segundos de partida */
  clock: number
  level: number
  weapons: (RunSlot | null)[]
  passives: (RunSlot | null)[]
  /** En red */
  net: boolean
}

/** Lo que informa el navegador de cada usuario, para el panel del desarrollador */
export interface UserState {
  coins: number
  rerolls: number
  /** Las versiones viejas no lo mandan */
  banishes?: number
  achievements: string[]
  shop: Record<string, number>
  characters: string[]
  /** Colores desbloqueados por personaje (sin el de siempre) */
  colors: Record<string, string[]>
  /** Maestría de cada personaje (las versiones viejas no la mandan) */
  mastery?: Record<string, Record<string, number>>
  run: RunState | null
}

/** Cambios en la cuenta de un usuario: esperan a que entre, si no está */
export type AdminOp =
  | { k: 'achievement'; id: string; on: boolean }
  | { k: 'passive'; id: string; level: number }
  | { k: 'character'; id: string; on: boolean }
  | { k: 'color'; character: string; color: string; on: boolean }
  /** Cuánta Maestría de esa pasiva tiene ese personaje */
  | { k: 'mastery'; character: string; id: string; value: number }
  | { k: 'rerolls'; value: number }
  | { k: 'banishes'; value: number }
  /** Borra sus récords guardados (los del ranking los borra el Worker) */
  | { k: 'records' }
  /** Vuelve la cuenta a cero */
  | { k: 'reset' }

/** Cambios en la partida que está jugando (como el menú de desarrollo); si no está jugando, no pasa nada */
export type RunOp =
  | { k: 'weapon'; slot: number; id: string | null; level: number }
  | { k: 'passive'; slot: number; id: string | null; level: number }
  | { k: 'level'; level: number }
  | { k: 'clock'; seconds: number }

/** Lo que hizo un Owner o Developer desde el panel, para el historial */
export type LogAction =
  | { k: 'give'; amount: number; note?: string }
  /** Deshizo un envío de `amount` monedas */
  | { k: 'undo'; amount: number }
  | { k: 'op'; op: AdminOp }
  /** Tocó su partida (varios cambios seguidos cuentan como uno) */
  | { k: 'run' }
  | { k: 'ban'; on: boolean }
  | { k: 'role'; dev: boolean }
  | { k: 'full'; on: boolean }
export interface LogEntry {
  id: number
  at: number
  /** Quién lo hizo */
  by: string
  byName: string
  /** A quién */
  to: string
  toName: string
  what: LogAction
}
/** Largo máximo del motivo de un envío de monedas */
export const GOLD_NOTE_MAX = 120

/** Un amigo, o una solicitud: `sent`, la mandó esta cuenta; `asked`, se la mandaron. Los ids no se muestran: va la referencia de su perfil */
export interface Friend {
  ref: string
  name: string
  state: 'friend' | 'sent' | 'asked'
  online: boolean
  playing: boolean
  /** Última vez que entró o salió (null si no se sabe) */
  seen: number | null
}
export const FRIENDS_MAX = 100
/** Lo que pasó al pedir una amistad */
export type FriendNote = 'sent' | 'added' | 'already' | 'unknown' | 'many' | 'self' | 'full'

export type GoldClientMessage =
  /** Solo el Owner: guarda una misión (`nueva`: la crea) o la borra; una de fábrica vuelve a como era */
  | { t: 'mission'; def: MissionDef }
  | { t: 'missionDrop'; id: string }
  /** Misiones que ya cumplió hoy y este mes (todas, cada vez que cambian: repetir no suma) */
  | { t: 'missionsDone'; day: string; ids: string[]; month: string[] }
  /** Solo el Owner: cuántos cumplieron cada una */
  | { t: 'missionStats' }
  /** Amigos: pedir (por nombre o por la referencia de su perfil), aceptar, y rechazar o sacar */
  | { t: 'friend'; op: 'add'; name?: string; ref?: string }
  | { t: 'friend'; op: 'accept' | 'remove'; ref: string }
  /** Invita a un amigo conectado a la sala */
  | { t: 'invite'; ref: string; code: string }
  /** Primer mensaje: la sesión o, sin ella, el invitado */
  /** `device`: el navegador; `back`: se reconecta solo (no le saca el lugar a otro navegador con la misma cuenta) */
  | { t: 'hello'; token: string; device?: string; back?: boolean }
  | { t: 'hello'; guest: { id: string; name: string }; device?: string; back?: boolean }
  | { t: 'coins'; coins: number }
  /** Envío de oro ya aplicado */
  | { t: 'ack'; id: number; coins: number }
  /** Cambio de cuenta ya aplicado */
  | { t: 'done'; id: number }
  /** Cómo está su cuenta y su partida */
  | { t: 'state'; state: UserState }
  /** Entró a una partida o salió */
  | { t: 'playing'; on: boolean }
  // Solo el desarrollador:
  /** Negativo quita. `note`: el motivo, que le llega al jugador */
  | { t: 'give'; to: string; amount: number; note?: string }
  /** Deshace un envío de `amount` */
  | { t: 'undo'; to: string; amount: number }
  /** Abrió o cerró el panel de Usuarios: la lista llega solo mientras está abierto */
  | { t: 'list'; on: boolean }
  /** Pide el historial */
  | { t: 'log' }
  | { t: 'op'; to: string; op: AdminOp }
  | { t: 'run'; to: string; op: RunOp }
  | { t: 'ban'; to: string; on: boolean }
  /** Solo el Owner: da o saca el rango Developer */
  | { t: 'role'; to: string; dev: boolean }
  /** Le da el juego completo o lo deja en la demo */
  | { t: 'full'; to: string; on: boolean }
  /** Ya miró el aviso de monedas de ese usuario */
  | { t: 'gainSeen'; to: string }
  /** Ver el estado de un usuario (y seguir recibiéndolo mientras cambia); null deja de mirar */
  | { t: 'watch'; id: string | null }

export type GoldServerMessage =
  /** Las misiones que creó o cambió el Owner: al entrar y con cada cambio */
  | { t: 'missions'; list: MissionDef[] }
  | { t: 'missionStats'; stats: MissionStats }
  /** Los amigos y solicitudes, al entrar y cada vez que cambia algo */
  | { t: 'friends'; list: Friend[] }
  | { t: 'friendNote'; note: FriendNote; name: string }
  /** Un amigo lo invita a su sala */
  | { t: 'invited'; ref: string; name: string; code: string }
  /** Con su rango (null si no tiene), si tiene el juego completo y su pase para las salas */
  | { t: 'ready'; role: Role | null; full: boolean; pass: string }
  /** Le dieron o le sacaron el juego completo */
  | { t: 'full'; full: boolean }
  /** La cuenta se abrió en otro navegador */
  | { t: 'elsewhere' }
  /** Le cambiaron el rango */
  | { t: 'role'; role: Role | null }
  | { t: 'denied' }
  | { t: 'banned' }
  | { t: 'grant'; id: number; amount: number; note?: string }
  | { t: 'op'; id: number; op: AdminOp }
  | { t: 'run'; op: RunOp }
  /** El desarrollador lo está mirando: mientras tanto informa su partida seguido (si no, el Worker podría dormirse) */
  | { t: 'watching'; on: boolean }
  /** Solo al desarrollador, cada vez que algo cambia */
  | { t: 'users'; users: GoldUser[] }
  /** Solo al desarrollador: el historial, de lo más nuevo a lo más viejo */
  | { t: 'log'; rows: LogEntry[] }
  /** Solo al desarrollador: el usuario que mira; state null si nunca informó */
  | { t: 'watched'; id: string; state: UserState | null; online: boolean; at: number | null }
