// Ranking de tiempos (lo comparten el Worker y el juego). Sin dependencias.
import { ROOM_MAPS, type RoomMapId } from './room'
import { dailyBoard } from './daily'

/** Puestos que se guardan (y se mandan) por mapa y modo, y de a cuántos se muestran */
export const RANKING_SIZE = 100
export const RANKING_PAGE = 10
/** Solo: un jugador. Grupo: partida en red (2 a 4) */
export type RankingMode = 'solo' | 'grupo'
/** Tope de tiempo que se acepta (10 horas) */
export const RANKING_MAX_TIME = 36000

export interface RankingPlayer {
  name: string
  character: string
  /** Color del personaje (ver src/lib/color.ts) */
  color: string
  /** Para abrir su perfil (ver shared/profile.ts); los tiempos viejos no lo tienen */
  ref?: string
}

export interface RankingEntry {
  /** Segundos sobrevividos */
  time: number
  players: RankingPlayer[]
  /** Cuándo (ms desde 1970) */
  at: number
}

export type RankingBoard = Record<RankingMode, RankingEntry[]>

/** El mejor tiempo de una cuenta en un mapa y su puesto entre los guardados (null: no tiene, o quedó afuera) */
export type RankingStanding = Record<RankingMode, { position: number; time: number } | null>

/** Lo que manda el juego al terminar una partida que cuenta */
export interface RankingSubmit {
  /** El mapa o, en un desafío del día, su ranking (`Daily.board`) */
  map: string
  mode: RankingMode
  time: number
  players: (RankingPlayer & { id: string })[]
}

/** Respuesta al mandar un tiempo: el puesto que sacó (null si quedó fuera de los guardados) y el top de su mapa y modo */
export interface RankingResult {
  position: number | null
  top: RankingEntry[]
}

/** Un mapa o el desafío de algún día */
export const isBoard = (board: unknown): board is string => isRankingMap(board) || dailyBoard(board) !== null
export const isRankingMap = (map: unknown): map is RoomMapId => ROOM_MAPS.some((m) => m.id === map)
