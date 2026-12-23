// Récord propio (en este navegador) y ranking de tiempos de todo el juego (el Worker, ver shared/ranking.ts).
import { readAccount } from './account'
import { readToken } from './auth'
import type { RankingBoard, RankingMode, RankingResult, RankingStanding, RankingSubmit } from '../../shared/ranking'

/** 754 segundos → «12:34» (y con horas, «1:02:03») */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const bestKey = (accountId: string, map: string, mode: RankingMode) => `ds-best:${accountId}:${map}:${mode}`

/** Mejor tiempo propio en ese mapa y modo, o null si todavía no hay */
export function readBest(accountId: string, map: string, mode: RankingMode): number | null {
  try {
    const v = Number(localStorage.getItem(bestKey(accountId, map, mode)))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}

export function storeBest(accountId: string, map: string, mode: RankingMode, time: number) {
  try {
    localStorage.setItem(bestKey(accountId, map, mode), String(time))
    // De los desafíos de otros días no hace falta acordarse
    if (map.startsWith('dia-')) for (const k of Object.keys(localStorage)) if (k.startsWith(`ds-best:${accountId}:dia-`) && !k.startsWith(`ds-best:${accountId}:${map}:`)) localStorage.removeItem(k)
  } catch {
    /* sin almacenamiento: no se guarda */
  }
}

export async function fetchRanking(map: string): Promise<RankingBoard | null> {
  try {
    const res = await fetch(`/api/ranking/${map}`, { cache: 'no-store' })
    return res.ok ? ((await res.json()) as RankingBoard) : null
  } catch {
    return null
  }
}

/** El ranking pide la sesión: cada uno solo manda y ve lo suyo */
const post = (map: string, body: unknown) =>
  fetch(`/api/ranking/${map}`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${readToken() ?? readAccount()?.token ?? ''}` }, body: JSON.stringify(body) })

/** El mejor tiempo y el puesto de una cuenta en el ranking */
export async function fetchStanding(map: string, accountId: string): Promise<RankingStanding | null> {
  if (accountId.startsWith('guest-')) return null
  try {
    const res = await post(map, { mine: true })
    return res.ok ? ((await res.json()) as RankingStanding) : null
  } catch {
    return null
  }
}

export async function submitRun(run: RankingSubmit): Promise<RankingResult | null> {
  try {
    const res = await post(run.map, run)
    return res.ok ? ((await res.json()) as RankingResult) : null
  } catch {
    return null
  }
}
