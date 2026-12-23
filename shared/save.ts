// Revisa el guardado que manda el navegador: que tenga la forma de un guardado y que niveles, compras y monedas sean
// posibles. No puede saber si cada moneda se ganó jugando; de eso avisa el Worker cuando una cuenta sube demasiado.
import { oldPrice, SHOP_FIRST, SHOP_LEVELS, SHOP_MAX, SHOP_STEP } from './shop'

/** Muchas más de las que se pueden juntar o comprar */
const COINS_MAX = 1_000_000_000
const COINS_MIN = -100_000_000
const ITEMS_MAX = 1_000_000
const KEYS_MAX = 400
/** Un arreglo o un objeto del progreso no llega a tener tantas cosas */
const LIST_MAX = 1000
/** Lo que vale un nuevo sorteo, un descarte o un personaje */
const ITEM_VALUE = 100

type Loose = Record<string, unknown>
const isObject = (v: unknown): v is Loose => !!v && typeof v === 'object' && !Array.isArray(v)
const within = (v: unknown, min: number, max: number) => v === undefined || (typeof v === 'number' && v >= min && v <= max)
const parse = (text: unknown): unknown => {
  try {
    return typeof text === 'string' ? JSON.parse(text) : undefined
  } catch {
    return undefined
  }
}

function possible(p: Loose): boolean {
  if (!within(p.coins, COINS_MIN, COINS_MAX) || !within(p.rerolls, 0, ITEMS_MAX) || !within(p.banishes, 0, ITEMS_MAX)) return false
  for (const list of [p.characters, p.weapons, p.bestiary, p.claimed, p.history]) if (list !== undefined && (!Array.isArray(list) || list.length > LIST_MAX)) return false
  for (const map of [p.shop, p.shopPaid, p.colors, p.achievements, p.stats, p.characterStats, p.mastery]) if (map !== undefined && (!isObject(map) || Object.keys(map).length > LIST_MAX)) return false
  for (const own of Object.values((p.mastery ?? {}) as Loose)) if (!isObject(own) || Object.keys(own).length > 20 || Object.values(own).some((n) => !Number.isInteger(n) || !within(n, 0, ITEMS_MAX))) return false
  const shop = (p.shop ?? {}) as Loose
  for (const [id, level] of Object.entries(shop)) if (!Number.isInteger(level) || !within(level, 0, SHOP_MAX[id] ?? SHOP_LEVELS)) return false
  for (const [id, paid] of Object.entries((p.shopPaid ?? {}) as Loose)) {
    if (paid === undefined || paid === null) continue
    const first = (SHOP_FIRST as Record<string, number>)[id]
    if (!Array.isArray(paid) || paid.length > (SHOP_MAX[id] ?? SHOP_LEVELS)) return false
    // Nadie pagó más que el precio: si no, al devolver volverían monedas que no existían
    if (paid.some((n, i) => !Number.isSafeInteger(n) || !within(n, 0, first ? Math.max(first * SHOP_STEP ** i, oldPrice(i + 1)) : COINS_MAX))) return false
  }
  return true
}

/** Cuánto tiene la cuenta, contando lo gastado: así comprar o devolver no parece que ganó */
function wealthOf(p: Loose): number {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  let total = n(p.coins) + (n(p.rerolls) + n(p.banishes) + (Array.isArray(p.characters) ? p.characters.length : 0)) * ITEM_VALUE
  const paid = (p.shopPaid ?? {}) as Record<string, number[] | undefined>
  for (const [id, level] of Object.entries((p.shop ?? {}) as Loose)) for (let i = 0; i < n(level); i++) total += n(paid[id]?.[i] ?? oldPrice(i + 1))
  return total
}

/** null si el guardado no puede ser; si no, cuánto tiene la cuenta (`wealth`; null si todavía no jugó) */
export function checkSave(data: string): { wealth: number | null } | null {
  const save = parse(data)
  if (!isObject(save) || !isObject(save.keys)) return null
  const entries = Object.entries(save.keys)
  if (entries.length > KEYS_MAX || entries.some(([k, v]) => !k.startsWith('ds-') || k.length > 200 || typeof v !== 'string')) return null
  const text = save.keys['ds-progress:{id}']
  if (text === undefined) return { wealth: null }
  const progress = parse(text)
  return isObject(progress) && possible(progress) ? { wealth: wealthOf(progress) } : null
}
