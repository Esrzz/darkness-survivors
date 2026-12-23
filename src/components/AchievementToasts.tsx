import { WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { ACHIEVEMENT_GROUPS, type Achievement } from '../lib/achievements'
import { iconOf, textOf } from '../lib/missions'
import type { MissionDef } from '../../shared/missions'

export type Toast = Achievement | { id: string; mission: MissionDef }

/** Logros recién ganados y misiones recién cumplidas, abajo a la derecha: cada uno con su ícono y una barra que se va gastando; se van solos. */
export default function AchievementToasts({ list, held, onDone }: { list: Toast[]; /** Hay otra ventana delante: esperan */ held: boolean; onDone: (id: string) => void }) {
  return (
    <div className={`toasts${held ? ' held' : ''}`} role="status">
      {list.map((a) => (
        <div key={a.id} className="toast" onAnimationEnd={(e) => e.target === e.currentTarget && onDone(a.id)}>
          <img src={'mission' in a ? iconOf(a.mission) : a.item && a.item in WEAPONS ? WEAPONS[a.item as WeaponId].icon : ACHIEVEMENT_GROUPS.find((g) => g.id === a.group)?.icon} alt="" draggable={false} />
          <span>
            <small>{'mission' in a ? 'Misión cumplida' : 'Logro'}</small>
            <strong>{'mission' in a ? textOf(a.mission) : a.name}</strong>
          </span>
          <i aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}
