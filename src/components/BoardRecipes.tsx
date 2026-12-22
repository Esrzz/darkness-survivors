import { EVOLUTIONS, PASSIVES, WEAPONS } from '../game/upgrades'
import type { PassiveId } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import type { Slots } from './GameSlots'

/** Tablero (M): las evoluciones que la cuenta ya descubrió, con lo que se tiene y lo que falta en esta partida. Primero, las más cerca. */
export default function BoardRecipes({ known, slots }: { known: string[]; slots: Slots }) {
  const rows = (Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: PassiveId }][])
    .filter(([id]) => known.includes(id))
    .map(([id, rule]) => {
      const done = slots.weapons.some((w) => w.id === id)
      const parts = [
        ...rule.from.map((from) => {
          const level = slots.weapons.find((w) => w.id === from)?.level ?? 0
          const max = WEAPONS[from].maxLevel
          return { id: from as string, icon: WEAPONS[from].icon, name: WEAPONS[from].name, ready: level >= max, share: level / max, text: `${level}/${max}` }
        }),
        (() => {
          const has = slots.passives.some((p) => p.id === rule.passive)
          return { id: rule.passive as string, icon: PASSIVES[rule.passive].icon, name: PASSIVES[rule.passive].name, ready: has, share: has ? 1 : 0, text: has ? '✓' : 'Falta' }
        })(),
      ]
      return { id, done, parts, near: done ? -1 : parts.reduce((sum, p) => sum + p.share, 0) / parts.length }
    })
    .sort((a, b) => b.near - a.near)
  if (!rows.length) return null
  return (
    <aside className="game-board-recipes" aria-label="Evoluciones">
      <h3>Evoluciones</h3>
      <ul>
        {rows.map((row) => (
          <li key={row.id} className={row.done ? 'done' : ''}>
            <strong>{WEAPONS[row.id].name}</strong>
            <span className="recipe-line">
              {row.parts.map((p) => (
                <span key={p.id} className={`recipe-part${p.ready || row.done ? ' ready' : ''}`} title={p.name}>
                  <img src={p.icon} alt={p.name} draggable={false} />
                  {!row.done && <small>{p.text}</small>}
                </span>
              ))}
              <b aria-hidden="true">→</b>
              <span className={`recipe-part${row.done ? ' ready' : ''}`}><img src={WEAPONS[row.id].icon} alt="" draggable={false} /></span>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
