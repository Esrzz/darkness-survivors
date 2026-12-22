import type { Player } from '../game/engine'
import { describeUpgrade, EVOLUTIONS, MAX_PASSIVES, MAX_WEAPONS, PASSIVES, readyWeapons, WEAPONS } from '../game/upgrades'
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
  id: string
  name: string
  icon: string
  level: number
  maxLevel: number
  /** Muestra el reloj de espera (lo llena GameScreen en cada cuadro, ver `data-cd`) */
  cd?: boolean
  /** Muestra la sombra de lo que falta para el próximo ataque (la mueve GameScreen, ver `data-wait`) */
  wait?: boolean
  /** Tiene todo para evolucionar en la próxima subida de nivel: su casillero brilla */
  ready?: boolean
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
          <div key={index} className={`game-slot${item.level >= item.maxLevel ? ' maxed' : ''}${item.evolved ? ' evolved' : ''}${item.ready ? ' ready' : ''}`} role="listitem">
            <img src={item.icon} alt={item.name} draggable={false} />
            {item.wait && <i className="game-slot-wait" data-wait={index} />}
            {item.cd && <span className="game-slot-cd" data-cd={index} hidden />}
            <span className="game-slot-level">{item.level}</span>
            <span className="game-slot-pips" aria-hidden="true">
              {Array.from({ length: item.maxLevel }, (_, pip) => (
                <i key={pip} className={pip < item.level ? 'on' : undefined} />
              ))}
            </span>
            {/* Info al pasar el mouse (solo con la partida en pausa, ver `.inspect` en styles.css) */}
            <span className="game-slot-tip" role="tooltip">
              <b>{item.name}</b>
              <small>{item.level >= item.maxLevel ? 'Nivel máximo' : `Nivel ${item.level} de ${item.maxLevel}`}</small>
              {item.ready && <small className="game-slot-ready">Lista para evolucionar</small>}
              <span>{describeUpgrade(item.id)}</span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * Las dos filas (armas y pasivas). `compact`: solo los casilleros ocupados (en el marco de cada jugador del grupo); `cd`:
 * muestra el reloj de espera de las armas lentas (solo las del propio jugador).
 */
export function SlotRows({ weapons, passives, compact = false, cd = true }: Slots & { compact?: boolean; cd?: boolean }) {
  const ready = readyWeapons(weapons, passives)
  return (
    <>
      <Row label="Armas" kind="weapon" total={compact ? 0 : MAX_WEAPONS} items={weapons.map((w) => ({ ...WEAPONS[w.id as WeaponId], id: w.id, level: w.level, ready: ready.includes(w.id), wait: cd && w.id !== 'pentagrama' && w.id !== 'luna', cd: cd && (w.id === 'pentagrama' || w.id === 'luna'), evolved: !!EVOLUTIONS[w.id as WeaponId] }))} />
      <Row label="Pasivas" kind="passive" total={compact ? 0 : MAX_PASSIVES} items={passives.map((x) => ({ ...PASSIVES[x.id as PassiveId], id: x.id, level: x.level }))} />
    </>
  )
}

/** Casilleros del HUD como en Vampire Survivors: una fila para las armas y otra para las pasivas, con su icono y su nivel.
 * Un arma encontrada en el suelo puede pasar de los 8 casilleros: la de más va en una fila nueva. */
export default function GameSlots({ weapons, passives, style, columns = false, inspect = false }: Slots & { style?: React.CSSProperties; columns?: boolean; inspect?: boolean }) {
  return (
    <div className={`game-slots${columns ? ' columns' : ''}${inspect ? ' inspect' : ''}`} data-hud="armas" style={style}>
      <SlotRows weapons={weapons} passives={passives} />
    </div>
  )
}
