import { useEffect, useState } from 'react'
import { playSound } from '../lib/audio'
import { buyCharacter, CHARACTER_PRICE, onProgress, ownsCharacter, readProgress } from '../lib/progress'

/** ¿La cuenta tiene al personaje? (se actualiza al comprarlo) */
export function useOwned(accountId: string): (id: string) => boolean {
  const [, setTick] = useState(0)
  useEffect(() => onProgress(() => setTick((n) => n + 1)), [])
  return (id) => ownsCharacter(accountId, id)
}

/** Botón para comprar un personaje: su precio en monedas, apagado si no alcanzan */
export default function UnlockCharacter({ accountId, characterId, onUnlock }: { accountId: string; characterId: string; onUnlock?: () => void }) {
  const coins = readProgress(accountId).coins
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
