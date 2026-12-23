import { useEffect, useState } from 'react'
import { ENEMY_INFO, type DevAction, type Game } from '../game/engine'
import { BUILD_NAME_MAX, dropBuild, readBuilds, saveBuild } from '../lib/devBuilds'
import { EVOLUTIONS, evolutionOf, MAX_PASSIVES, MAX_WEAPONS, PASSIVES, WEAPONS, type PassiveId } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { useDialog } from '../lib/dialog'

interface Props {
  game: Game
  onAction: (action: DevAction) => void
  onClose: () => void
}

const byName = <T extends string>(ids: T[], names: Record<T, { name: string }>) => [...ids].sort((a, b) => names[a].name.localeCompare(names[b].name, 'es'))
const BASE = byName((Object.keys(WEAPONS) as WeaponId[]).filter((id) => !EVOLUTIONS[id]), WEAPONS)
const EVOLVED = byName((Object.keys(WEAPONS) as WeaponId[]).filter((id) => EVOLUTIONS[id]), WEAPONS)
const ALL_PASSIVES = byName(Object.keys(PASSIVES) as PassiveId[], PASSIVES)

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Un número con − y + a los costados */
function Stepper({ value, min, max, step = 1, label, onChange }: { value: number; min: number; max: number; step?: number; label: string; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.max(min, Math.min(max, n)))
  return (
    <span className="dev-stepper" aria-label={label}>
      <button type="button" className="dev-btn" disabled={value <= min} onClick={() => set(value - step)} aria-label={`Bajar ${label}`}>−</button>
      <b>{value}</b>
      <button type="button" className="dev-btn" disabled={value >= max} onClick={() => set(value + step)} aria-label={`Subir ${label}`}>+</button>
    </span>
  )
}

/**
 * Menú de desarrollo (tecla 0): ponerse cualquier arma o pasiva en cada casillero (o cambiarla por otra), su nivel, el nivel
 * del jugador y el minuto de la partida. Mientras está abierto la partida espera (en red, cuenta para la pausa compartida).
 * Usarlo deja la partida de prueba: no cuenta para récords, logros ni monedas, de nadie.
 */
export default function DevMenu({ game, onAction, onClose }: Props) {
  const dialog = useDialog()
  // Lo que se ve sale de la partida (en red, de la última foto): se vuelve a leer seguido
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 200)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        e.preventDefault()
        onClose()
        return
      }
      // Escribiendo en un campo, las teclas no mueven al personaje ni cierran el menú
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT') e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const me = game.player
  const act = (action: DevAction) => {
    onAction(action)
    setTick((n) => n + 1)
  }
  const [builds, setBuilds] = useState(readBuilds)
  const [buildName, setBuildName] = useState('')
  const keep = () => {
    const name = buildName.trim()
    if (!name) return
    setBuilds(saveBuild({ name, weapons: me.weapons.map((w) => ({ id: w.id, level: w.level })), passives: me.passives.map((x) => ({ id: x.id, level: x.level })) }))
    setBuildName('')
  }
  const [minute, setMinute] = useState(() => Math.floor(game.clock / 60))

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal dev-modal" role="dialog" aria-modal="true" aria-labelledby="dev-title">
        <div className="st-header">
          <h2 id="dev-title">Menú de desarrollo</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <p className="st-hint">La partida queda de prueba: no cuenta para récords, logros ni monedas. Se abre y se cierra con 0.</p>

        <div className="dev-row">
          <span className="dev-label">Nivel</span>
          <Stepper label="nivel" value={me.level} min={1} max={999} onChange={(level) => act({ k: 'level', level })} />
          <span className="dev-quick">
            {[10, 25, 50, 100].map((level) => (
              <button key={level} type="button" className="dev-btn" onClick={() => act({ k: 'level', level })}>{level}</button>
            ))}
          </span>
        </div>
        <div className="dev-row">
          <span className="dev-label">Minuto</span>
          <span className="dev-now">{clock(game.clock)}</span>
          <Stepper label="minuto" value={minute} min={0} max={180} onChange={setMinute} />
          <button type="button" className="dev-btn" onClick={() => act({ k: 'clock', seconds: minute * 60 })}>Ir al minuto {minute}</button>
        </div>

        <div className="dev-row">
          <span className="dev-label">Llamar</span>
          <span className="dev-quick">
            <button type="button" className="dev-btn" disabled={game.arenas.length > 0} title={game.arenas.length ? 'Ya hay un jefe' : undefined} onClick={() => act({ k: 'boss', kind: 'sepulturero' })}>{ENEMY_INFO.sepulturero.name}</button>
            <button type="button" className="dev-btn" disabled={game.arenas.length > 0} title={game.arenas.length ? 'Ya hay un jefe' : undefined} onClick={() => act({ k: 'boss', kind: 'rey' })}>{ENEMY_INFO.rey.name}</button>
            <button type="button" className="dev-btn" disabled={game.arenas.length > 0} title={game.arenas.length ? 'Ya hay un jefe' : undefined} onClick={() => act({ k: 'boss', kind: 'arbol' })}>{ENEMY_INFO.arbol.name}</button>
            <button type="button" className="dev-btn" disabled={game.arenas.length > 0} title={game.arenas.length ? 'Ya hay un jefe' : undefined} onClick={() => act({ k: 'boss', kind: 'llorona' })}>{ENEMY_INFO.llorona.name}</button>
            <button type="button" className="dev-btn" onClick={() => act({ k: 'merchant' })}>La Criatura</button>
          </span>
        </div>
        <div className="dev-row">
          <span className="dev-label">Partida</span>
          <span className="dev-quick">
            <button type="button" className={`dev-btn${me.god ? ' on' : ''}`} aria-pressed={!!me.god} onClick={() => act({ k: 'god', on: !me.god })}>No recibir daño: {me.god ? 'sí' : 'no'}</button>
            <button type="button" className="dev-btn" onClick={() => act({ k: 'killAll' })}>Matar a todos</button>
            <button type="button" className="dev-btn" onClick={() => act({ k: 'coins', amount: 100 })}>+100 monedas</button>
            <button type="button" className="dev-btn" onClick={() => act({ k: 'coins', amount: 1000 })}>+1.000</button>
          </span>
        </div>

        <h3 className="dev-section">Equipos guardados</h3>
        <div className="dev-row">
          <input className="input dev-build-name" maxLength={BUILD_NAME_MAX} placeholder="Nombre" aria-label="Nombre del equipo" value={buildName} onChange={(e) => setBuildName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && keep()} />
          <button type="button" className="dev-btn" disabled={!buildName.trim() || (!me.weapons.length && !me.passives.length)} onClick={keep}>{builds.some((b) => b.name === buildName.trim()) ? 'Reemplazar' : 'Guardar el actual'}</button>
          {builds.map((b) => (
            <span key={b.name} className="dev-build">
              <button type="button" className="dev-btn" title="Cargar" onClick={() => act({ k: 'build', weapons: b.weapons, passives: b.passives })}>
                {b.name}
                {b.weapons.slice(0, 8).map((w) => w.id in WEAPONS && <img key={w.id} src={WEAPONS[w.id as WeaponId].icon} alt="" draggable={false} />)}
              </button>
              <button type="button" className="dev-btn dev-remove" aria-label={`Borrar ${b.name}`} title="Borrar" onClick={() => setBuilds(dropBuild(b.name))}>×</button>
            </span>
          ))}
        </div>

        <h3 className="dev-section">Armas</h3>
        <div className="dev-slots">
          {Array.from({ length: MAX_WEAPONS }, (_, slot) => {
            const weapon = me.weapons[slot]
            if (!weapon && slot > me.weapons.length) return null
            const taken = new Set(me.weapons.filter((_, i) => i !== slot).map((w) => w.id))
            const max = weapon ? WEAPONS[weapon.id].maxLevel : 1
            return (
              <div key={slot} className="dev-slot">
                {weapon ? <img src={WEAPONS[weapon.id].icon} alt="" draggable={false} /> : <span className="dev-empty" />}
                <select value={weapon?.id ?? ''} aria-label={`Arma del casillero ${slot + 1}`} onChange={(e) => act({ k: 'weapon', slot, id: (e.target.value || null) as WeaponId | null, level: e.target.value ? WEAPONS[e.target.value as WeaponId].maxLevel : 1 })}>
                  <option value="">— Vacío —</option>
                  <optgroup label="Armas">
                    {BASE.map((id) => <option key={id} value={id} disabled={taken.has(id)}>{WEAPONS[id].name}</option>)}
                  </optgroup>
                  <optgroup label="Evoluciones">
                    {EVOLVED.map((id) => <option key={id} value={id} disabled={taken.has(id)}>{WEAPONS[id].name}</option>)}
                  </optgroup>
                </select>
                {weapon && max > 1 && <Stepper label="nivel del arma" value={weapon.level} min={1} max={max} onChange={(level) => act({ k: 'weapon', slot, id: weapon.id, level })} />}
                {weapon && evolutionOf(weapon.id) && <button type="button" className="dev-btn dev-evolve" title={`Evolucionar a ${WEAPONS[evolutionOf(weapon.id)!].name}`} aria-label={`Evolucionar a ${WEAPONS[evolutionOf(weapon.id)!].name}`} onClick={() => act({ k: 'evolve', slot })}>▲</button>}
                {weapon && <button type="button" className="dev-btn dev-remove" aria-label="Sacar" title="Sacar" onClick={() => act({ k: 'weapon', slot, id: null, level: 1 })}>×</button>}
              </div>
            )
          })}
        </div>

        <h3 className="dev-section">Pasivas</h3>
        <div className="dev-slots">
          {Array.from({ length: MAX_PASSIVES }, (_, slot) => {
            const passive = me.passives[slot]
            if (!passive && slot > me.passives.length) return null
            const taken = new Set(me.passives.filter((_, i) => i !== slot).map((x) => x.id))
            const max = passive ? PASSIVES[passive.id].maxLevel : 1
            return (
              <div key={slot} className="dev-slot">
                {passive ? <img src={PASSIVES[passive.id].icon} alt="" draggable={false} /> : <span className="dev-empty" />}
                <select value={passive?.id ?? ''} aria-label={`Pasiva del casillero ${slot + 1}`} onChange={(e) => act({ k: 'passive', slot, id: (e.target.value || null) as PassiveId | null, level: e.target.value ? PASSIVES[e.target.value as PassiveId].maxLevel : 1 })}>
                  <option value="">— Vacío —</option>
                  {ALL_PASSIVES.map((id) => <option key={id} value={id} disabled={taken.has(id)}>{PASSIVES[id].name}</option>)}
                </select>
                {passive && max > 1 && <Stepper label="nivel de la pasiva" value={passive.level} min={1} max={max} onChange={(level) => act({ k: 'passive', slot, id: passive.id, level })} />}
                {passive && <button type="button" className="dev-btn dev-remove" aria-label="Sacar" title="Sacar" onClick={() => act({ k: 'passive', slot, id: null, level: 1 })}>×</button>}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
