import { useEffect, useRef, useState } from 'react'
import { CHARACTERS, FRAME_HEIGHT, FRAME_WIDTH, PREVIEW_WIDTH, defaultColorOf, loadPlayerSheet } from '../game/sprite'
import ColorStepper from './ColorStepper'

interface Props {
  currentCharacter: string
  currentColor: string
  onConfirm: (characterId: string, colorId: string) => void
  onCancel: () => void
}

function Portrait({ character, color, size }: { character: string; color: string; size: 'card' | 'focus' }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    loadPlayerSheet(character, color).then((sheet) => {
      const ctx = canvas.current?.getContext('2d')
      if (!ctx || cancelled) return
      ctx.clearRect(0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(sheet, 0, 0, FRAME_WIDTH, FRAME_HEIGHT, 0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [character, color])

  return <canvas ref={canvas} className={`character-portrait character-portrait-${size}`} width={PREVIEW_WIDTH} height={FRAME_HEIGHT} aria-hidden="true" />
}

export default function CharacterSelectModal({ currentCharacter, currentColor, onConfirm, onCancel }: Props) {
  const [characterId, setCharacterId] = useState(currentCharacter)
  const [colorId, setColorId] = useState(currentColor)
  const selected = CHARACTERS.find((character) => character.id === characterId) ?? CHARACTERS[0]

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div className="modal-backdrop character-select-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <section className="modal character-select-modal" role="dialog" aria-modal="true" aria-labelledby="character-select-title">
        <div className="character-select-heading">
          <div>
            <p className="character-select-kicker">Into the Darkness</p>
            <h2 id="character-select-title">Elegí tu personaje</h2>
          </div>
          <button type="button" className="st-close" aria-label="Volver" onClick={onCancel}>×</button>
        </div>

        <div className="character-roster" role="group" aria-label="Personajes disponibles">
          {CHARACTERS.map((character) => (
            <button
              key={character.id}
              type="button"
              className={`character-card${character.id === characterId ? ' selected' : ''}`}
              aria-pressed={character.id === characterId}
              autoFocus={character.id === characterId}
              onClick={() => setCharacterId(character.id)}
            >
              <Portrait character={character.id} color={defaultColorOf(character.id)} size="card" />
              <span className="character-card-name">{character.name}</span>
              {character.id === characterId && <span className="character-card-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>

        <div className="character-focus">
          {/* El personaje se ve siempre con su color por defecto; el color elegido se aplica recién en la partida */}
          <Portrait character={selected.id} color={defaultColorOf(selected.id)} size="focus" />
          <h3>{selected.name}</h3>
          <p>Color</p>
          <ColorStepper color={colorId} onChange={setColorId} />
        </div>

        <div className="character-select-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>
          <button type="button" className="btn primary" onClick={() => onConfirm(selected.id, colorId)}>Jugar</button>
        </div>
      </section>
    </div>
  )
}
