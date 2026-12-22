import { readProgress } from './progress'

const key = (accountId: string) => `ds-logros-vistos:${accountId}`

/** Logros ganados después de la última vez que se miró Colección, Logros. La primera vez se toma todo como visto. */
export function newAchievements(accountId: string): string[] {
  try {
    const seen = localStorage.getItem(key(accountId))
    if (seen === null) {
      markAchievementsSeen(accountId)
      return []
    }
    return Object.entries(readProgress(accountId).achievements)
      .filter(([, at]) => (at ?? 0) > Number(seen))
      .map(([id]) => id)
  } catch {
    return []
  }
}

export function markAchievementsSeen(accountId: string): void {
  try {
    localStorage.setItem(key(accountId), String(Date.now()))
  } catch {
    /* sin almacenamiento: no hay avisos de nuevos */
  }
}
