import { missionState } from '../lib/missions'
import { formatTime } from '../lib/ranking'
import type { Progress } from '../lib/progress'
import { dayLeft } from '../../shared/daily'

/** Lo que falta para que cambie el día: «5 h 20 min» */
export function leftText(): string {
  const total = Math.max(1, Math.ceil(dayLeft() / 60_000))
  const h = Math.floor(total / 60)
  return h ? `${h} h ${total % 60} min` : `${total} min`
}

/** Las tres misiones de hoy, con lo que se lleva de cada una. `just`: las que se cumplieron en la partida que terminó */
export default function Missions({ progress, just = [] }: { progress: Progress; just?: string[] }) {
  const list = missionState(progress)
  return (
    <section className="missions" aria-label="Misiones del día">
      <header>
        <h3>Misiones del día</h3>
        <small>Cambian en {leftText()}</small>
      </header>
      <ul>
        {list.map(({ mission, value, done }) => {
          const show = (v: number) => (mission.time ? formatTime(v) : Math.floor(v).toLocaleString('es-AR'))
          return (
            <li key={mission.id} className={`${done ? 'done' : ''}${just.includes(mission.id) ? ' just' : ''}`}>
              <img src={mission.icon} alt="" draggable={false} />
              <span className="mission-body">
                <b>{mission.text}</b>
                <span className="achievement-progress"><i style={{ width: `${(value / mission.goal) * 100}%` }} /><em>{show(value)} / {show(mission.goal)}</em></span>
              </span>
              <span className="mission-prize">
                {done ? '✓ ' : ''}+{mission.reward}<img src="/game/icons/moneda.png" alt="monedas" draggable={false} />
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
