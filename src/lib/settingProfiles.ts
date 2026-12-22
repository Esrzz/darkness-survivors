// Perfiles de configuración: copias con nombre de toda la Configuración (teclas, video, sonido e interfaz), para cambiar de una a otra.
import { sanitizeSettings, type Settings } from './settings'
import { getSettings, updateSettings } from './settingsStore'

export interface SettingProfile {
  name: string
  settings: Settings
}

/** Viaja con la cuenta (ver cloud.ts) */
export const PROFILES_KEY = 'ds-setting-profiles'
export const PROFILES_MAX = 5
export const PROFILE_NAME_MAX = 24

export function readProfiles(): SettingProfile[] {
  try {
    const list = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? '[]') as unknown
    if (!Array.isArray(list)) return []
    return list
      .filter((p): p is { name: string; settings: unknown } => !!p && typeof p.name === 'string' && !!p.name.trim())
      .slice(0, PROFILES_MAX)
      .map((p) => ({ name: p.name.slice(0, PROFILE_NAME_MAX), settings: sanitizeSettings(p.settings) }))
  } catch {
    return []
  }
}

function store(list: SettingProfile[]): SettingProfile[] {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(list))
  } catch {
    /* sin almacenamiento: no se guardan */
  }
  return readProfiles()
}

/** Guarda la configuración actual con ese nombre (si ya hay uno que se llama así, lo pisa) */
export function saveProfile(name: string): SettingProfile[] {
  const profile = { name: name.trim().slice(0, PROFILE_NAME_MAX), settings: getSettings() }
  const list = readProfiles()
  const at = list.findIndex((p) => p.name.toLowerCase() === profile.name.toLowerCase())
  if (at >= 0) list[at] = profile
  else if (list.length < PROFILES_MAX) list.push(profile)
  return store(list)
}

export const deleteProfile = (name: string): SettingProfile[] => store(readProfiles().filter((p) => p.name !== name))

export const applyProfile = (profile: SettingProfile): void => updateSettings((draft) => void Object.assign(draft, sanitizeSettings(profile.settings)))

/** ¿La configuración actual es la de ese perfil? */
export const isCurrent = (profile: SettingProfile): boolean => JSON.stringify(sanitizeSettings(profile.settings)) === JSON.stringify(sanitizeSettings(getSettings()))
