// Invitación a una sala por link (`?sala=ABCDE`): se guarda en la pestaña para que no se pierda al entrar con Discord.
import { ROOM_CODE_LENGTH, ROOM_CODE_LETTERS } from '../../shared/room'

const KEY = 'ds-sala'

export const inviteLink = (code: string): string => `${location.origin}/?sala=${code}`

/** El código de la invitación, si vino con una (y saca el código de la dirección) */
export function takeInvite(): string | null {
  try {
    const url = new URL(location.href)
    const raw = url.searchParams.get('sala')
    if (raw !== null) {
      url.searchParams.delete('sala')
      history.replaceState(history.state, '', url.pathname + url.search + url.hash)
      const code = raw.toUpperCase()
      if (code.length === ROOM_CODE_LENGTH && [...code].every((c) => ROOM_CODE_LETTERS.includes(c))) sessionStorage.setItem(KEY, code)
    }
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function clearInvite(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* sin almacenamiento */
  }
}
