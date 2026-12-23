/**
 * Control de usuarios: lo que el desarrollador le cambia a la cuenta de alguien (ver worker/gold.ts) se aplica acá, y la
 * partida en curso se informa y se deja tocar desde afuera (como con el menú de desarrollo).
 */
import type { AdminOp, RunOp, RunState } from '../../shared/gold'
import { CHARACTERS } from '../game/sprite'
import { MASTERY_IDS, PASSIVES, type PassiveId } from '../game/upgrades'
import { COLORS } from './color'
import { readProgress, saveProgress, shopMax, unlockByAchievement } from './progress'

// ---------- La partida en curso ----------

let runSource: (() => RunState | null) | null = null
const runListeners = new Set<(op: RunOp) => void>()

const sourceListeners = new Set<(playing: boolean) => void>()
/** Avisa al empezar y al salir de una partida */
export function onRunSource(listener: (playing: boolean) => void): () => void {
  sourceListeners.add(listener)
  return () => void sourceListeners.delete(listener)
}
/** La pantalla de juego dice cómo está la partida mientras dura (null al salir) */
export function setRunSource(source: (() => RunState | null) | null): void {
  const was = !!runSource
  runSource = source
  if (was !== !!source) sourceListeners.forEach((l) => l(!!source))
}
export const currentRun = (): RunState | null => runSource?.() ?? null

/** La pantalla de juego recibe los cambios a la partida */
export function onRunOp(listener: (op: RunOp) => void): () => void {
  runListeners.add(listener)
  return () => void runListeners.delete(listener)
}
export const applyRunOp = (op: RunOp) => runListeners.forEach((l) => l(op))

// ---------- La cuenta ----------

const seenKey = (accountId: string) => `ds-orden-recibida:${accountId}`

/** Aplica un cambio a la cuenta, una sola vez aunque llegue repetido. Devuelve si hay que recargar la página. */
export function applyAdminOp(accountId: string, id: number, op: AdminOp): boolean {
  let seen: number[] = []
  try {
    seen = JSON.parse(localStorage.getItem(seenKey(accountId)) ?? '[]') as number[]
  } catch {
    /* sin almacenamiento */
  }
  if (seen.includes(id)) return false
  const remember = () => {
    try {
      localStorage.setItem(seenKey(accountId), JSON.stringify([...seen, id].slice(-300)))
    } catch {
      /* sin almacenamiento */
    }
  }

  if (op.k === 'reset' || op.k === 'records') {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(`ds-best:${accountId}:`)) localStorage.removeItem(k)
      if (op.k === 'reset' && (k === `ds-progress:${accountId}` || k === `ds-looks:${accountId}` || k === `ds-character:${accountId}`)) localStorage.removeItem(k)
    }
    remember()
    if (op.k === 'reset') return true
    saveProgress(accountId, readProgress(accountId))
    return false
  }

  const p = readProgress(accountId)
  if (op.k === 'achievement') {
    if (op.on) {
      p.achievements[op.id] ??= Date.now()
      unlockByAchievement(p, op.id)
    }
    else delete p.achievements[op.id]
  } else if (op.k === 'passive' && op.id in PASSIVES) {
    const pid = op.id as PassiveId
    const level = Math.max(0, Math.min(shopMax(pid), Math.floor(op.level)))
    // Lo regalado no se paga: al devolverlo no da oro
    const paid = p.shopPaid[pid] ?? []
    p.shopPaid[pid] = Array.from({ length: level }, (_, k) => (k < (p.shop[pid] ?? 0) ? (paid[k] ?? 0) : 0))
    p.shop[pid] = level
  } else if (op.k === 'character' && CHARACTERS.some((c) => c.id === op.id)) {
    p.characters = op.on ? [...new Set([...p.characters, op.id])] : p.characters.filter((c) => c !== op.id)
  } else if (op.k === 'color' && CHARACTERS.some((c) => c.id === op.character) && COLORS.some((c) => c.id === op.color)) {
    const list = p.colors[op.character] ?? []
    p.colors[op.character] = op.on ? [...new Set([...list, op.color])] : list.filter((c) => c !== op.color)
  } else if (op.k === 'mastery' && CHARACTERS.some((c) => c.id === op.character)) {
    const pid = MASTERY_IDS.find((x) => x === op.id)
    if (pid) p.mastery[op.character] = { ...p.mastery[op.character], [pid]: Math.max(0, Math.floor(op.value)) }
  } else if (op.k === 'rerolls') p.rerolls = Math.max(0, Math.floor(op.value))
  else if (op.k === 'banishes') p.banishes = Math.max(0, Math.floor(op.value))
  remember()
  saveProgress(accountId, p)
  return false
}
