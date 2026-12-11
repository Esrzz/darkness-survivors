/** Colors and row order in the cartoon player atlas. */
export interface PlayerColor {
  id: string
  label: string
  swatch: string
  row: number
}

export const COLORS: PlayerColor[] = [
  { id: 'dorado', label: 'Dorado', swatch: '#e8b52e', row: 0 },
  { id: 'naranja', label: 'Naranja', swatch: '#d96427', row: 1 },
  { id: 'rojo', label: 'Rojo', swatch: '#b9323b', row: 2 },
  { id: 'violeta', label: 'Violeta', swatch: '#692783', row: 3 },
  { id: 'rosa', label: 'Rosa', swatch: '#b33f69', row: 4 },
  { id: 'plateado', label: 'Plateado', swatch: '#b7bec9', row: 5 },
  { id: 'negro', label: 'Negro', swatch: '#25272b', row: 6 },
  { id: 'verde', label: 'Verde', swatch: '#286043', row: 7 },
]

const LEGACY_COLORS: Record<string, string> = { azul: 'violeta', gris: 'plateado' }
const key = (accountId: string) => `ds-color:${accountId}`

/** Selected profile color, or null when the player has not chosen one yet. */
export function readColor(accountId: string): string | null {
  try {
    const saved = localStorage.getItem(key(accountId))
    const id = saved ? (LEGACY_COLORS[saved] ?? saved) : null
    return COLORS.some((color) => color.id === id) ? id : null
  } catch {
    return null
  }
}

export function storeColor(accountId: string, colorId: string) {
  try {
    localStorage.setItem(key(accountId), colorId)
  } catch {
    /* The selection lasts for this tab when storage is unavailable. */
  }
}
