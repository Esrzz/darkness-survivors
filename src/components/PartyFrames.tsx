import { useEffect, useRef } from 'react'
import { drain, newDrain } from '../lib/drain'
import { getSettings, isCalm, useSettings } from '../lib/settingsStore'
import { AUTO_REVIVE, maxHealth, type Player } from '../game/engine'
import { clothOf, COLORS } from '../lib/color'
import { useMembers } from '../lib/members'
import Avatar from './Avatar'
import type { HudLook } from '../lib/settings'
import { slotClass, SlotRows, slotsOf, slotVars, type Slots } from './GameSlots'
import { Portrait } from './CharacterSelectModal'

/** Lo que muestra el marco de un jugador (se actualiza solo cuando algo de esto cambia) */
export interface PartyMember {
  id: string
  name: string
  character: string
  color: string
  level: number
  health: number
  max: number
  down: boolean
  revive: number
  /** Segundos que le faltan para levantarse solo (caído) */
  autoIn: number
  /** Sus armas y pasivas (en red se ven en su marco) */
  slots: Slots
}

export const partyOf = (players: Player[], meId: string, clock: number): PartyMember[] =>
  [...players]
    .sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : 0))
    .map((p) => ({
      id: p.id,
      name: p.name,
      character: p.character,
      color: p.color,
      level: p.level,
      health: Math.max(0, Math.min(Math.round(maxHealth(p)), Math.ceil(p.health))),
      max: Math.round(maxHealth(p)),
      down: p.down,
      revive: Math.round(p.revive * 20) / 20,
      autoIn: p.down ? Math.max(0, Math.ceil(AUTO_REVIVE - (clock - p.downAt))) : 0,
      slots: slotsOf(p),
    }))

/** Clave para saber si hay que volver a dibujar los marcos */
export const partyKey = (party: PartyMember[]): string =>
  party
    .map((m) => `${m.id}:${m.health}/${m.max}:${m.level}:${m.down ? 1 : 0}:${m.revive}:${m.autoIn}:${[...m.slots.weapons, ...m.slots.passives].map((s) => s.id + s.level).join(',')}`)
    .join('|')

interface Props {
  party: PartyMember[]
  meId: string
  style?: React.CSSProperties
  look?: HudLook
  /** En red: las armas y pasivas de cada uno van en su marco (jugando solo quedan en su barra de siempre) */
  showSlots?: boolean
  /** En pausa: los casilleros muestran su info al pasar el mouse */
  inspect?: boolean
}

/**
 * Marcos del grupo, al estilo de los MMO: foto de Discord (o, según Configuración → Jugabilidad, el retrato del personaje) con el
 * borde de su color, nombre con su nivel y barra de vida; caído, en gris con lo que lleva de revivir. Los invitados sin Discord
 * muestran su personaje.
 */
export default function PartyFrames({ party, meId, style, look = {}, showSlots = false, inspect = false }: Props) {
  const characters = useSettings().other.partyCharacters
  const { members } = useMembers()
  return (
    <div className={`party${look.flow === 'fila' ? ' row' : ''}${inspect ? ' inspect' : ''}`} data-hud="grupo" style={style} aria-label="Grupo">
      {party.map((m) => {
        const swatch = COLORS.find((c) => c.id === clothOf(m.color))?.swatch ?? '#c9b98f'
        const ratio = m.max > 0 ? Math.min(1, m.health / m.max) : 0
        return (
          <div key={m.id} className={`party-frame${m.down ? ' down' : ''}${m.id === meId ? ' me' : ''}${!m.down && ratio <= 0.3 ? ' low' : ''}`}>
            <div className="party-portrait" style={{ borderColor: swatch }}>
              {(() => {
                const avatar = characters ? null : members.find((x) => x.id === m.id)?.avatar
                return avatar ? <Avatar name={m.name} src={avatar} size={36} /> : <Portrait character={m.character} color={m.color} size="mini" />
              })()}
            </div>
            <div className="party-body">
              <span className="party-name"><span className="party-who">{m.name}</span><span className="party-level"> · Nv {m.level}</span></span>
              <div className="party-bar">
                {!m.down && <Lost share={ratio} />}<i style={{ transform: `scaleX(${m.down ? m.revive : ratio})` }} />
                <span>{m.down ? `Caído · ${Math.round(m.revive * 100)} % · ${Math.floor(m.autoIn / 60)}:${String(m.autoIn % 60).padStart(2, '0')}` : `${m.health} / ${m.max}`}</span>
              </div>
              {showSlots && (
                <div className={`party-slots${slotClass(look)}${look.perLine ? ' lines' : ''}`} style={slotVars(look)}>
                  <SlotRows weapons={m.slots.weapons} passives={m.slots.passives} compact cd={m.id === meId} look={look} />
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Lo que se acaba de perder: un tramo claro debajo del relleno, que baja después del golpe (se mueve sin volver a armar el marco) */
function Lost({ share }: { share: number }) {
  const ref = useRef<HTMLElement>(null)
  const state = useRef(newDrain(share, 0))
  const last = useRef(share)
  useEffect(() => {
    const d = state.current
    const now = performance.now() / 1000
    // Estaba quieto: el instante de espera se cuenta desde este golpe
    if (d.at === last.current) d.since = now
    d.clock = now
    last.current = share
    const put = (at: number) => {
      if (ref.current) ref.current.style.transform = `scaleX(${at.toFixed(4)})`
    }
    if (isCalm() || getSettings().video.quality === 'baja') {
      d.at = share
      return put(share)
    }
    let frame = 0
    const tick = () => {
      const at = drain(d, share, performance.now() / 1000)
      put(at)
      if (at > share) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [share])
  return <b ref={ref} className="party-lost" />
}
