/** Avisos de monedas que dio (o quitó) un desarrollador con un motivo: se muestran en el menú hasta que se cierran. */
export interface Notice {
  id: number
  amount: number
  note: string
}
interface Saved {
  /** El último que llegó: uno repetido no se vuelve a mostrar */
  last: number
  list: Notice[]
}

const KEY = (accountId: string) => `ds-avisos:${accountId}`
const listeners = new Set<() => void>()

function read(accountId: string): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY(accountId)) ?? 'null') as Saved | null
    if (s && typeof s.last === 'number' && Array.isArray(s.list)) return s
  } catch {
    /* sin almacenamiento */
  }
  return { last: 0, list: [] }
}
function write(accountId: string, saved: Saved): void {
  try {
    localStorage.setItem(KEY(accountId), JSON.stringify(saved))
  } catch {
    /* sin almacenamiento */
  }
  listeners.forEach((l) => l())
}

export const readNotices = (accountId: string): Notice[] => read(accountId).list
export function addNotice(accountId: string, notice: Notice): void {
  const saved = read(accountId)
  if (notice.id > saved.last) write(accountId, { last: notice.id, list: [...saved.list, notice].slice(-5) })
}
export const clearNotices = (accountId: string): void => write(accountId, { ...read(accountId), list: [] })
export function onNotices(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
