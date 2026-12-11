/**
 * Color dominante del perfil: tiñe la capa y la bufanda del personaje. Se guarda en este navegador, por cuenta
 * (no hay servidor propio).
 */
export interface PlayerColor {
  id: string
  label: string
  /** Muestra en la interfaz */
  swatch: string
  /** Tono (0–360), saturación y brillo con que se tiñe; null = el rojo original del dibujo */
  tint: { h: number; s: number; v: number } | null
}

export const COLORS: PlayerColor[] = [
  { id: 'rojo', label: 'Rojo', swatch: '#9c2a30', tint: null },
  { id: 'azul', label: 'Azul', swatch: '#2e5a9c', tint: { h: 215, s: 0.7, v: 1.05 } },
  { id: 'verde', label: 'Verde', swatch: '#37804a', tint: { h: 132, s: 0.6, v: 0.9 } },
  { id: 'violeta', label: 'Violeta', swatch: '#6d3f9c', tint: { h: 272, s: 0.6, v: 1 } },
  { id: 'dorado', label: 'Dorado', swatch: '#c0922b', tint: { h: 41, s: 0.78, v: 1.25 } },
  { id: 'gris', label: 'Gris', swatch: '#77777f', tint: { h: 240, s: 0.06, v: 0.9 } },
]

const key = (accountId: string) => `ds-color:${accountId}`

/** Color elegido por la cuenta, o null si todavía no eligió. */
export function readColor(accountId: string): string | null {
  try {
    const id = localStorage.getItem(key(accountId))
    return COLORS.some((c) => c.id === id) ? id : null
  } catch {
    return null
  }
}

export function storeColor(accountId: string, colorId: string) {
  try {
    localStorage.setItem(key(accountId), colorId)
  } catch {
    /* sin almacenamiento: la elección dura hasta cerrar la pestaña */
  }
}
