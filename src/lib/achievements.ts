/**
 * Logros: se ganan jugando (no en partidas de prueba, con las teclas de desarrollo) y quedan guardados con la fecha en el
 * progreso de la cuenta (`progress.ts`). Cada uno mira una cifra: la mejor de una partida, una suma de todas las partidas
 * o si algo pasó alguna vez. Por ahora no dan premio.
 */
import { CHARACTERS } from '../game/sprite'
import { MAX_WEAPONS, WEAPONS } from '../game/upgrades'
import type { Player } from '../game/engine'
import type { WeaponId } from '../game/weapons'
import { readProgress, saveProgress, type AchievementStats } from './progress'

export type AchievementGroup = 'supervivencia' | 'matanza' | 'armas' | 'grupo'
type Metric = keyof AchievementStats

export interface Achievement {
  id: string
  group: AchievementGroup
  name: string
  description: string
  metric: Metric
  goal: number
}

export const ACHIEVEMENT_GROUPS: { id: AchievementGroup; label: string; icon: string }[] = [
  { id: 'supervivencia', label: 'Supervivencia', icon: '/game/icons/reloj.png' },
  { id: 'matanza', label: 'Matanza', icon: '/game/icons/guantelete.png' },
  { id: 'armas', label: 'Armas y nivel', icon: '/game/icons/tajo.png' },
  { id: 'grupo', label: 'Multijugador', icon: '/game/icons/corazon.png' },
]

/** Hay más armas que casilleros: el logro pide llenarlos todos */
const WEAPON_COUNT = MAX_WEAPONS

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'sobrevivir-5', group: 'supervivencia', name: 'Superviviente', description: 'Sobreviví 5 minutos en una partida.', metric: 'bestTime', goal: 5 * 60 },
  { id: 'sobrevivir-10', group: 'supervivencia', name: 'Resistente', description: 'Sobreviví 10 minutos en una partida.', metric: 'bestTime', goal: 10 * 60 },
  { id: 'sobrevivir-20', group: 'supervivencia', name: 'Inquebrantable', description: 'Sobreviví 20 minutos en una partida.', metric: 'bestTime', goal: 20 * 60 },
  { id: 'sobrevivir-30', group: 'supervivencia', name: 'Señor de la oscuridad', description: 'Sobreviví 30 minutos en una partida.', metric: 'bestTime', goal: 30 * 60 },
  { id: 'matar-1000', group: 'matanza', name: 'Cazador', description: 'Eliminá 1.000 enemigos en total.', metric: 'killsTotal', goal: 1000 },
  { id: 'matar-10000', group: 'matanza', name: 'Verdugo', description: 'Eliminá 10.000 enemigos en total.', metric: 'killsTotal', goal: 10000 },
  { id: 'matar-100000', group: 'matanza', name: 'Azote de la noche', description: 'Eliminá 100.000 enemigos en total.', metric: 'killsTotal', goal: 100000 },
  { id: 'masacre', group: 'matanza', name: 'Masacre', description: 'Eliminá 1.000 enemigos en una sola partida.', metric: 'bestKills', goal: 1000 },
  { id: 'nivel-25', group: 'armas', name: 'Veterano', description: 'Llegá a nivel 25 en una partida.', metric: 'bestLevel', goal: 25 },
  { id: 'nivel-50', group: 'armas', name: 'Leyenda', description: 'Llegá a nivel 50 en una partida.', metric: 'bestLevel', goal: 50 },
  { id: 'arma-maxima', group: 'armas', name: 'Maestro de armas', description: 'Llevá un arma a su nivel máximo.', metric: 'weaponMax', goal: 1 },
  { id: 'arsenal', group: 'armas', name: 'Arsenal completo', description: `Tené ${WEAPON_COUNT} armas a la vez.`, metric: 'bestWeapons', goal: WEAPON_COUNT },
  { id: 'personajes', group: 'armas', name: 'Polifacético', description: 'Jugá una partida con cada personaje.', metric: 'characters', goal: CHARACTERS.length },
  { id: 'grupo', group: 'grupo', name: 'Compañía', description: 'Jugá una partida en grupo.', metric: 'groupGames', goal: 1 },
  { id: 'revivir', group: 'grupo', name: 'Ángel guardián', description: 'Reviví a un compañero.', metric: 'revives', goal: 1 },
  { id: 'grupo-15', group: 'grupo', name: 'Hermandad', description: 'Sobreviví 15 minutos en grupo.', metric: 'bestGroupTime', goal: 15 * 60 },
]

/** Lo que lleva la partida en curso (para sumarlo a lo guardado) */
export interface RunStats {
  time: number
  kills: number
  level: number
  weapons: { id: WeaponId; level: number }[]
  character: string
  group: boolean
  revives: number
}

export const runOf = (me: Player, time: number, group: boolean): RunStats => ({
  time,
  kills: me.kills,
  level: me.level,
  weapons: me.weapons.map((w) => ({ id: w.id, level: w.level })),
  character: me.character,
  group,
  revives: me.revives,
})

/** Lo guardado más la partida en curso */
function merge(stats: AchievementStats, run: RunStats | null): AchievementStats {
  if (!run) return stats
  return {
    bestTime: Math.max(stats.bestTime, run.time),
    killsTotal: stats.killsTotal + run.kills,
    bestKills: Math.max(stats.bestKills, run.kills),
    bestLevel: Math.max(stats.bestLevel, run.level),
    weaponMax: Math.max(stats.weaponMax, run.weapons.some((w) => w.level >= WEAPONS[w.id].maxLevel) ? 1 : 0),
    bestWeapons: Math.max(stats.bestWeapons, run.weapons.length),
    characters: stats.characters.includes(run.character) ? stats.characters : [...stats.characters, run.character],
    groupGames: stats.groupGames + (run.group ? 1 : 0),
    revives: stats.revives + run.revives,
    bestGroupTime: run.group ? Math.max(stats.bestGroupTime, run.time) : stats.bestGroupTime,
  }
}

/** Cifra que mira un logro (para la barra de progreso) */
export const metricValue = (stats: AchievementStats, metric: Metric): number => {
  const v = stats[metric]
  return Array.isArray(v) ? v.length : v
}

/**
 * Revisa los logros con lo guardado más la partida en curso: desbloquea los que se cumplen y los devuelve. Con `commit`
 * (al terminar la partida) la partida se suma a lo guardado; si no (durante la partida), solo se miran.
 */
export function checkAchievements(accountId: string, run: RunStats | null, commit: boolean): Achievement[] {
  const progress = readProgress(accountId)
  const stats = merge(progress.stats, run)
  const gained = ACHIEVEMENTS.filter((a) => !progress.achievements[a.id] && metricValue(stats, a.metric) >= a.goal)
  if (!gained.length && !commit) return []
  const now = Date.now()
  for (const a of gained) progress.achievements[a.id] = now
  if (commit) progress.stats = stats
  saveProgress(accountId, progress)
  return gained
}

/** Lo guardado más la partida en curso, sin guardar nada (para mostrar el progreso) */
export const currentStats = (accountId: string): AchievementStats => readProgress(accountId).stats
