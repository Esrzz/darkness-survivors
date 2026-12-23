import { useEffect } from 'react'
import { EVOLUTIONS, PASSIVES, WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'

/** Un arma evolucionó: sus partes se juntan y aparece la nueva. Jugando solo la partida espera (y cualquier tecla la saltea). `brief`: una que ya se conocía, solo un cartel mientras la partida sigue. */
export default function EvolutionCeremony({ id, quick, brief, low, onDone }: { id: WeaponId; quick: boolean; brief: boolean; low: boolean; onDone: () => void }) {
  const rule = EVOLUTIONS[id]
  useEffect(() => {
    const timer = window.setTimeout(onDone, brief ? 1500 : quick ? 1900 : 2500)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  if (!rule) return null
  if (brief)
    return (
      <div className="evo-brief" role="status">
        <img src={WEAPONS[id].icon} alt="" draggable={false} />
        <span><small>Evolución</small><strong>{WEAPONS[id].name}</strong></span>
      </div>
    )
  const parts = [...rule.from.map((w) => WEAPONS[w].icon), PASSIVES[rule.passive].icon]
  return (
    <div className={`evo${quick ? ' quick' : ''}${low ? ' low' : ''}`} role="status" onPointerDown={quick ? undefined : onDone}>
      <div className="evo-stage">
        {!low && <span className="evo-rays" aria-hidden="true" />}
        {parts.map((src, i) => {
          const angle = Math.PI + (i / Math.max(1, parts.length - 1)) * Math.PI
          return <img key={src} className="evo-part" src={src} alt="" draggable={false} style={{ '--x': `${Math.round(Math.cos(angle) * 170)}px`, '--y': `${Math.round(Math.sin(angle) * 60)}px` } as React.CSSProperties} />
        })}
        <img className="evo-new" src={WEAPONS[id].icon} alt="" draggable={false} />
      </div>
      <small>Evolución</small>
      <strong>{WEAPONS[id].name}</strong>
    </div>
  )
}
