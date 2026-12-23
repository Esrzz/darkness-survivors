import { WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { ACHIEVEMENT_GROUPS, type Achievement } from '../lib/achievements'
import { iconOf, textOf } from '../lib/missions'
import type { MissionDef } from '../../shared/missions'
import type { ROOM_MAPS } from '../../shared/room'
import { sceneOf } from '../game/maps'

export type Toast = Achievement | { id: string; mission: MissionDef } | { id: string; map: (typeof ROOM_MAPS)[number] }

/** Logros recién ganados, mapas que abrieron y misiones recién cumplidas, abajo a la derecha y de a uno: con su ícono y una barra que se va gastando; se van solos. */
export default function AchievementToasts({ list, held, onDone }: { list: Toast[]; /** Hay otra ventana delante: esperan */ held: boolean; onDone: (id: string) => void }) {
  return (
    <div className={`toasts${held ? ' held' : ''}`} role="status">
      {list.slice(0, 1).map((a) => (
        <div key={a.id} className="toast" onAnimationEnd={(e) => e.target === e.currentTarget && onDone(a.id)}>
          <img className={'map' in a ? 'toast-map' : undefined} src={'map' in a ? sceneOf(a.map.id) : 'mission' in a ? iconOf(a.mission) : a.item && a.item in WEAPONS ? WEAPONS[a.item as WeaponId].icon : ACHIEVEMENT_GROUPS.find((g) => g.id === a.group)?.icon} alt="" draggable={false} />
          <span>
            <small>{'map' in a ? 'Mapa desbloqueado' : 'mission' in a ? 'Misión cumplida' : 'Logro'}</small>
            <strong>{'map' in a ? a.map.name : 'mission' in a ? textOf(a.mission) : a.name}</strong>
          </span>
          <i aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}
