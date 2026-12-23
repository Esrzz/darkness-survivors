// Sala de juego en red: lo que comparten el Worker (worker/index.ts) y el juego (src/net/). Sin dependencias.

/** Jugadores por sala */
export const ROOM_MAX_PLAYERS = 4
/** Código de sala: letras sin las que se confunden (I, L, O) */
export const ROOM_CODE_LENGTH = 5
export const ROOM_CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'

/** Mapas que se pueden votar. El id es el del motor (`maps.ts`). */
export const ROOM_MAPS = [
  { id: 'pradera', name: 'Llanuras pampeanas' },
  { id: 'teodelina', name: 'Teodelina fúnebre' },
  { id: 'castillo', name: 'Salón del Castillo de Teodelina' },
  { id: 'bosque', name: 'Bosque maldito' },
  { id: 'pantano', name: 'Pantano de las Ánimas' },
] as const
export type RoomMapId = (typeof ROOM_MAPS)[number]['id']
/** Cada mapa se abre con el logro de vencer al jefe del anterior (el primero está siempre abierto; ver `openMaps` en src/lib/progress.ts) */
export const MAP_LOCKS: Partial<Record<RoomMapId, { achievement: string; how: string }>> = {
  teodelina: { achievement: 'sepulturero', how: 'Derrotá al Sepulturero en Llanuras pampeanas' },
  castillo: { achievement: 'sepulturero-teodelina', how: 'Derrotá al Sepulturero en Teodelina fúnebre' },
  bosque: { achievement: 'rey-esqueleto', how: 'Derrotá al Rey esqueleto en Salón del Castillo de Teodelina' },
  pantano: { achievement: 'arbol-maldito', how: 'Derrotá al Árbol maldito en Bosque maldito' },
}
/** Mapa que abre un logro */
export const mapOpenedBy = (achievement: string) => ROOM_MAPS.find((m) => MAP_LOCKS[m.id]?.achievement === achievement)

export interface RoomPlayer {
  id: string
  name: string
  character: string | null
  color: string
  vote: RoomMapId | null
  /** Avisó que está listo (al anfitrión no se le pide) */
  ready: boolean
  /** Mapas que tiene abiertos (si falta, todavía no avisó y no frena a nadie) */
  maps?: string[]
}

/** A quiénes de la sala les falta abrir un mapa: solo se puede votar si lo tienen todos */
export const missingMap = (players: RoomPlayer[], map: RoomMapId): RoomPlayer[] => players.filter((p) => map in MAP_LOCKS && p.maps && !p.maps.includes(map))

export interface RoomState {
  code: string
  hostId: string
  /** Si alguien abre Configuración (Esc), la partida se frena para todos */
  sharedPause: boolean
  /** En el orden en que entraron (el anfitrión primero) */
  players: RoomPlayer[]
}

/** El mapa más votado, o null si no votó nadie o hay empate (y entonces no se puede comenzar). */
export function winningMap(players: RoomPlayer[]): RoomMapId | null {
  const votes = new Map<RoomMapId, number>()
  for (const p of players) if (p.vote) votes.set(p.vote, (votes.get(p.vote) ?? 0) + 1)
  let best: RoomMapId | null = null
  let top = 0
  let tied = false
  for (const [map, count] of votes) {
    if (count > top) {
      top = count
      best = map
      tied = false
    } else if (count === top) tied = true
  }
  return tied ? null : best
}

/** Por qué todavía no se puede comenzar, o null si se puede. `needReady`: desde la sala, todos tienen que avisar que están listos. */
export function startProblem(state: RoomState, needReady = false): string | null {
  if (state.players.length < 2) return 'Falta que entre alguien más.'
  if (state.players.some((p) => !p.character)) return 'Falta que todos elijan personaje.'
  if (state.players.some((p) => !p.vote)) return 'Falta que todos voten el mapa.'
  if (!winningMap(state.players)) return 'Hay empate en la votación del mapa.'
  const late = needReady ? state.players.filter((p) => p.id !== state.hostId && !p.ready) : []
  if (late.length) return `Falta que ${late.map((p) => p.name).join(', ')} ${late.length > 1 ? 'estén listos' : 'esté listo'}.`
  return null
}

/** Del juego a la sala */
export type ClientMessage =
  | { t: 'pick'; character: string; color: string }
  | { t: 'vote'; map: RoomMapId }
  /** Los mapas que tiene abiertos (al volver a la sala pudo haber abierto otro) */
  | { t: 'maps'; maps: string[] }
  | { t: 'ready'; on: boolean }
  | { t: 'sharedPause'; on: boolean }
  | { t: 'start' }
  /** El anfitrión: la partida terminó (el que vuelva a entrar ahora espera en la sala) */
  | { t: 'over' }
  /** Terminada la partida, el anfitrión: otra con los mismos personajes y mapa (`again`) o volver a la sala (`lobby`) */
  | { t: 'again' }
  | { t: 'lobby' }
  /** Se va a propósito (Salir): si es el anfitrión, la sala se cierra en el acto; si no, ya no puede volver a la partida */
  | { t: 'leave' }
  /** El anfitrión saca a uno: de la sala (no puede volver a entrar) o, si se desconectó, de la partida (sigue sin él) */
  | { t: 'kick'; id: string }
  /** Para armar la conexión directa (WebRTC): se le pasa tal cual al jugador `to` */
  | { t: 'signal'; to: string; data: unknown }

/** De la sala al juego */
export type ServerMessage =
  | { t: 'state'; state: RoomState }
  | { t: 'signal'; from: string; data: unknown }
  | { t: 'start'; map: RoomMapId; state: RoomState }
  /** Todos vuelven a la sala (terminó la partida) */
  | { t: 'lobby'; state: RoomState }
  /** Un jugador salió de la partida a propósito (no vuelve) */
  | { t: 'left'; id: string }
  /** La sala se cerró (se fue el anfitrión) o no se pudo entrar */
  | { t: 'closed'; reason: string }
