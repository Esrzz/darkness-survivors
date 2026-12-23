// Misiones del día: tres tareas cortas, las mismas para todos y siempre posibles en la demo. Cambian a la medianoche
// (ver shared/daily.ts), suman todas las partidas del día y pagan solas al terminar la partida en que se cumplen.
import { dayOf, hash } from '../../shared/daily'
import type { RunStats } from './achievements'
import type { Progress } from './progress'

export interface Mission {
  id: string
  text: string
  icon: string
  goal: number
  reward: number
  /** Lo que aporta una partida */
  of: (run: RunStats) => number
  /** Vale la mejor partida del día, en vez de la suma */
  best?: boolean
  time?: boolean
}

const icon = (name: string) => `/game/icons/${name}.png`
const minutes = (n: number) => n * 60
const bosses = (run: RunStats) => (run.killsByKind.sepulturero ?? 0) + (run.killsByKind.rey ?? 0)

/** Una de cada fila por día: fácil, media y difícil */
const POOL: Mission[][] = [
  [
    { id: 'matar-300', text: 'Eliminá 300 enemigos', icon: icon('guantelete'), goal: 300, reward: 20, of: (r) => r.kills },
    { id: 'nivel-8', text: 'Llegá a nivel 8', icon: icon('tajo'), goal: 8, reward: 20, of: (r) => r.level, best: true },
    { id: 'tiempo-4', text: 'Sobreviví 4 minutos en una partida', icon: icon('reloj'), goal: minutes(4), reward: 20, of: (r) => r.time, best: true, time: true },
    { id: 'monedas-20', text: 'Juntá 20 monedas', icon: icon('moneda'), goal: 20, reward: 20, of: (r) => r.coins },
  ],
  [
    { id: 'matar-1000', text: 'Eliminá 1.000 enemigos', icon: icon('guantelete'), goal: 1000, reward: 40, of: (r) => r.kills },
    { id: 'nivel-18', text: 'Llegá a nivel 18', icon: icon('tajo'), goal: 18, reward: 40, of: (r) => r.level, best: true },
    { id: 'signos-2', text: 'Abrí 2 signos de pregunta', icon: icon('trebol'), goal: 2, reward: 40, of: (r) => r.characterRun.chests },
    { id: 'curar-150', text: 'Curate 150 de vida', icon: icon('corazon'), goal: 150, reward: 40, of: (r) => r.healed },
    { id: 'jugar-12', text: 'Jugá 12 minutos', icon: icon('reloj'), goal: minutes(12), reward: 40, of: (r) => r.time, time: true },
  ],
  [
    { id: 'evolucion', text: 'Conseguí una evolución', icon: icon('eclipse'), goal: 1, reward: 80, of: (r) => r.evolutions.length },
    { id: 'jefe', text: 'Derrotá a un jefe', icon: icon('tumba'), goal: 1, reward: 80, of: bosses },
    { id: 'tiempo-15', text: 'Sobreviví 15 minutos en una partida', icon: icon('reloj'), goal: minutes(15), reward: 80, of: (r) => r.time, best: true, time: true },
    { id: 'matar-3000', text: 'Eliminá 3.000 enemigos', icon: icon('guantelete'), goal: 3000, reward: 80, of: (r) => r.kills },
  ],
]

export const missionsOf = (day = dayOf()): Mission[] => POOL.map((row, i) => row[hash(`mision ${i} ${day}`) % row.length])

/** Lo que lleva hoy cada misión */
export function missionState(progress: Progress, day = dayOf()): { mission: Mission; value: number; done: boolean }[] {
  const today = progress.missions.day === day ? progress.missions : null
  return missionsOf(day).map((mission) => ({ mission, value: Math.min(mission.goal, today?.values[mission.id] ?? 0), done: !!today?.paid.includes(mission.id) }))
}

/** Suma una partida terminada a las misiones de hoy y paga las que se cumplen (cambia `progress`, no lo guarda); devuelve esas */
export function addToMissions(progress: Progress, run: RunStats, day = dayOf()): Mission[] {
  if (progress.missions.day !== day) progress.missions = { day, values: {}, paid: [] }
  const today = progress.missions
  const paid: Mission[] = []
  for (const m of missionsOf(day)) {
    const before = today.values[m.id] ?? 0
    today.values[m.id] = m.best ? Math.max(before, m.of(run)) : before + m.of(run)
    if (today.values[m.id] < m.goal || today.paid.includes(m.id)) continue
    today.paid.push(m.id)
    progress.coins += m.reward
    paid.push(m)
  }
  return paid
}
