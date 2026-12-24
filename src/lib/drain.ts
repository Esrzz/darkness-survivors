/**
 * Rastro de una barra de vida: lo que se acaba de perder queda marcado un instante y después baja hasta la vida que hay.
 * Todo en fracción de la barra (0 a 1); el tiempo, en segundos.
 */
export interface Drain {
  /** Hasta dónde llega el rastro */
  at: number
  /** Desde cuándo hay algo perdido a la vista (el instante quieto se cuenta una vez, aunque sigan los golpes) */
  since: number
  clock: number
}
const HOLD = 0.35

export const newDrain = (share: number, clock: number): Drain => ({ at: share, since: clock, clock })

export function drain(d: Drain, share: number, clock: number): number {
  const dt = clock - d.clock
  d.clock = clock
  // Se curó, empezó otra partida o estuvo mucho sin dibujarse: sin rastro
  if (share >= d.at || dt < 0 || dt > 1) {
    d.at = share
    d.since = clock
  } else if (clock - d.since >= HOLD) {
    d.at = Math.max(share, d.at - dt * (0.06 + (d.at - share) * 3.5))
    if (d.at === share) d.since = clock
  }
  return d.at
}
