import { useState } from 'react'
import { describeUpgrade, PASSIVES, WEAPONS } from '../game/upgrades'
import type { Game } from '../game/engine'
import { groupCoins } from '../game/merchant'
import { useDialog } from '../lib/dialog'
import { formatTime } from '../lib/ranking'
import type { RunStats } from '../lib/achievements'
import { readProgress } from '../lib/progress'
import Missions from './Missions'
import ConfirmModal from './ConfirmModal'

interface Props {
  /** En red la partida puede seguir con el menú abierto */
  net: boolean
  /** En red: si se va él, la partida se corta para todos */
  host: boolean
  game: Game | null
  accountId: string
  /** Lo que se lleva, para las misiones; null si la partida no cuenta */
  run: RunStats | null
  /** Está en la demo */
  demo: boolean
  onResume: () => void
  onSettings: () => void
  onGuide: () => void
  /** Jugando solo: otra partida desde cero, con el mismo mapa y personaje */
  onRestart?: () => void
  onQuit: () => void
}

const number = (n: number) => Math.round(n).toLocaleString('es-AR')

/** Menú de pausa (Esc en la partida, o al perder el foco jugando solo) con lo que se lleva. Esc otra vez sigue la partida. */
export default function PauseModal({ net, host, game, accountId, run, demo, onResume, onSettings, onGuide, onRestart, onQuit }: Props) {
  const ref = useDialog()
  const [leaving, setLeaving] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const me = game?.player
  const weapons = me ? [...me.weapons].sort((a, b) => (me.weaponDamage[b.id] ?? 0) - (me.weaponDamage[a.id] ?? 0)) : []
  const most = Math.max(1, ...weapons.map((w) => me?.weaponDamage[w.id] ?? 0))
  return (
    <div ref={ref} className="modal-backdrop game-pause-backdrop" role="presentation">
      <div className="modal game-pause-modal" role="dialog" aria-modal="true" aria-labelledby="game-pause-title">
        <h2 id="game-pause-title">{net ? 'Menú' : 'Pausa'}</h2>
        <div className="pause-body">
          <div className="pause-buttons">
            <button type="button" className="btn primary" autoFocus onClick={onResume}>Seguir jugando</button>
            <button type="button" className="btn" onClick={onSettings}>Configuración</button>
            <button type="button" className="btn" onClick={onGuide}>Cómo se juega</button>
            {onRestart && <button type="button" className="btn" onClick={() => setRestarting(true)}>Empezar de nuevo</button>}
            <button type="button" className="btn danger" onClick={() => setLeaving(true)}>Salir de la partida</button>
          </div>
          {game && me && (
            <div className="pause-run">
              <dl className="pause-facts">
                <div><dt>Tiempo</dt><dd>{formatTime(game.clock)}</dd></div>
                <div><dt>Nivel</dt><dd>{me.level}</dd></div>
                <div><dt>Bajas</dt><dd>{number(me.kills)}</dd></div>
                <div><dt>Monedas</dt><dd>{number(groupCoins(game))}</dd></div>
              </dl>
              {weapons.length > 0 && (
                <ul className="pause-weapons" aria-label="Armas y su daño">
                  {weapons.map((w) => {
                    const damage = me.weaponDamage[w.id] ?? 0
                    return (
                      <li key={w.id}>
                        <img src={WEAPONS[w.id].icon} alt="" draggable={false} />
                        <span>
                          <b>{WEAPONS[w.id].name}</b>
                          <small>{w.level >= WEAPONS[w.id].maxLevel ? 'Nivel máximo' : `Nivel ${w.level}/${WEAPONS[w.id].maxLevel}`}</small>
                        </span>
                        <em>{number(damage)}</em>
                        <i aria-hidden="true"><i style={{ width: `${(damage / most) * 100}%` }} /></i>
                      </li>
                    )
                  })}
                </ul>
              )}
              {me.passives.length > 0 && (
                <ul className="pause-passives" aria-label="Pasivas">
                  {me.passives.map((p) => (
                    <li key={p.id} title={`${PASSIVES[p.id].name}: ${describeUpgrade(p.id)}`}>
                      <img src={PASSIVES[p.id].icon} alt={PASSIVES[p.id].name} draggable={false} />
                      <b>{p.level}</b>
                    </li>
                  ))}
                </ul>
              )}
              {run && <Missions progress={readProgress(accountId)} run={run} demo={demo} />}
            </div>
          )}
        </div>
      </div>
      {restarting && onRestart && (
        <ConfirmModal
          title="¿Empezar de nuevo?"
          text="Esta partida termina acá y su tiempo no entra al ranking. Las monedas que juntaste se guardan."
          confirm="Empezar de nuevo"
          onConfirm={onRestart}
          onCancel={() => setRestarting(false)}
        />
      )}
      {leaving && (
        <ConfirmModal
          title="¿Salir de la partida?"
          text={net && host ? 'Sos el anfitrión: la partida termina para todos. Las monedas que juntaron se guardan.' : net ? 'Los demás siguen sin vos. Las monedas que juntaron se guardan.' : 'La partida termina acá y este tiempo no entra al ranking. Las monedas que juntaste se guardan.'}
          confirm="Salir de la partida"
          onConfirm={onQuit}
          onCancel={() => setLeaving(false)}
        />
      )}
    </div>
  )
}
