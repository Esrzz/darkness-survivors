import { useEffect, useState } from 'react'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { Portrait } from './CharacterSelectModal'

const EVENT = 'ds-personaje-nuevo'
/** Muestra la presentación de un personaje recién desbloqueado */
export const presentCharacter = (id: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: id }))

/** Personaje desbloqueado: su silueta se enciende hasta el color y aparece su nombre. Se va sola, con un clic o con una tecla. */
export default function UnlockCeremony() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    const show = (e: Event) => setId((e as CustomEvent<string>).detail)
    window.addEventListener(EVENT, show)
    return () => window.removeEventListener(EVENT, show)
  }, [])
  useEffect(() => {
    if (!id) return
    const close = () => setId(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      e.preventDefault()
      e.stopImmediatePropagation()
      close()
    }
    const timer = window.setTimeout(close, 2800)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [id])
  const character = CHARACTERS.find((c) => c.id === id)
  if (!character) return null
  return (
    <div className="unlock-ceremony" role="status" onPointerDown={() => setId(null)}>
      <div className="unlock-ceremony-stage">
        <Portrait character={character.id} color={defaultColorOf(character.id)} size="focus" />
      </div>
      <small>Personaje desbloqueado</small>
      <strong>{character.name}</strong>
    </div>
  )
}
