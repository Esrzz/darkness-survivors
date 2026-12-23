import type { EnemyKind } from '../game/engine'
import type { MapId } from '../game/maps'
import { formatTime } from '../lib/ranking'
import type { Progress } from '../lib/progress'

/** El jefe que hay que vencer en cada mapa para abrir el siguiente (el del último no abre ninguno), con su hoja de cuadros en fila */
export const MAP_BOSS: Record<MapId, { kind: EnemyKind; name: string; sheet: string; frames: number; width: number }> = {
  pradera: { kind: 'sepulturero', name: 'El Sepulturero', sheet: 'sepulturero', frames: 12, width: 270 },
  teodelina: { kind: 'sepulturero', name: 'El Sepulturero', sheet: 'sepulturero', frames: 12, width: 270 },
  castillo: { kind: 'rey', name: 'El Rey esqueleto', sheet: 'rey-esqueleto', frames: 12, width: 254 },
  bosque: { kind: 'arbol', name: 'El Árbol maldito', sheet: 'arbol-maldito', frames: 12, width: 227 },
  pantano: { kind: 'llorona', name: 'La Llorona', sheet: 'llorona', frames: 17, width: 278 },
}

/** ¿Venció al jefe de ese mapa? Y su mejor tiempo (los de antes de que se midiera no lo tienen) */
export function bossRecord(progress: Progress, map: MapId): { beaten: boolean; time?: number } {
  const key = `${map}:${MAP_BOSS[map].kind}`
  const time = progress.stats.bossTimes[key]
  return { beaten: time !== undefined || (progress.stats.bossesByMap[key] ?? 0) > 0, time }
}

/** El jefe del mapa en chiquito, con el mejor tiempo contra él */
export function MapBoss({ progress, map }: { progress: Progress; map: MapId }) {
  const boss = MAP_BOSS[map]
  const { beaten, time } = bossRecord(progress, map)
  return (
    <span className={`map-boss${beaten ? ' beaten' : ''}`}>
      <i aria-hidden="true" style={{ aspectRatio: `${boss.width} / 300`, backgroundImage: `url('/game/${boss.sheet}.webp')`, backgroundSize: `${boss.frames * 100}% 100%` }} />
      <span>
        {boss.name}
        <b>{time !== undefined ? `Vencido en ${formatTime(time)}` : beaten ? 'Vencido' : 'Sin vencer'}</b>
      </span>
    </span>
  )
}

/** Un mapa que se abre: el candado tiembla y se parte. Va encima de la imagen, que con `opening` pasa de gris a color. `closed`: el candado entero y quieto, para los que siguen cerrados. */
export function BreakingLock({ closed = false }: { closed?: boolean }) {
  return (
    <svg className={`map-lock-break${closed ? ' closed' : ''}`} viewBox="0 0 64 80" aria-hidden="true">
      <path className="shackle" d="M18 38V24a14 14 0 0 1 28 0v14" />
      {closed ? <path d="M8 36h48v38H8z" /> : (
        <>
          <g className="half left"><path d="M8 36h24l-5 11 7 9-6 8 4 10H8z" /></g>
          <g className="half right"><path d="M32 36h24v38H32l-4-10 6-8-7-9z" /></g>
        </>
      )}
      <circle className="hole" cx="32" cy="53" r="4" />
    </svg>
  )
}
