/**
 * Aspecto de cada personaje: el color de la ropa y el del pelo (o la capucha, o el casco), por separado. Se guarda por
 * cuenta y por personaje en este navegador. Viaja como un solo texto, «ropa/pelo» (por ejemplo, `rojo/marron`), en lugar del
 * color de antes: así la sala, la partida en red y el ranking no cambian. Un texto viejo (`rojo`) vale: el pelo es el de fábrica.
 */
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { HAIR_COLORS, readColor } from './color'
import { readCharacter } from './character'
import { unlockedColors } from './progress'

export interface Look {
  cloth: string
  hair: string
}

const characterOf = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0]
export const defaultLook = (characterId: string): Look => ({ cloth: defaultColorOf(characterId), hair: characterOf(characterId).hair })
export const lookText = (look: Look): string => `${look.cloth}/${look.hair}`

const key = (accountId: string) => `ds-looks:${accountId}`
const listeners = new Set<() => void>()
/** Avisa cuando cambia el aspecto de algún personaje */
export function onLook(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Colores que se pueden poner: los desbloqueados con sus tareas y el de fábrica de cada parte */
export const clothOptions = (accountId: string, characterId: string): string[] => unlockedColors(accountId, characterId)
export function hairOptions(accountId: string, characterId: string): string[] {
  const owned = new Set([characterOf(characterId).hair, ...unlockedColors(accountId, characterId)])
  return HAIR_COLORS.filter((c) => owned.has(c.id)).map((c) => c.id)
}

function readAll(accountId: string): Record<string, Partial<Look>> {
  try {
    const data = JSON.parse(localStorage.getItem(key(accountId)) ?? '{}')
    return data && typeof data === 'object' ? data : {}
  } catch {
    return {}
  }
}

/** Aspecto elegido para el personaje; lo que no esté desbloqueado vuelve al de fábrica. */
export function readLook(accountId: string, characterId: string): Look {
  const saved = readAll(accountId)[characterId]
  const base = defaultLook(characterId)
  // Antes había un solo color para la cuenta: vale para el personaje que venía usando
  const cloth = saved?.cloth ?? (readCharacter(accountId) === characterId ? readColor(accountId) : null)
  return {
    cloth: cloth && clothOptions(accountId, characterId).includes(cloth) ? cloth : base.cloth,
    hair: saved?.hair && hairOptions(accountId, characterId).includes(saved.hair) ? saved.hair : base.hair,
  }
}

export function storeLook(accountId: string, characterId: string, look: Look): void {
  try {
    localStorage.setItem(key(accountId), JSON.stringify({ ...readAll(accountId), [characterId]: look }))
  } catch {
    /* Sin almacenamiento: no se recuerda */
  }
  listeners.forEach((listener) => listener())
}

