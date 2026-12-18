// Cuentas propias del juego (sin Discord) y guardado del progreso en el servidor: lo que comparten el juego y el Worker.

export const ACCOUNT_NAME_MIN = 2
export const ACCOUNT_NAME_MAX = 20
export const ACCOUNT_PW_MIN = 6
export const ACCOUNT_PW_MAX = 72
/** Tamaño máximo del guardado (todo el progreso y la configuración de una cuenta) */
export const SAVE_MAX = 512 * 1024
/** Oro de regalo, una sola vez por cuenta */
export const REWARD_DISCORD = 500
export const REWARD_EMAIL = 500

/** Las sesiones de las cuentas propias empiezan así (las de Gaming Zone, no) */
export const ACCOUNT_TOKEN_PREFIX = 'ds.'
/** Ids de las cuentas propias */
export const ACCOUNT_ID_PREFIX = 'ds-'

export const validAccountName = (name: string): boolean => {
  const t = name.trim()
  return t.length >= ACCOUNT_NAME_MIN && t.length <= ACCOUNT_NAME_MAX && !/[\u0000-\u001f<>]/.test(t)
}
export const validAccountPassword = (pw: string): boolean => pw.length >= ACCOUNT_PW_MIN && pw.length <= ACCOUNT_PW_MAX
export const validEmail = (email: string): boolean => email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)

export interface AccountInfo {
  id: string
  name: string
  /** null si no cargó ninguno */
  email: string | null
}

export interface SaveData {
  /** Lo que el juego guarda en el navegador: clave → valor */
  keys: Record<string, string>
}

/** Respuestas con error: el motivo, para mostrar el texto que corresponde */
export type AccountError = 'name-taken' | 'name-member' | 'invalid' | 'wrong' | 'locked' | 'no-account' | 'session' | 'down' | 'forbidden' | 'banned'
