// Misiones del día y del mes: qué cuenta cada una, cuánto se lleva y el pago al terminar la partida. Cambian a la
// medianoche (ver shared/daily.ts); las definiciones están en shared/missions.ts.
import { useSyncExternalStore } from 'react'
import { DEMO_CHARACTER, dayOf } from '../../shared/daily'
import { DEMO_MAP } from '../../shared/full'
import { BASE_MISSIONS, cleanMission, missionsFor, type Metric, type MissionDef } from '../../shared/missions'
import { ROOM_MAPS } from '../../shared/room'
import { CHARACTERS } from '../game/sprite'
import { masteryTotal, WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import type { RunStats } from './achievements'
import type { MissionLog, Progress } from './progress'

// ---- Lo que cambió o creó el Owner: llega del Worker al entrar y queda guardado para la próxima
const KEY = 'ds-missions'
const clean = (list: unknown): MissionDef[] => (Array.isArray(list) ? list.map(cleanMission).filter((m) => m !== null) : [])
let saved: MissionDef[] = (() => {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  } catch {
    return []
  }
})()
const listeners = new Set<() => void>()
export function storeMissions(list: unknown): void {
  saved = clean(list)
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    /* sin almacenamiento: duran hasta cerrar la pestaña */
  }
  listeners.forEach((l) => l())
}
export const useMissionDefs = (): MissionDef[] => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => saved)

// ---- Cómo se ve y qué cuenta
export const ENEMY_WORDS: Record<string, [one: string, many: string]> = {
  cuervo: ['un cuervo', 'cuervos'],
  zombie: ['un zombi', 'zombis'],
  ghost: ['un fantasma', 'fantasmas'],
  esqueleto: ['un esqueleto', 'esqueletos'],
  cazador: ['un cazador maldito', 'cazadores malditos'],
  sepulturero: ['al Sepulturero', 'veces al Sepulturero'],
  rey: ['al Rey esqueleto', 'veces al Rey esqueleto'],
  arbol: ['al Árbol maldito', 'veces al Árbol maldito'],
  ahogado: ['un ahogado', 'ahogados'],
  llorona: ['a La Llorona', 'veces a La Llorona'],
}
const ICONS: Record<Metric, string> = { matar: 'guantelete', jefes: 'tumba', nivel: 'tajo', tiempo: 'reloj', monedas: 'moneda', signos: 'trebol', curar: 'corazon', robar: 'colmillo', evoluciones: 'eclipse', danio: 'ojo', partidas: 'reloj', maestria: 'armadura' }
export const iconOf = (m: MissionDef): string => (m.weapon && m.weapon in WEAPONS ? WEAPONS[m.weapon as WeaponId].icon : `/game/icons/${ICONS[m.metric]}.png`)

const number = (n: number) => n.toLocaleString('es-AR')
/** El texto de la misión: el que escribió el Owner o, si no, el que sale del objetivo */
export function textOf(m: MissionDef): string {
  if (m.text) return m.text
  const n = m.goal
  const minutes = Math.round((n / 60) * 10) / 10
  const time = `${number(minutes)} ${minutes === 1 ? 'minuto' : 'minutos'}`
  const enemy = m.enemy ? ENEMY_WORDS[m.enemy] : undefined
  const base: Record<Metric, string> = {
    matar: enemy ? `Eliminá ${n === 1 ? enemy[0] : `${number(n)} ${enemy[1]}`}` : `Eliminá ${n === 1 ? 'un enemigo' : `${number(n)} enemigos`}`,
    jefes: n === 1 ? 'Derrotá a un jefe' : `Derrotá a ${number(n)} jefes`,
    nivel: `Llegá a nivel ${number(n)}`,
    tiempo: m.best ? `Sobreviví ${time}` : `Jugá ${time}`,
    monedas: n === 1 ? 'Juntá una moneda' : `Juntá ${number(n)} monedas`,
    signos: n === 1 ? 'Abrí un signo de pregunta' : `Abrí ${number(n)} signos de pregunta`,
    curar: `Curate ${number(n)} de vida`,
    robar: `Robá ${number(n)} de vida`,
    evoluciones: n === 1 ? 'Conseguí una evolución' : `Conseguí ${number(n)} evoluciones`,
    danio: `Hacé ${number(n)} de daño`,
    partidas: n === 1 ? 'Jugá una partida' : `Jugá ${number(n)} partidas`,
    maestria: `Juntá ${number(n)} de Maestría`,
  }
  const weapon = m.weapon && m.weapon in WEAPONS ? ` con ${WEAPONS[m.weapon as WeaponId].name}` : ''
  const character = CHARACTERS.find((c) => c.id === m.character)
  const map = ROOM_MAPS.find((x) => x.id === m.map)
  return `${base[m.metric]}${weapon}${character ? `${weapon ? ', jugando' : ''} con ${character.name}` : ''}${map ? ` en ${map.name}` : ''}${m.best && m.metric !== 'nivel' ? ' en una partida' : ''}`
}

/** Pide algo que en la demo no está */
export const needsFull = (m: MissionDef): boolean =>
  (!!m.character && m.character !== DEMO_CHARACTER) || (!!m.map && m.map !== DEMO_MAP) || m.enemy === 'ghost' || m.enemy === 'rey'

/** Lo que aporta una partida */
function valueOf(m: MissionDef, run: RunStats): number {
  if ((m.character && m.character !== run.character) || (m.map && m.map !== run.map)) return 0
  switch (m.metric) {
    case 'matar':
      return m.enemy ? (run.killsByKind[m.enemy] ?? 0) : run.kills
    case 'jefes':
      return (run.killsByKind.sepulturero ?? 0) + (run.killsByKind.rey ?? 0) + (run.killsByKind.arbol ?? 0) + (run.killsByKind.llorona ?? 0)
    case 'nivel':
      return run.level
    case 'tiempo':
      return run.time
    case 'monedas':
      return run.coins
    case 'signos':
      return run.characterRun.chests
    case 'curar':
      return run.healed
    case 'robar':
      return run.stolen
    case 'evoluciones':
      return run.evolutions.length
    case 'danio':
      return m.weapon ? (run.weaponDamage[m.weapon] ?? 0) : run.damage
    case 'partidas':
      return run.quit ? 0 : 1
    case 'maestria':
      return masteryTotal(run.relics)
  }
}

/** Con qué nombre se guarda el avance: si el Owner cambia lo que se cuenta, empieza de cero (el objetivo y el premio, no) */
function keyOf(m: MissionDef): string {
  const what = ({ metric, best, character, map, weapon, enemy }: MissionDef) => [metric, best, character, map, weapon, enemy].join('|')
  const base = BASE_MISSIONS.find((b) => b.id === m.id)
  return base && what(base) === what(m) ? m.id : `${m.id}|${what(m)}`
}

export interface MissionState {
  mission: MissionDef
  value: number
  done: boolean
}
const stateOf = (list: MissionDef[], log: MissionLog, date: string): MissionState[] =>
  list.map((mission) => {
    const done = log.day === date && log.paid.includes(mission.id)
    return { mission, done, value: done ? mission.goal : Math.min(mission.goal, log.day === date ? (log.values[keyOf(mission)] ?? 0) : 0) }
  })

/** Las de hoy y las de este mes, con lo que se lleva de cada una */
export function missionState(progress: Progress, defs: MissionDef[] = saved, today = dayOf()): { day: MissionState[]; month: MissionState[] } {
  const now = missionsFor(defs, today)
  return { day: stateOf(now.day, progress.missions, today), month: stateOf(now.month, progress.monthly, today.slice(0, 7)) }
}

/** Las mismas, contando lo que lleva la partida en curso (se pagan recién al terminarla) */
export function liveMissions(progress: Progress, run: RunStats, defs: MissionDef[] = saved, today = dayOf()): { day: MissionState[]; month: MissionState[] } {
  const now = missionState(progress, defs, today)
  const add = (s: MissionState): MissionState => {
    if (s.done) return s
    const value = valueOf(s.mission, run)
    const total = Math.min(s.mission.goal, s.mission.best ? Math.max(s.value, value) : s.value + value)
    return { ...s, value: total, done: total >= s.mission.goal }
  }
  return { day: now.day.map(add), month: now.month.map(add) }
}

/** Suma una partida terminada a las misiones y paga las que se cumplen (cambia `progress`, no lo guarda); devuelve esas */
export function addToMissions(progress: Progress, run: RunStats, today = dayOf()): MissionDef[] {
  const now = missionsFor(saved, today)
  const month = today.slice(0, 7)
  if (progress.missions.day !== today) progress.missions = { day: today, values: {}, paid: [] }
  if (progress.monthly.day !== month) progress.monthly = { day: month, values: {}, paid: [] }
  const paid: MissionDef[] = []
  for (const [list, log] of [[now.day, progress.missions], [now.month, progress.monthly]] as const)
    for (const m of list) {
      const key = keyOf(m)
      const before = log.values[key] ?? 0
      log.values[key] = m.best ? Math.max(before, valueOf(m, run)) : before + valueOf(m, run)
      if (log.values[key] < m.goal || log.paid.includes(m.id)) continue
      log.paid.push(m.id)
      progress.coins += m.reward
      paid.push(m)
    }
  return paid
}
