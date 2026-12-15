import type { Player } from '../game/engine'
import { EVOLUTIONS, MAX_PASSIVES, MAX_WEAPONS, PASSIVES, WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import type { PassiveId } from '../game/upgrades'

export interface Slot {
  id: string
  level: number
}

export interface Slots {
  weapons: Slot[]
  passives: Slot[]
}

/** Foto de lo que tiene el jugador ahora, para que React sepa qué dibujar en los casilleros. */
export const slotsOf = (player: Player): Slots => ({
  weapons: player.weapons.map((w) => ({ id: w.id, level: w.level })),
  passives: player.passives.map((x) => ({ id: x.id, level: x.level })),
})

interface RowItem {
  name: string
  icon: string
  level: number
  maxLevel: number
  /** Muestra el reloj de espera (lo llena GameScreen en cada cuadro, ver `data-cd`) */
  cd?: boolean
  /** Es una evolución: su casillero va en violeta */
  evolved?: boolean
}

function Row({ label, kind, total, items }: { label: string; kind: 'weapon' | 'passive'; total: number; items: RowItem[] }) {
  return (
    <div className={`game-slot-row ${kind}`} role="list" aria-label={label}>
      {Array.from({ length: Math.max(total, items.length) }, (_, index) => {
        const item = items[index]
        if (!item) return <div key={index} className="game-slot empty" role="listitem" />
        return (
          <div key={index} className={`game-slot${item.level >= item.maxLevel ? ' maxed' : ''}${item.evolved ? ' evolved' : ''}`} role="listitem">
            <img src={item.icon} alt={item.name} draggable={false} />
            {item.cd && <span className="game-slot-cd" data-cd={index} hidden />}
            <span className="game-slot-level">{item.level}</span>
            <span className="game-slot-pips" aria-hidden="true">
              {Array.from({ length: item.maxLevel }, (_, pip) => (
                <i key={pip} className={pip < item.level ? 'on' : undefined} />
              ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Casilleros del HUD como en Vampire Survivors: una fila para las armas y otra para las pasivas, con su icono y su nivel.
 * Un arma encontrada en el suelo puede pasar de los 8 casilleros: la de más va en una fila nueva. */
export default function GameSlots({ weapons, passives, style }: Slots & { style?: React.CSSProperties }) {
  return (
    <div className="game-slots" data-hud="armas" style={style}>
      <Row label="Armas" kind="weapon" total={MAX_WEAPONS} items={weapons.map((w) => ({ ...WEAPONS[w.id as WeaponId], level: w.level, cd: w.id === 'pentagrama' || w.id === 'luna', evolved: !!EVOLUTIONS[w.id as WeaponId] }))} />
      <Row label="Pasivas" kind="passive" total={MAX_PASSIVES} items={passives.map((x) => ({ ...PASSIVES[x.id as PassiveId], level: x.level }))} />
    </div>
  )
}
