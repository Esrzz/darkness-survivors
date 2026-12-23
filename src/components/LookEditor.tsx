import { useSyncExternalStore } from 'react'
import { CHARACTERS } from '../game/sprite'
import { HAIR_COLORS } from '../lib/color'
import { clothOptions, hairOptions, lookText, onLook, readLook, storeLook } from '../lib/look'
import ColorStepper from './ColorStepper'

/** El aspecto elegido del personaje como texto «ropa/pelo»; se actualiza solo al cambiarlo. */
export function useLook(accountId: string, characterId: string): string {
  return useSyncExternalStore(onLook, () => lookText(readLook(accountId, characterId)))
}

/** Elige por separado el color de la ropa y el del pelo (o capucha, o casco) de un personaje; se guarda al instante. */
export default function LookEditor({ accountId, characterId }: { accountId: string; characterId: string }) {
  useLook(accountId, characterId)
  const look = readLook(accountId, characterId)
  const character = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0]
  const clothLabel = 'clothLabel' in character ? character.clothLabel : 'Ropa'
  return (
    <div className="look-editor">
      <div className="look-part">
        <span>{clothLabel}</span>
        <ColorStepper label={`Color: ${clothLabel}`} color={look.cloth} options={clothOptions(accountId, characterId)} onChange={(cloth) => storeLook(accountId, characterId, { ...look, cloth })} />
      </div>
      <div className="look-part">
        <span>{character.hairLabel}</span>
        <ColorStepper label={`Color: ${character.hairLabel}`} palette={HAIR_COLORS} color={look.hair} options={hairOptions(accountId, characterId)} onChange={(hair) => storeLook(accountId, characterId, { ...look, hair })} />
      </div>
    </div>
  )
}
