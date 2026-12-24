import { dayLeft, dayOf } from '../../shared/daily'
import type { RunStats } from '../lib/achievements'
import { iconOf, liveMissions, missionState, needsFull, textOf, useMissionDefs, type MissionState } from '../lib/missions'
import { formatTime } from '../lib/ranking'
import type { Progress } from '../lib/progress'

/** Lo que falta para que cambie el día: «5 h 20 min» */
export function leftText(): string {
  const total = Math.max(1, Math.ceil(dayLeft() / 60_000))
  const h = Math.floor(total / 60)
  return h ? `${h} h ${total % 60} min` : `${total} min`
}

/** Lo que falta para que cambie el mes: «8 días», y el último día, las horas */
function monthLeft(): string {
  const [year, month, day] = dayOf().split('-').map(Number)
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate() - day
  return days ? `${days + 1} días` : leftText()
}

interface Props {
  progress: Progress
  /** La partida en curso: se suma lo que se lleva en ella */
  run?: RunStats
  /** Las que se cumplieron en la partida que terminó */
  just?: string[]
  /** Está en la demo: se marcan las que piden la versión completa */
  demo?: boolean
  /** Solo el Owner: abre el panel para crearlas y cambiarlas */
  onEdit?: () => void
}

/** Las misiones del día y del mes, con lo que se lleva de cada una */
export default function Missions({ progress, run, just = [], demo = false, onEdit }: Props) {
  const defs = useMissionDefs()
  const { day, month } = run ? liveMissions(progress, run, defs) : missionState(progress, defs)
  const group = (title: string, left: string, list: MissionState[], edit?: () => void) => (
    <section className="missions" aria-label={title}>
      <header>
        <h3>{title}</h3>
        <small>Cambian en {left}</small>
        {edit && <button type="button" className="link" onClick={edit}>Editar</button>}
      </header>
      <ul>
        {list.map(({ mission, value, done }) => {
          const show = (v: number) => (mission.metric === 'tiempo' ? formatTime(v) : Math.floor(v).toLocaleString('es-AR'))
          return (
            <li key={mission.id} className={`${done ? 'done' : ''}${just.includes(mission.id) ? ' just' : ''}`}>
              <img src={iconOf(mission)} alt="" draggable={false} />
              <span className="mission-body">
                <b>{textOf(mission)}</b>
                {demo && needsFull(mission) && <small className="full-tag">Versión completa</small>}
                <span className="achievement-progress"><i style={{ width: `${(value / mission.goal) * 100}%` }} /><em>{show(value)} / {show(mission.goal)}</em></span>
                {done && <span className="mission-stamp" aria-hidden="true">Cumplida</span>}
              </span>
              <span className="mission-prize">
                {done ? '✓ ' : ''}+{mission.reward.toLocaleString('es-AR')}<img src="/game/icons/moneda.png" alt="monedas" draggable={false} />
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
  if (!day.length && !month.length && !onEdit) return null
  return (
    <>
      {(day.length > 0 || onEdit) && group('Misiones del día', leftText(), day, onEdit)}
      {month.length > 0 && group('Misiones del mes', monthLeft(), month)}
    </>
  )
}
