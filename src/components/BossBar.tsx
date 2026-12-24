import type { RefObject } from 'react'

export interface BossState {
  name: string
  /** En grupo puede haber uno por jugador: la barra suma la vida de todos */
  count: number
}

/** Barra del jefe, arriba y al medio. El relleno y su rastro (`<i>`, lo que se acaba de perder) los mueve el bucle de GameScreen (sin volver a armar la pantalla). */
export default function BossBar({ boss, fill, style, text = true }: { boss: BossState; fill: RefObject<HTMLSpanElement>; style?: React.CSSProperties; /** Mostrar el nombre */ text?: boolean }) {
  return (
    <div className="boss-bar" data-hud="jefe" style={style} role="status" aria-label={`Jefe: ${boss.name}`}>
      {text && (
        <strong>
          {boss.name}
          {boss.count > 1 && <small> ×{boss.count}</small>}
        </strong>
      )}
      <span className="boss-bar-track"><i /><span ref={fill} /></span>
    </div>
  )
}
