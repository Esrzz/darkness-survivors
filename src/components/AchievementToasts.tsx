import { WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { ACHIEVEMENT_GROUPS, type Achievement } from '../lib/achievements'

/** Logros recién ganados, abajo y al medio: cada uno con su ícono y una barra que se va gastando; se van solos. */
export default function AchievementToasts({ list, onDone }: { list: Achievement[]; onDone: (id: string) => void }) {
  return (
    <div className="toasts" role="status">
      {list.map((a) => (
        <div key={a.id} className="toast" onAnimationEnd={(e) => e.target === e.currentTarget && onDone(a.id)}>
          <img src={a.item && a.item in WEAPONS ? WEAPONS[a.item as WeaponId].icon : ACHIEVEMENT_GROUPS.find((g) => g.id === a.group)?.icon} alt="" draggable={false} />
          <span>
            <small>Logro</small>
            <strong>{a.name}</strong>
          </span>
          <i aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}
