// Cuentas propias del juego (sin Discord) y guardado del progreso en el servidor: lo que comparten el juego y el Worker.

export const ACCOUNT_NAME_MIN = 2
export const ACCOUNT_NAME_MAX = 20
/** De una contraseña nueva (las de antes, más cortas, siguen valiendo) */
export const ACCOUNT_PW_MIN = 8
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
/** Las más usadas (y lo primero que alguien prueba) */
const COMMON = new Set(
  ('12345678 123456789 1234567890 0123456789 87654321 987654321 11223344 12341234 12344321 123123123 password password1 password123 passw0rd p@ssw0rd contraseña contrasena contraseña1 contrasena1 contraseña123 contrasena123 ' +
    'qwertyui qwertyuiop qwerty123 qwerty12 1q2w3e4r 1q2w3e4r5t 1qaz2wsx asdfghjk asdfghjkl asdf1234 zxcvbnm1 abcd1234 abc12345 abcdefgh a1b2c3d4 aa123456 iloveyou teamo123 tequiero teamomucho estrella mariposa princesa princess sunshine football futbol123 baseball ' +
    'superman batman123 pokemon1 pokemon123 minecraft fortnite roblox123 dragon123 argentina argentina1 bocajuniors boca1234 riverplate river1234 independiente sanlorenzo messi1010 maradona maradona10 hola1234 holahola holamundo admin123 administrator administrador welcome1 letmein1 ' +
    'trustno1 starwars computer internet whatever michelle jennifer alejandro sebastian valentina chocolate darkness survivors darknesssurvivors gamingzone discord1 discord123').split(' '),
)
/** Por qué una contraseña nueva no sirve, o null si sirve */
export function passwordProblem(pw: string, name = ''): 'short' | 'common' | null {
  if (pw.length < ACCOUNT_PW_MIN || pw.length > ACCOUNT_PW_MAX) return 'short'
  const low = pw.toLowerCase()
  const plain = name.trim().toLowerCase()
  // Todas iguales, dos letras que se repiten, o el nombre de la cuenta con algún número
  if (COMMON.has(low) || new Set(low).size < 4 || (plain.length >= 3 && low.replaceAll(plain, '').length < 4)) return 'common'
  return null
}
export const validEmail = (email: string): boolean => email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)

export interface AccountInfo {
  id: string
  name: string
  /** null si no cargó ninguno */
  email: string | null
  /** Cuenta propia del juego (si no, de Discord o Gaming Zone) */
  own: boolean
  /** Confirmó el correo: con él puede recuperar la contraseña */
  verified: boolean
  /** El servidor puede mandar correos */
  mail: boolean
}

export interface SaveData {
  /** Lo que el juego guarda en el navegador: clave → valor */
  keys: Record<string, string>
}

/** Respuestas con error: el motivo, para mostrar el texto que corresponde */
export type AccountError = 'name-taken' | 'name-member' | 'invalid' | 'wrong' | 'locked' | 'no-account' | 'session' | 'down' | 'forbidden' | 'banned' | 'short' | 'common' | 'code'
