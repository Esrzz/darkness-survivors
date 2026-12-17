import { CHARACTERS } from '../game/sprite'
import { ownsCharacter } from './progress'

/** Personaje por defecto: el primero de la lista */
export const DEFAULT_CHARACTER: string = CHARACTERS[0].id

const key = (accountId: string) => `ds-character:${accountId}`

/** Personaje elegido por la cuenta en este navegador, o null si todavía no eligió (o si el guardado ya no existe o hay que comprarlo). */
export function readCharacter(accountId: string): string | null {
  try {
    const id = localStorage.getItem(key(accountId))
    return id && CHARACTERS.some((character) => character.id === id) && ownsCharacter(accountId, id) ? id : null
  } catch {
    return null
  }
}

export function storeCharacter(accountId: string, characterId: string) {
  try {
    localStorage.setItem(key(accountId), characterId)
  } catch {
    /* Sin almacenamiento: la elección dura hasta cerrar la pestaña */
  }
}
