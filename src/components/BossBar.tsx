import type { RefObject } from 'react'

export interface BossState {
  name: string
  /** En grupo puede haber uno por jugador: la barra suma la vida de todos */
  count: number
}

/** Barra del jefe, arriba y al medio. El relleno lo mueve el bucle de GameScreen (sin volver a armar la pantalla). */
export default function BossBar({ boss, fill }: { boss: BossState; fill: RefObject<HTMLSpanElement> }) {
  return (
    <div className="boss-bar" role="status" aria-label={`Jefe: ${boss.name}`}>
      <strong>
        {boss.name}
        {boss.count > 1 && <small> ×{boss.count}</small>}
      </strong>
      <span className="boss-bar-track"><span ref={fill} /></span>
    </div>
  )
}
