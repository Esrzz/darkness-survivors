import { useEffect, useState } from 'react'
import { playSound } from '../lib/audio'
import { ACHIEVEMENTS, metricValue } from '../lib/achievements'
import { buyCharacter, CHARACTER_ACHIEVEMENT, CHARACTER_PRICE, onProgress, ownsCharacter, readProgress } from '../lib/progress'

/** ¿La cuenta tiene al personaje? (se actualiza al comprarlo) */
export function useOwned(accountId: string): (id: string) => boolean {
  const [, setTick] = useState(0)
  useEffect(() => onProgress(() => setTick((n) => n + 1)), [])
  return (id) => ownsCharacter(accountId, id)
}

/** Botón para comprar un personaje: su precio en monedas, apagado si no alcanzan. Los que no se venden muestran su logro. */
export default function UnlockCharacter({ accountId, characterId, onUnlock }: { accountId: string; characterId: string; onUnlock?: () => void }) {
  const { coins, stats } = readProgress(accountId)
  const task = ACHIEVEMENTS.find((a) => a.id === CHARACTER_ACHIEVEMENT[characterId])
  if (task) {
    const value = Math.min(task.goal, metricValue(stats, task))
    return (
      <div className="unlock-character">
        <small>Se desbloquea solo con el logro «{task.name}»: {task.description}</small>
        <span className="achievement-progress">
          <i style={{ width: `${(value / task.goal) * 100}%` }} />
          <em>{value.toLocaleString('es-AR')} / {task.goal.toLocaleString('es-AR')}</em>
        </span>
      </div>
    )
  }
  const short = CHARACTER_PRICE - coins
  return (
    <div className="unlock-character">
      <button
        type="button"
        className="btn primary"
        disabled={short > 0}
        onClick={() => {
          if (!buyCharacter(accountId, characterId)) return
          playSound('mejora')
          onUnlock?.()
        }}
      >
        Desbloquear
        <span className="shop-price">
          <img src="/game/icons/moneda.png" alt="monedas" draggable={false} />
          {CHARACTER_PRICE}
        </span>
      </button>
      {short > 0 && <small>{short === 1 ? 'Te falta 1 moneda.' : `Te faltan ${short} monedas.`}</small>}
    </div>
  )
}
