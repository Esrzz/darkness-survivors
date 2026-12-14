import { useEffect, useRef, useState } from 'react'
import { CHARACTERS, FRAME_HEIGHT, FRAME_WIDTH, PREVIEW_WIDTH, defaultColorOf, loadPlayerSheet } from '../game/sprite'
import { MAX_HEALTH, PLAYER_SPEED } from '../game/engine'
import { growthText, statsOf } from '../game/characters'
import { COLOR_UNLOCK_LEVEL, unlockedColors } from '../lib/progress'
import { COLORS } from '../lib/color'
import { WEAPONS } from '../game/upgrades'
import ColorStepper from './ColorStepper'

interface Props {
  accountId: string
  currentCharacter: string
  currentColor: string
  onConfirm: (characterId: string, colorId: string) => void
  onCancel: () => void
}

export function Portrait({ character, color, size }: { character: string; color: string; size: 'card' | 'focus' | 'mini' }) {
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

/** Panel de estadísticas del personaje elegido (solo texto, a la izquierda del selector). */
function StatsPanel({ characterId, name }: { characterId: string; name: string }) {
  const stats = statsOf(characterId)
  const rows: [string, string][] = [
    ['Arma inicial', WEAPONS[stats.weapon].name],
    ['Vida máxima', String(MAX_HEALTH + stats.health)],
    ['Velocidad', String(Math.round(PLAYER_SPEED * stats.speed))],
    ['Velocidad de ataque', `${Math.round(stats.attackSpeed * 100)} %`],
    ['Por nivel', growthText(characterId)],
  ]
  return (
    <aside className="modal character-stats-panel" aria-label={`Estadísticas de ${name}`}>
      <h3>Estadísticas</h3>
      <p className="character-stats-name">{name}</p>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}

export default function CharacterSelectModal({ accountId, currentCharacter, currentColor, onConfirm, onCancel }: Props) {
  const [characterId, setCharacterId] = useState(currentCharacter)
  const [colorId, setColorId] = useState(currentColor)
  const selected = CHARACTERS.find((character) => character.id === characterId) ?? CHARACTERS[0]
  // Solo se eligen colores desbloqueados (se gana uno nuevo cada vez que el personaje llega al nivel 50 en una partida)
  const unlocked = unlockedColors(accountId, selected.id)
  const color = unlocked.includes(colorId) ? colorId : defaultColorOf(selected.id)
  const choose = (id: string) => {
    setCharacterId(id)
    // Al cambiar de personaje, el color vuelve al suyo por defecto
    if (id !== characterId) setColorId(defaultColorOf(id))
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div className="modal-backdrop character-select-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <StatsPanel characterId={selected.id} name={selected.name} />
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
              onClick={() => choose(character.id)}
            >
              <Portrait character={character.id} color={defaultColorOf(character.id)} size="card" />
              <span className="character-card-name">{character.name}</span>
              {character.id === characterId && <span className="character-card-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>

        <div className="character-focus">
          {/* Vista previa: el personaje con el color elegido */}
          <div className="character-focus-stage">
            <Portrait character={selected.id} color={color} size="focus" />
          </div>
          <h3>{selected.name}</h3>
          <p>Color</p>
          <ColorStepper color={color} onChange={setColorId} options={unlocked} />
          <small className="character-color-hint">
            {unlocked.length < COLORS.length ? `${unlocked.length} de ${COLORS.length} colores · llegá al nivel ${COLOR_UNLOCK_LEVEL} para desbloquear otro` : 'Todos los colores desbloqueados'}
          </small>
        </div>

        <div className="character-select-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>
          <button type="button" className="btn primary" onClick={() => onConfirm(selected.id, color)}>Jugar</button>
        </div>
      </section>
    </div>
  )
}
