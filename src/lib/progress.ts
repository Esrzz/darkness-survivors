/**
 * Progreso de la cuenta en este navegador (no hay servidor): colores desbloqueados de cada personaje y enemigos
 * descubiertos para el Bestiario, logros ganados y las cifras que miran (ver `achievements.ts`).
 */
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import type { EnemyKind } from '../game/engine'
import type { WeaponId } from '../game/weapons'
import { MASTERY_IDS, masteryTotal, PASSIVES, WEAPONS, type Mastery, type Passive, type PassiveId } from '../game/upgrades'
import { COLORS } from './color'
import { oldPrice, SHOP_FIRST, SHOP_MAX, SHOP_STEP } from '../../shared/shop'
import { cleanRun, HISTORY_MAX, type RunRecord } from '../../shared/profile'
import { MAP_LOCKS, ROOM_MAPS, type RoomMapId } from '../../shared/room'

/** Lo que lleva hecho cada personaje, sumando sus partidas (para las tareas de los colores) */
export interface CharacterStats {
  kills: number
  /** Niveles subidos */
  levels: number
  /** Vida curada (Colmillo, regeneración, manzanas, Amuleto) */
  healed: number
  /** Daño hecho con críticos */
  crit: number
  /** Segundos jugados */
  time: number
  apples: number
  chests: number
  ghosts: number
}
export const emptyCharacterStats = (): CharacterStats => ({ kills: 0, levels: 0, healed: 0, crit: 0, time: 0, apples: 0, chests: 0, ghosts: 0 })

/**
 * Tarea de cada color: una cifra del personaje, sumando sus partidas, que hay que llevar hasta `goal`. El color con el que
 * empieza cada personaje ya lo tiene.
 */
export const COLOR_TASKS: Record<string, { stat: keyof CharacterStats; goal: number; text: string; unit?: 'time' }> = {
  rojo: { stat: 'kills', goal: 60000, text: 'Matá 60.000 enemigos' },
  dorado: { stat: 'levels', goal: 600, text: 'Subí 600 niveles' },
  verde: { stat: 'healed', goal: 12000, text: 'Curate 12.000 de vida' },
  naranja: { stat: 'crit', goal: 600000, text: 'Hacé 600.000 de daño crítico' },
  violeta: { stat: 'time', goal: 180 * 60, text: 'Sobreviví 180 minutos', unit: 'time' },
  rosa: { stat: 'apples', goal: 60, text: 'Comé 60 manzanas' },
  plateado: { stat: 'chests', goal: 10, text: 'Abrí 10 signos de pregunta' },
  negro: { stat: 'ghosts', goal: 10000, text: 'Matá 10.000 fantasmas' },
}

export interface MissionLog {
  day: string
  values: Record<string, number>
  paid: string[]
}

export interface Progress {
  /** Colores desbloqueados de cada personaje (el color por defecto siempre lo está) */
  colors: Record<string, string[]>
  /** Enemigos que ya aparecieron alguna vez */
  bestiary: EnemyKind[]
  /** Armas que tuvo alguna vez (las evoluciones, desde que se consiguieron) */
  weapons: WeaponId[]
  /** Logros ganados: id → cuándo (ms desde 1970) */
  achievements: Record<string, number>
  /** Logros cuyo premio ya se cobró */
  claimed: string[]
  /** Misiones de hoy (ver missions.ts): lo que se lleva de cada una y las ya pagadas */
  missions: MissionLog
  /** Lo mismo con las del mes (`day` es el mes: 2026-12) */
  monthly: MissionLog
  /** Últimas partidas, la más nueva primero */
  history: RunRecord[]
  /** La partida más larga de cada mapa y modo («castillo:solo»), para compararse al terminar */
  bestRuns: Record<string, RunRecord>
  /** Cifras acumuladas de las partidas (sin las de prueba) */
  stats: AchievementStats
  /** Lo hecho con cada personaje, sumando sus partidas, para las tareas de los colores */
  characterStats: Record<string, CharacterStats>
  /** Monedas para la tienda (se juntan en las partidas) */
  coins: number
  /** Rerolls comprados sin usar: cada uno vuelve a sortear las mejoras una vez, en cualquier partida */
  rerolls: number
  /** Descartes comprados sin usar: cada uno saca una mejora del sorteo por el resto de la partida */
  banishes: number
  /** Mapas que ya había jugado antes de que hubiera que abrirlos: los conserva */
  maps: string[]
  /** Personajes comprados (el primero viene con la cuenta, ver `ownsCharacter`) */
  characters: string[]
  /** Temporada en que se guardó (ver `SEASON`) */
  season: number
  /** Nivel comprado de cada pasiva en la tienda: lo tienen todos los personajes */
  shop: Partial<Record<PassiveId, number>>
  /** Lo que se pagó por cada uno de esos niveles, para devolver lo mismo (ver `refundOf`) */
  shopPaid: Partial<Record<PassiveId, number[]>>
  /** Maestría que juntó con cada personaje, sumando sus partidas (ver `MASTERY_IDS`) */
  mastery: Record<string, Mastery>
}

/** Lo que miran los logros: mejores marcas de una partida, sumas de todas y cosas que pasaron alguna vez */
export interface AchievementStats {
  /** Segundos de la partida más larga */
  bestTime: number
  killsTotal: number
  bestKills: number
  bestLevel: number
  /** 1 si alguna vez un arma llegó a su nivel máximo */
  weaponMax: number
  /** Más armas tenidas a la vez */
  bestWeapons: number
  /** Personajes con los que jugó */
  characters: string[]
  groupGames: number
  /** Compañeros que revivió */
  revives: number
  /** Segundos de la partida en grupo más larga */
  bestGroupTime: number
  /** Colores desbloqueados con tareas, en total y del personaje que más tiene (sin contar los de entrada) */
  colorsUnlocked: number
  bestCharacterColors: number
  /** Evoluciones conseguidas alguna vez y más evoluciones a la vez en una partida */
  evolutions: string[]
  bestEvolutions: number
  /** Vida robada (Colmillo, Espada vampírica): la mejor partida y en total */
  bestStolen: number
  stolenTotal: number
  /** Vida curada en la mejor partida (de cualquier forma) */
  bestHealed: number
  /** Más segundos seguidos sin recibir daño */
  bestCalm: number
  /** Monedas juntadas: la mejor partida y en total */
  bestCoins: number
  coinsTotal: number
  /** Daño hecho en la mejor partida */
  bestDamage: number
  /** Con cada personaje: segundos de la partida más larga, nivel más alto y evoluciones conseguidas */
  timeByCharacter: Record<string, number>
  levelByCharacter: Record<string, number>
  evolutionsByCharacter: Record<string, string[]>
  /** Daño crítico hecho con cada personaje, en total */
  critByCharacter: Record<string, number>
  /** Eliminados de cada tipo en total (los jefes cuentan para todo el grupo) */
  killsByKind: Record<string, number>
  /** Lo mismo con los jefes, mapa por mapa («teodelina:sepulturero») */
  bossesByMap: Record<string, number>
  /** El menor tiempo en vencer a cada jefe en cada mapa («mapa:jefe», segundos) */
  bossTimes: Record<string, number>
  /** Segundos de la partida más larga en cada mapa */
  timeByMap: Record<string, number>
  /** Más daño hecho con cada arma en una partida */
  damageByWeapon: Record<string, number>
  /** Con la Criatura: 1 si la encontró, niveles de pasivas comprados en total y más monedas gastadas en una visita */
  merchantMet: number
  merchantBought: number
  bestVisit: number
  /** Más pasivas tenidas a la vez */
  bestPassives: number
  /** Partidas terminadas, daño total y con cada arma */
  runs: number
  damageTotal: number
  weaponDamageTotal: Record<string, number>
  /** Maestría de cada personaje, en total: sale siempre de `Progress.mastery` */
  masteryByCharacter: Record<string, number>
}

const emptyStats = (): AchievementStats => ({ bestTime: 0, killsTotal: 0, bestKills: 0, bestLevel: 0, weaponMax: 0, bestWeapons: 0, characters: [], groupGames: 0, revives: 0, bestGroupTime: 0, colorsUnlocked: 0, bestCharacterColors: 0, evolutions: [], bestEvolutions: 0, bestStolen: 0, stolenTotal: 0, bestHealed: 0, bestCalm: 0, bestCoins: 0, coinsTotal: 0, bestDamage: 0, timeByCharacter: {}, levelByCharacter: {}, evolutionsByCharacter: {}, critByCharacter: {}, killsByKind: {}, bossesByMap: {}, bossTimes: {}, timeByMap: {}, damageByWeapon: {}, merchantMet: 0, merchantBought: 0, bestVisit: 0, bestPassives: 0, runs: 0, damageTotal: 0, weaponDamageTotal: {}, masteryByCharacter: {} })

const KINDS: EnemyKind[] = ['cuervo', 'zombie', 'ghost', 'esqueleto', 'cazador', 'sepulturero', 'rey', 'arbol', 'ahogado', 'llorona']
const key = (accountId: string) => `ds-progress:${accountId}`
const listeners = new Set<() => void>()

/**
 * Reinicio general: un progreso guardado en una temporada anterior vuelve a cero la primera vez que se lee (queda una copia
 * en `ds-progress-antes:<cuenta>`). Para reiniciar otra vez a todos, subir el número. Las cuentas de `KEEP_PROGRESS` (Misunder)
 * conservan lo suyo, con todos los personajes que ya podían usar.
 */
const SEASON = 1
const KEEP_PROGRESS = ['955813065255972864']

function restart(accountId: string, saved: string): void {
  const bests = Object.keys(localStorage).filter((k) => k.startsWith(`ds-best:${accountId}:`))
  localStorage.setItem(`ds-progress-antes:${accountId}`, JSON.stringify({ progress: saved, bests: Object.fromEntries(bests.map((k) => [k, localStorage.getItem(k)])) }))
  for (const k of bests) localStorage.removeItem(k)
  localStorage.setItem(key(accountId), JSON.stringify({ season: SEASON }))
}

/** Cuánta Maestría tiene cada personaje, en total */
export const masteryTotals = (mastery: Record<string, Mastery>): Record<string, number> => Object.fromEntries(Object.entries(mastery).map(([id, own]) => [id, masteryTotal(own)]))
/** La Maestría de un personaje, para empezar la partida con ella */
export const masteryOf = (accountId: string, character: string): Mastery => readProgress(accountId).mastery[character] ?? {}

export function readProgress(accountId: string): Progress {
  const progress: Progress = { colors: {}, bestiary: [], weapons: [], achievements: {}, claimed: [], missions: { day: '', values: {}, paid: [] }, monthly: { day: '', values: {}, paid: [] }, history: [], bestRuns: {}, stats: emptyStats(), characterStats: {}, coins: 0, rerolls: 0, banishes: 0, characters: [], season: SEASON, shop: {}, shopPaid: {}, mastery: {}, maps: [] }
  try {
    const saved = localStorage.getItem(key(accountId))
    const data = JSON.parse(saved ?? '{}') as Partial<Progress>
    if (saved && (data.season ?? 0) < SEASON) {
      if (!KEEP_PROGRESS.includes(accountId)) {
        restart(accountId, saved)
        return progress
      }
      if (!data.characters) data.characters = CHARACTERS.map((c) => c.id)
    }
    if (Array.isArray(data.characters)) progress.characters = CHARACTERS.map((c) => c.id).filter((id) => data.characters!.includes(id))
    if (data.colors && typeof data.colors === 'object') {
      for (const [character, list] of Object.entries(data.colors)) {
        if (Array.isArray(list)) progress.colors[character] = list.filter((id) => COLORS.some((c) => c.id === id))
      }
    }
    if (data.characterStats && typeof data.characterStats === 'object') {
      for (const [character, saved] of Object.entries(data.characterStats)) {
        if (!CHARACTERS.some((c) => c.id === character) || !saved || typeof saved !== 'object') continue
        const stats = emptyCharacterStats()
        for (const k of Object.keys(stats) as (keyof CharacterStats)[]) if (Number.isFinite(saved[k])) stats[k] = Math.max(0, Number(saved[k]))
        progress.characterStats[character] = stats
      }
    }
    if (data.mastery && typeof data.mastery === 'object') {
      for (const [character, saved] of Object.entries(data.mastery)) {
        if (!CHARACTERS.some((c) => c.id === character) || !saved || typeof saved !== 'object') continue
        const own: Mastery = {}
        for (const id of MASTERY_IDS) if (Number.isFinite(saved[id]) && saved[id]! >= 1) own[id] = Math.floor(saved[id]!)
        progress.mastery[character] = own
      }
    }
    // Puede quedar en negativo: el desarrollador puede quitar más de lo que hay (deuda)
    if (Number.isFinite(data.coins)) progress.coins = Math.floor(Number(data.coins))
    if (Number.isFinite(data.rerolls)) progress.rerolls = Math.max(0, Math.floor(Number(data.rerolls)))
    if (Number.isFinite(data.banishes)) progress.banishes = Math.max(0, Math.floor(Number(data.banishes)))
    if (data.shop && typeof data.shop === 'object') {
      for (const [id, level] of Object.entries(data.shop)) {
        if (id in PASSIVES && Number.isFinite(level)) progress.shop[id as PassiveId] = Math.min(shopMax(id as PassiveId), Math.max(0, Math.floor(Number(level))))
      }
    }
    if (data.shopPaid && typeof data.shopPaid === 'object') {
      for (const [id, paid] of Object.entries(data.shopPaid)) {
        if (id in PASSIVES && Array.isArray(paid) && paid.every((n) => Number.isSafeInteger(n) && n >= 0)) progress.shopPaid[id as PassiveId] = paid.slice(0, progress.shop[id as PassiveId] ?? 0)
      }
    }
    if (Array.isArray(data.weapons)) progress.weapons = data.weapons.filter((id): id is WeaponId => id in WEAPONS)
    if (Array.isArray(data.bestiary)) progress.bestiary = data.bestiary.filter((k): k is EnemyKind => KINDS.includes(k))
    if (data.achievements && typeof data.achievements === 'object') {
      for (const [id, at] of Object.entries(data.achievements)) if (Number.isFinite(at)) progress.achievements[id] = Number(at)
    }
    if (Array.isArray(data.claimed)) progress.claimed = data.claimed.filter((id) => typeof id === 'string')
    for (const which of ['missions', 'monthly'] as const) {
      const log = data[which]
      if (!log || typeof log.day !== 'string') continue
      progress[which].day = log.day
      for (const [id, v] of Object.entries(log.values ?? {})) if (Number.isFinite(v)) progress[which].values[id] = Math.max(0, Number(v))
      if (Array.isArray(log.paid)) progress[which].paid = log.paid.filter((id) => typeof id === 'string')
    }
    if (Array.isArray(data.history)) progress.history = data.history.map(cleanRun).filter((r) => r !== null).slice(0, HISTORY_MAX)
    if (data.bestRuns && typeof data.bestRuns === 'object') {
      for (const [k, saved] of Object.entries(data.bestRuns)) {
        const run = cleanRun(saved)
        if (run) progress.bestRuns[k] = run
      }
    }
    if (data.stats && typeof data.stats === 'object') {
      const st = data.stats as Partial<AchievementStats>
      for (const k of Object.keys(progress.stats) as (keyof AchievementStats)[]) {
        if (k === 'characters') progress.stats.characters = Array.isArray(st.characters) ? st.characters.filter((c) => CHARACTERS.some((x) => x.id === c)) : []
        else if (k === 'evolutions') progress.stats.evolutions = Array.isArray(st.evolutions) ? st.evolutions.filter((id) => id in WEAPONS) : []
        else if (k === 'timeByCharacter' || k === 'levelByCharacter') {
          for (const [c, v] of Object.entries(st[k] ?? {})) if (CHARACTERS.some((x) => x.id === c) && Number.isFinite(v)) progress.stats[k][c] = Math.max(0, Number(v))
        } else if (k === 'critByCharacter' || k === 'killsByKind' || k === 'bossesByMap' || k === 'bossTimes' || k === 'timeByMap' || k === 'damageByWeapon' || k === 'weaponDamageTotal') {
          for (const [c, v] of Object.entries(st[k] ?? {})) if (Number.isFinite(v)) progress.stats[k][c] = Math.max(0, Number(v))
        } else if (k === 'evolutionsByCharacter') {
          for (const [c, v] of Object.entries(st[k] ?? {})) if (CHARACTERS.some((x) => x.id === c) && Array.isArray(v)) progress.stats[k][c] = v.filter((id) => id in WEAPONS)
        } else if (k !== 'masteryByCharacter' && Number.isFinite(st[k])) progress.stats[k] = Math.max(0, Number(st[k]))
      }
    }
    progress.stats.masteryByCharacter = masteryTotals(progress.mastery)
    // Un guardado de antes no trae la lista: son los que ya jugó
    progress.maps = Array.isArray(data.maps) ? data.maps.filter((id) => typeof id === 'string') : Object.keys(progress.stats.timeByMap).filter((id) => progress.stats.timeByMap[id] > 0)
  } catch {
    /* guardado roto o sin almacenamiento: se empieza de cero */
  }
  return progress
}

export function saveProgress(accountId: string, progress: Progress) {
  try {
    localStorage.setItem(key(accountId), JSON.stringify(progress))
  } catch {
    /* sin almacenamiento: dura hasta cerrar la pestaña */
  }
  listeners.forEach((listener) => listener())
}

// Otra pestaña del mismo navegador guardó algo
window.addEventListener('storage', (event) => {
  if (event.key?.startsWith('ds-progress:')) listeners.forEach((listener) => listener())
})

/** Avisa cuando cambia el progreso (para refrescar menús abiertos). */
export function onProgress(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Colores que el personaje tiene desbloqueados, en el orden de `COLORS`. */
export function unlockedColors(accountId: string, characterId: string): string[] {
  const owned = new Set([defaultColorOf(characterId), ...(readProgress(accountId).colors[characterId] ?? [])])
  return COLORS.filter((c) => owned.has(c.id)).map((c) => c.id)
}

/** Las cifras del personaje más las de una partida */
export function addRun(saved: CharacterStats | undefined, run: CharacterStats): CharacterStats {
  const total = { ...(saved ?? emptyCharacterStats()) }
  for (const k of Object.keys(total) as (keyof CharacterStats)[]) {
    total[k] += run[k]
  }
  return total
}

/**
 * Desbloquea los colores del personaje cuyas tareas ya se cumplen con `stats` (lo guardado más, si hay, la partida en
 * curso). Devuelve los ids nuevos. No guarda: lo hace quien llama.
 */
export function unlockColors(progress: Progress, characterId: string, stats: CharacterStats): string[] {
  const base = defaultColorOf(characterId)
  const owned = new Set(progress.colors[characterId] ?? [])
  const gained: string[] = []
  for (const color of COLORS) {
    const task = COLOR_TASKS[color.id]
    if (color.id === base || owned.has(color.id) || !task || stats[task.stat] < task.goal) continue
    owned.add(color.id)
    gained.push(color.id)
  }
  if (gained.length) progress.colors[characterId] = COLORS.filter((c) => owned.has(c.id)).map((c) => c.id)
  return gained
}

/** Suma al Bestiario los enemigos vistos; devuelve true si había alguno nuevo. */
export function discoverEnemies(accountId: string, kinds: Iterable<EnemyKind>): boolean {
  const progress = readProgress(accountId)
  const known = new Set(progress.bestiary)
  let added = false
  for (const kind of kinds) {
    if (!known.has(kind) && KINDS.includes(kind)) {
      known.add(kind)
      added = true
    }
  }
  if (!added) return false
  progress.bestiary = KINDS.filter((k) => known.has(k))
  saveProgress(accountId, progress)
  return true
}

/** Suma a Desbloqueados las armas que tiene ahora; devuelve true si había alguna nueva. */
export function discoverWeapons(accountId: string, ids: Iterable<WeaponId>): boolean {
  const progress = readProgress(accountId)
  const known = new Set(progress.weapons)
  let added = false
  for (const id of ids) {
    if (!known.has(id) && id in WEAPONS) {
      known.add(id)
      added = true
    }
  }
  if (!added) return false
  progress.weapons = [...known]
  saveProgress(accountId, progress)
  return true
}

// ---------- Tienda ----------

/** Precio de un reroll */
export const REROLL_PRICE = 100
/** Precio de un descarte */
export const BANISH_PRICE = 100
/** Precio de cada personaje */
const CHARACTER_PRICE = 100
/** Los que cuestan otra cosa */
const CHARACTER_PRICES: Record<string, number> = { cuervo: 1000, manatitood: 1000 }
export const characterPrice = (id: string): number => CHARACTER_PRICES[id] ?? CHARACTER_PRICE
/** Personajes que no se venden: solo se consiguen con un logro (o los da un administrador) */
export const CHARACTER_ACHIEVEMENT: Record<string, string> = { criatura: 'criatura-1000' }
export const shopMax = (id: PassiveId): number => SHOP_MAX[id] ?? PASSIVES[id].maxLevel
/** Precio del próximo nivel de la pasiva (`level` es el que se compraría) */
export const shopPrice = (id: PassiveId, level: number): number => SHOP_FIRST[id] * SHOP_STEP ** (level - 1)
/** Parte de lo pagado que vuelve al devolver */
export const REFUND_SHARE = 0.8
const refunded = (paid: number): number => Math.floor(paid * REFUND_SHARE)
/** Lo que vuelve al devolver el último nivel comprado: una parte de lo que se pagó (sin anotar, se compró al precio de antes) */
export const refundOf = (progress: Progress, id: PassiveId): number => {
  const level = progress.shop[id] ?? 0
  return level > 0 ? refunded(progress.shopPaid[id]?.[level - 1] ?? oldPrice(level)) : 0
}

/** Las pasivas compradas, para empezar la partida con ellas */
export function shopPassives(accountId: string): Passive[] {
  const shop = readProgress(accountId).shop
  return (Object.entries(shop) as [PassiveId, number][]).filter(([, level]) => level > 0).map(([id, level]) => ({ id, level }))
}

/** Suma las monedas de una partida */
export function addCoins(accountId: string, amount: number): void {
  if (amount <= 0) return
  const progress = readProgress(accountId)
  progress.coins += Math.floor(amount)
  saveProgress(accountId, progress)
}

/**
 * Oro que dio (o quitó, en negativo) el desarrollador: nunca baja de cero. Cada envío se aplica una sola vez aunque llegue
 * repetido (se recuerdan los últimos). Devuelve cuánto queda.
 */
export function applyGrant(accountId: string, id: number, amount: number): number {
  const seenKey = `ds-oro-recibido:${accountId}`
  let seen: number[] = []
  try {
    seen = JSON.parse(localStorage.getItem(seenKey) ?? '[]') as number[]
  } catch {
    /* sin almacenamiento */
  }
  const progress = readProgress(accountId)
  if (seen.includes(id)) return progress.coins
  try {
    localStorage.setItem(seenKey, JSON.stringify([...seen, id].slice(-200)))
  } catch {
    /* sin almacenamiento: dura hasta cerrar la pestaña */
  }
  progress.coins += Math.trunc(amount)
  saveProgress(accountId, progress)
  return progress.coins
}

/** Compra un reroll; false si no alcanzan las monedas */
export function buyReroll(accountId: string): boolean {
  const progress = readProgress(accountId)
  if (progress.coins < REROLL_PRICE) return false
  progress.coins -= REROLL_PRICE
  progress.rerolls++
  saveProgress(accountId, progress)
  return true
}

/** Gasta un reroll; false si no quedaba ninguno */
export function spendReroll(accountId: string): boolean {
  const progress = readProgress(accountId)
  if (progress.rerolls <= 0) return false
  progress.rerolls--
  saveProgress(accountId, progress)
  return true
}

/** Compra un descarte; false si no alcanzan las monedas */
export function buyBanish(accountId: string): boolean {
  const progress = readProgress(accountId)
  if (progress.coins < BANISH_PRICE) return false
  progress.coins -= BANISH_PRICE
  progress.banishes++
  saveProgress(accountId, progress)
  return true
}

/** Gasta un descarte; false si no quedaba ninguno */
export function spendBanish(accountId: string): boolean {
  const progress = readProgress(accountId)
  if (progress.banishes <= 0) return false
  progress.banishes--
  saveProgress(accountId, progress)
  return true
}

/** ¿La cuenta tiene al personaje? El primero de la lista viene con la cuenta; los demás se compran */
export const ownsCharacter = (accountId: string, id: string): boolean => id === CHARACTERS[0].id || readProgress(accountId).characters.includes(id)

/** Los mapas que la cuenta puede jugar: el primero, los que abrió con un logro y los que ya jugaba */
export const openMaps = (accountId: string): RoomMapId[] => {
  const { achievements, maps } = readProgress(accountId)
  return ROOM_MAPS.map((m) => m.id).filter((id) => {
    const lock = MAP_LOCKS[id]
    return !lock || lock.achievement in achievements || maps.includes(id)
  })
}

/** Da los personajes que se desbloquean con el logro `achievement`. No guarda: lo hace quien llama. */
export function unlockByAchievement(progress: Progress, achievement: string): void {
  for (const [id, wanted] of Object.entries(CHARACTER_ACHIEVEMENT)) if (wanted === achievement && !progress.characters.includes(id)) progress.characters.push(id)
}

/** Compra el personaje; false si no alcanzan las monedas o ya lo tiene */
export function buyCharacter(accountId: string, id: string): boolean {
  const progress = readProgress(accountId)
  if (id in CHARACTER_ACHIEVEMENT || progress.coins < characterPrice(id) || ownsCharacter(accountId, id)) return false
  progress.coins -= characterPrice(id)
  progress.characters.push(id)
  saveProgress(accountId, progress)
  return true
}

/** Devuelve el último nivel comprado de la pasiva y recupera `REFUND_SHARE` de lo que costó; false si no tiene ninguno */
export function refundPassive(accountId: string, id: PassiveId): boolean {
  const progress = readProgress(accountId)
  const level = progress.shop[id] ?? 0
  if (level <= 0) return false
  progress.coins += refundOf(progress, id)
  progress.shop[id] = level - 1
  progress.shopPaid[id] = progress.shopPaid[id]?.slice(0, level - 1)
  saveProgress(accountId, progress)
  return true
}

const shopSeenKey = (accountId: string) => `ds-tienda-vista:${accountId}`
/** Pasivas que ahora puede comprar y no podía la última vez que miró la Tienda */
export function shopNews(accountId: string, progress: Progress): PassiveId[] {
  let seen: string[] = []
  try {
    seen = JSON.parse(localStorage.getItem(shopSeenKey(accountId)) ?? '[]') as string[]
  } catch {
    /* sin almacenamiento */
  }
  return affordable(progress).filter((id) => !seen.includes(id))
}
const affordable = (progress: Progress): PassiveId[] =>
  (Object.keys(PASSIVES) as PassiveId[]).filter((id) => {
    const next = (progress.shop[id] ?? 0) + 1
    return next <= shopMax(id) && progress.coins >= shopPrice(id, next)
  })
/** Miró la Tienda: lo que ya le alcanza no se avisa más */
export function seeShop(accountId: string): void {
  try {
    localStorage.setItem(shopSeenKey(accountId), JSON.stringify(affordable(readProgress(accountId))))
  } catch {
    /* sin almacenamiento */
  }
}

/** Lo que se lleva gastado en pasivas; con `back`, lo que volvería al devolver todo */
export function shopSpent(progress: Progress, back = false): number {
  let total = 0
  for (const id of Object.keys(progress.shop) as PassiveId[]) {
    for (let level = 1; level <= (progress.shop[id] ?? 0); level++) {
      const paid = progress.shopPaid[id]?.[level - 1] ?? oldPrice(level)
      total += back ? refunded(paid) : paid
    }
  }
  return total
}

/** Devuelve todos los niveles comprados de todas las pasivas */
export function refundAll(accountId: string): void {
  const progress = readProgress(accountId)
  progress.coins += shopSpent(progress, true)
  progress.shop = {}
  progress.shopPaid = {}
  saveProgress(accountId, progress)
}

/** Compra el próximo nivel de la pasiva; false si no alcanzan las monedas o ya está al tope */
export function buyPassive(accountId: string, id: PassiveId): boolean {
  const progress = readProgress(accountId)
  const level = (progress.shop[id] ?? 0) + 1
  const price = shopPrice(id, level)
  if (level > shopMax(id) || progress.coins < price) return false
  progress.coins -= price
  progress.shop[id] = level
  progress.shopPaid[id] = Array.from({ length: level }, (_, k) => (k === level - 1 ? price : (progress.shopPaid[id]?.[k] ?? oldPrice(k + 1))))
  saveProgress(accountId, progress)
  return true
}
