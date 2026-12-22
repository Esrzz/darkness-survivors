// Partida en curso: se anota cada pocos segundos en este navegador. Si la pestaña se cierra (o se corta la luz) antes de que
// termine, al volver a entrar se suma a la cuenta lo que se había ganado: monedas, cifras y logros.
import { checkAchievements, type RunStats } from './achievements'
import { addCoins } from './progress'

interface Saved {
  account: string
  /** Cuándo se anotó (ms desde 1970) y si la pestaña avisó que se cerraba */
  at: number
  closed: boolean
  /** Monedas de todo el grupo: es lo que se suma a la cuenta */
  coins: number
  run: RunStats
  /** Invitado en una partida en red: su sala. Si todavía puede volver a esa partida, no se suma (se contaría dos veces) */
  room?: string
}

/** No lleva el id de la cuenta en la clave: así no viaja al servidor con el resto (ver cloud.ts) */
const PREFIX = 'ds-run:'
/** Sin aviso de cierre, se la da por perdida cuando lleva este tiempo sin anotarse (puede seguir abierta en otra pestaña) */
const STALE = 3 * 60 * 1000

export function saveRun(key: string, saved: Omit<Saved, 'at'>): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ ...saved, at: Date.now() } satisfies Saved))
  } catch {
    /* sin almacenamiento: esta partida se guarda recién al terminar */
  }
}

export function clearRun(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    /* sin almacenamiento */
  }
}

/** Borra lo anotado de las partidas de esa sala */
export function clearRoomRuns(room: string): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && (JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null)?.room === room) localStorage.removeItem(key)
    }
  } catch {
    /* sin almacenamiento, o algo ilegible: lo borra `recoverRuns` */
  }
}

/** Suma a la cuenta las partidas que quedaron cortadas (menos la de `waiting`, la sala a la que puede volver); devuelve cuántas eran y sus monedas */
export function recoverRuns(account: string, waiting?: string): { runs: number; coins: number } {
  const found = { runs: 0, coins: 0 }
  try {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))) {
      let saved: Saved | null = null
      try {
        saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null
      } catch {
        /* ilegible: se borra */
      }
      if (!saved?.run || typeof saved.at !== 'number') {
        localStorage.removeItem(key)
        continue
      }
      if (saved.account !== account || (waiting && saved.room === waiting) || (!saved.closed && Date.now() - saved.at < STALE)) continue
      localStorage.removeItem(key)
      const coins = Math.max(0, Math.floor(Number(saved.coins) || 0))
      checkAchievements(account, { ...saved.run, quit: true }, true)
      addCoins(account, coins)
      found.runs++
      found.coins += coins
    }
  } catch {
    /* sin almacenamiento */
  }
  return found
}
