// Misiones del día y del mes: las de fábrica y las que crea o cambia el Owner. Las definiciones se guardan en el Worker
// (worker/gold.ts) y le llegan a cada jugador; el avance y el pago van en su progreso (src/lib/missions.ts).
import { hash } from './daily'

/** Qué se cuenta */
export const METRICS = ['matar', 'jefes', 'nivel', 'tiempo', 'monedas', 'signos', 'curar', 'robar', 'evoluciones', 'danio', 'partidas', 'maestria'] as const
export type Metric = (typeof METRICS)[number]
/** Las del día: una de cada rotación, más las de todos los días y las de esa fecha. Las del mes: siempre, o solo ese mes */
export type MissionWhen = 'facil' | 'media' | 'dificil' | 'siempre' | 'fecha'
export const ROTATIONS = ['facil', 'media', 'dificil'] as const

export interface MissionDef {
  id: string
  period: 'dia' | 'mes'
  metric: Metric
  /** El tiempo, en segundos */
  goal: number
  reward: number
  /** Hay que lograrlo en una sola partida (si no, se suman las del día o del mes) */
  best: boolean
  when: MissionWhen
  /** Con `when: 'fecha'`: 2026-12-24, o 2026-12 si es del mes */
  date?: string
  /** Vacío: se escribe solo con el objetivo */
  text?: string
  /** Solo cuenta con este personaje, en este mapa, con esta arma (daño) o este enemigo (matar) */
  character?: string
  map?: string
  weapon?: string
  enemy?: string
  /** Apagada: no sale */
  off?: boolean
}

export const MISSION_TEXT_MAX = 80
export const MISSION_REWARD_MAX = 100_000
export const MISSION_GOAL_MAX = 1_000_000_000
/** Cuántas puede crear el Owner */
export const MISSIONS_MAX = 100

const day = (id: string, when: MissionWhen, metric: Metric, goal: number, reward: number, best = false): MissionDef => ({ id, period: 'dia', metric, goal, reward, best, when })
export const BASE_MISSIONS: MissionDef[] = [
  day('matar-300', 'facil', 'matar', 300, 20),
  day('nivel-8', 'facil', 'nivel', 8, 20, true),
  day('tiempo-4', 'facil', 'tiempo', 4 * 60, 20, true),
  day('monedas-20', 'facil', 'monedas', 20, 20),
  day('matar-1000', 'media', 'matar', 1000, 40),
  day('nivel-18', 'media', 'nivel', 18, 40, true),
  // (ocupa el lugar de la de los signos de pregunta, que ahora solo sueltan los jefes)
  day('maestria-5', 'media', 'maestria', 5, 40),
  day('curar-150', 'media', 'curar', 150, 40),
  day('jugar-12', 'media', 'tiempo', 12 * 60, 40),
  day('evolucion', 'dificil', 'evoluciones', 1, 80),
  day('jefe', 'dificil', 'jefes', 1, 80),
  day('tiempo-15', 'dificil', 'tiempo', 15 * 60, 80, true),
  day('matar-3000', 'dificil', 'matar', 3000, 80),
]
export const isBaseMission = (id: string): boolean => BASE_MISSIONS.some((m) => m.id === id)

const real = (date: string) => {
  const at = new Date(`${date.length === 7 ? `${date}-01` : date}T12:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(date)
}
export const validDate = (date: unknown, period: 'dia' | 'mes'): date is string =>
  typeof date === 'string' && (period === 'mes' ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/).test(date) && real(date)

/** La misión con solo lo que vale, o null si algo no sirve (la usan el Worker y el juego) */
export function cleanMission(data: unknown): MissionDef | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Partial<Record<keyof MissionDef, unknown>>
  const word = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/i.test(v) ? v : undefined)
  const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max
  const id = word(d.id)
  const metric = METRICS.find((m) => m === d.metric)
  const period = d.period === 'mes' ? 'mes' : 'dia'
  const when = (period === 'mes' ? (['siempre', 'fecha'] as const) : ([...ROTATIONS, 'siempre', 'fecha'] as const)).find((w) => w === d.when)
  if (!id || !metric || !when || !whole(d.goal, 1, MISSION_GOAL_MAX) || !whole(d.reward, 0, MISSION_REWARD_MAX)) return null
  if (when === 'fecha' && !validDate(d.date, period)) return null
  const text = typeof d.text === 'string' ? d.text.replace(/\s+/g, ' ').trim().slice(0, MISSION_TEXT_MAX) : ''
  const extra = Object.entries({
    date: when === 'fecha' ? (d.date as string) : undefined,
    text: text || undefined,
    character: word(d.character),
    map: word(d.map),
    weapon: metric === 'danio' ? word(d.weapon) : undefined,
    enemy: metric === 'matar' ? word(d.enemy) : undefined,
    off: d.off === true ? true : undefined,
  }).filter(([, v]) => v !== undefined)
  // El nivel siempre es el de una partida: no se suma
  return { id, period, metric, goal: d.goal, reward: d.reward, best: metric === 'nivel' || (metric !== 'partidas' && d.best === true), when, ...Object.fromEntries(extra) }
}

/** Todas: las de fábrica (con los cambios del Owner) y las que creó */
export function allMissions(saved: MissionDef[]): MissionDef[] {
  return [...BASE_MISSIONS.map((m) => saved.find((s) => s.id === m.id) ?? m), ...saved.filter((s) => !isBaseMission(s.id))]
}

/** Las que tocan en un día (2026-12-24): primero las tres de la rotación, después las fijas; y las de su mes */
export function missionsFor(saved: MissionDef[], today: string): { day: MissionDef[]; month: MissionDef[] } {
  const all = allMissions(saved).filter((m) => !m.off)
  const month = today.slice(0, 7)
  const fixed = (period: 'dia' | 'mes', date: string) => all.filter((m) => m.period === period && (m.when === 'siempre' || (m.when === 'fecha' && m.date === date)))
  // Sale la de número más alto ese día: agregar o sacar una no cambia el resto de los días
  const luck = (m: MissionDef) => hash(`mision ${today} ${m.id}`)
  const turn = ROTATIONS.flatMap((when) => all.filter((m) => m.period === 'dia' && m.when === when).sort((a, b) => luck(b) - luck(a)).slice(0, 1))
  return { day: [...turn, ...fixed('dia', today)], month: fixed('mes', month) }
}
