import { useEffect, useState } from 'react'
import { playSound } from '../lib/audio'
import { presentCharacter } from './UnlockCeremony'
import { ACHIEVEMENTS, metricValue } from '../lib/achievements'
import { buyCharacter, CHARACTER_ACHIEVEMENT, characterPrice, onProgress, ownsCharacter, readProgress } from '../lib/progress'

/** ¿La cuenta tiene al personaje? (se actualiza al comprarlo) */
export function useOwned(accountId: string): (id: string) => boolean {
  const [, setTick] = useState(0)
  useEffect(() => onProgress(() => setTick((n) => n + 1)), [])
  return (id) => ownsCharacter(accountId, id)
}

/** Precio en la tarjeta de un personaje que todavía no se tiene (los que no se venden: «Logro») */
export function CharacterPrice({ characterId }: { characterId: string }) {
  if (CHARACTER_ACHIEVEMENT[characterId]) return <span className="character-price">Logro</span>
  return (
    <span className="character-price">
      <img src="/game/icons/moneda.png" alt="monedas" draggable={false} />
      {characterPrice(characterId).toLocaleString('es-AR')}
    </span>
  )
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
  const price = characterPrice(characterId)
  const short = price - coins
  return (
    <div className="unlock-character">
      <button
        type="button"
        className="btn primary"
        disabled={short > 0}
        onClick={() => {
          if (!buyCharacter(accountId, characterId)) return
          playSound('personaje')
          presentCharacter(characterId)
          onUnlock?.()
        }}
      >
        Desbloquear
        <span className="shop-price">
          <img src="/game/icons/moneda.png" alt="monedas" draggable={false} />
          {price.toLocaleString('es-AR')}
        </span>
      </button>
      {short > 0 && <small>{short === 1 ? 'Te falta 1 moneda.' : `Te faltan ${short.toLocaleString('es-AR')} monedas.`}</small>}
    </div>
  )
}
