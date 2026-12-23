// Vibración del celular: golpes y subir de nivel (se apaga en Configuración, Jugabilidad). El iPhone no deja usarla.
import { getSettings } from './settingsStore'
import { hasTouch } from './touch'

export const canBuzz = (): boolean => hasTouch() && 'vibrate' in navigator

/** Milisegundos, o una serie «vibra, espera, vibra…». `test`: aunque recién se esté prendiendo */
export function buzz(pattern: number | number[], test = false): void {
  if (!canBuzz() || (!test && !getSettings().other.vibrate)) return
  try {
    navigator.vibrate(pattern)
  } catch {
    /* el navegador no lo deja */
  }
}
