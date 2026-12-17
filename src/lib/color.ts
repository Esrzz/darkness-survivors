/** Colores del perfil y el orden de sus filas en el atlas del personaje. */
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

/** Colores del pelo (y de la capucha o el casco): los de la ropa más el marrón, que es el de fábrica */
export const HAIR_COLORS: PlayerColor[] = [{ id: 'marron', label: 'Marrón', swatch: '#6b4226', row: -1 }, ...COLORS]
/** Tonos con que se pinta cada color de pelo: sombra, medio y brillo */
export const HAIR_TONES: Record<string, readonly [string, string, string]> = {
  marron: ['#1a0e08', '#6b4226', '#b98656'],
  dorado: ['#2a1804', '#c58a1c', '#ffe382'],
  naranja: ['#240c04', '#c4521a', '#ffa95c'],
  rojo: ['#1d0508', '#9c2430', '#e8737a'],
  violeta: ['#140720', '#5f2a86', '#b07ad8'],
  rosa: ['#22060f', '#b33f69', '#f59dbd'],
  plateado: ['#14161c', '#98a0ae', '#f2f5fa'],
  negro: ['#060608', '#2b2d34', '#70757f'],
  verde: ['#06140b', '#286043', '#72b48c'],
}
/** Las dos partes de un aspecto «ropa/pelo» (ver `look.ts`); un texto viejo, sin pelo, devuelve `hair` vacío */
export const clothOf = (look: string): string => look.split('/')[0]
export const hairOf = (look: string): string => look.split('/')[1] ?? ''

const LEGACY_COLORS: Record<string, string> = { azul: 'violeta', gris: 'plateado' }
const key = (accountId: string) => `ds-color:${accountId}`

/** Color elegido por la cuenta, o null si todavía no eligió. */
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
    /* Sin almacenamiento: la elección dura hasta cerrar la pestaña */
  }
}
