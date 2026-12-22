/** Equipos guardados del menú de desarrollo (armas y pasivas con su nivel), en este navegador. */
export interface DevBuild {
  name: string
  weapons: { id: string; level: number }[]
  passives: { id: string; level: number }[]
}

const KEY = 'ds-dev-equipos'
export const BUILD_NAME_MAX = 24

export function readBuilds(): DevBuild[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as DevBuild[]
    return Array.isArray(list) ? list.filter((b) => b && typeof b.name === 'string' && Array.isArray(b.weapons) && Array.isArray(b.passives)) : []
  } catch {
    return []
  }
}
function write(list: DevBuild[]): DevBuild[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* sin almacenamiento: dura hasta cerrar el menú */
  }
  return list
}
/** Guarda (o pisa el que se llame igual) y devuelve la lista */
export const saveBuild = (build: DevBuild): DevBuild[] => write([...readBuilds().filter((b) => b.name !== build.name), build].sort((a, b) => a.name.localeCompare(b.name, 'es')))
export const dropBuild = (name: string): DevBuild[] => write(readBuilds().filter((b) => b.name !== name))
