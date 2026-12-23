import { useEffect, useRef, useState } from 'react'
import { CHARACTERS, FRAME_HEIGHT, FRAME_WIDTH, PREVIEW_WIDTH, WALK_FRAMES, loadPlayerSheet } from '../game/sprite'
import { SHARP } from '../game/sharpen'
import { loadSharpSheet } from '../game/sharpSheet'
import { MAX_HEALTH, PLAYER_SPEED } from '../game/engine'
import { BEER, growthText, statsOf } from '../game/characters'
import { introOf, MASTERY_IDS, masteryText, masteryTotal, PASSIVES, WEAPONS } from '../game/upgrades'
import LookEditor, { useLook } from './LookEditor'
import UnlockCharacter, { CharacterPrice, useOwned } from './UnlockCharacter'
import { useSmall } from '../lib/touch'
import { useDialog } from '../lib/dialog'
import { isCalm } from '../lib/settingsStore'
import { masteryOf } from '../lib/progress'

interface Props {
  accountId: string
  currentCharacter: string
  /** Tiene el juego completo; si no, solo se juega con el primero */
  full: boolean
  onFull: () => void
  onConfirm: (characterId: string) => void
  onCancel: () => void
}

/** Cuadros por segundo al caminar en el selector (un poco más lento que en la partida) */
const WALK_PREVIEW = 10

/** Dibujo del personaje quieto, o caminando (`walking`); `locked`: todavía no lo tiene, se ve solo la silueta; `sharp`: se muestra en grande, con el dibujo rehecho a más resolución */
export function Portrait({ character, color, size, locked = false, walking = false, sharp = size === 'focus' }: { character: string; color: string; size: 'card' | 'focus' | 'mini'; locked?: boolean; walking?: boolean; sharp?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    let timer = 0
    const moves = walking && !isCalm()
    // Primero el dibujo común, y apenas está listo, el de más resolución
    let large: HTMLCanvasElement | null = null
    loadPlayerSheet(character, color).then((sheet) => {
      const ctx = canvas.current?.getContext('2d')
      if (!ctx || cancelled) return
      let step = 0
      const paint = () => {
        // El cuadro 0 es parado; los demás, la caminata
        const frame = walking ? 1 + (step++ % WALK_FRAMES) : 0
        // En grande, el lienzo mide justo lo que ocupa en la pantalla: así el navegador no lo vuelve a estirar ni a achicar
        if (sharp && ctx.canvas.clientHeight) {
          const tall = Math.min(FRAME_HEIGHT * SHARP, Math.round(ctx.canvas.clientHeight * window.devicePixelRatio))
          if (ctx.canvas.height !== tall) {
            ctx.canvas.height = tall
            ctx.canvas.width = Math.round((tall * PREVIEW_WIDTH) / FRAME_HEIGHT)
          }
        }
        const { width, height } = ctx.canvas
        const k = large ? SHARP : 1
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.clearRect(0, 0, width, height)
        ctx.drawImage(large ?? sheet, frame * FRAME_WIDTH * k, 0, FRAME_WIDTH * k, FRAME_HEIGHT * k, 0, 0, width, height)
      }
      paint()
      if (sharp) loadSharpSheet(character, color, walking).then((made) => {
        if (!made || cancelled) return
        large = made
        if (moves) return
        step = 0
        paint()
      }, () => undefined)
      if (moves) timer = window.setInterval(paint, 1000 / WALK_PREVIEW)
    }).catch(() => undefined)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [character, color, walking, sharp])

  const scale = sharp ? SHARP : 1
  return <canvas ref={canvas} className={`character-portrait character-portrait-${size}${locked ? ' locked' : ''}`} width={PREVIEW_WIDTH * scale} height={FRAME_HEIGHT * scale} aria-hidden="true" />
}

/** Retrato de la tarjeta, con el aspecto que tiene guardado */
function CardPortrait({ accountId, character, locked, walking }: { accountId: string; character: string; locked: boolean; walking: boolean }) {
  return <Portrait walking={walking} character={character} color={useLook(accountId, character)} size="card" locked={locked} />
}

/** Maestría: lo que el personaje lleva juntado en el piso de los mapas, partida a partida, y cuánto le suma */
function MasteryPanel({ accountId, characterId }: { accountId: string; characterId: string }) {
  const mastery = masteryOf(accountId, characterId)
  return (
    <section className="mastery" aria-label="Maestría">
      <h3>Maestría <b>{masteryTotal(mastery).toLocaleString('es-AR')}</b></h3>
      <ul>
        {MASTERY_IDS.map((id) => (
          <li key={id} className={mastery[id] ? '' : 'none'} title={PASSIVES[id].name}>
            <img src={PASSIVES[id].icon} alt="" draggable={false} />
            <span>{PASSIVES[id].name}<small>{mastery[id] ? masteryText(id, mastery[id]!) : 'Todavía nada'}</small></span>
            <b>{(mastery[id] ?? 0).toLocaleString('es-AR')}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Panel de estadísticas del personaje elegido (solo texto, a la izquierda del selector). */
function StatsPanel({ accountId, characterId, name }: { accountId: string; characterId: string; name: string }) {
  const stats = statsOf(characterId)
  // Las barras comparan con el que más tiene de cada cosa
  const all = CHARACTERS.map((c) => statsOf(c.id))
  const bars: Record<string, number> = {
    'Vida máxima': (MAX_HEALTH + stats.health) / Math.max(...all.map((s) => MAX_HEALTH + s.health)),
    'Velocidad': stats.speed / Math.max(...all.map((s) => s.speed)),
    'Velocidad de ataque': stats.attackSpeed / Math.max(...all.map((s) => s.attackSpeed)),
  }
  const rows: [string, string][] = [
    ['Arma inicial', stats.weapon ? WEAPONS[stats.weapon].name : 'Kunai o Sigilo sagrado, al azar'],
    ['Vida máxima', String(MAX_HEALTH + stats.health)],
    ['Velocidad', String(Math.round(PLAYER_SPEED * stats.speed))],
    ['Velocidad de ataque', `${Math.round(stats.attackSpeed * 100)} %`],
    ...(stats.passive ? [['Pasiva inicial', PASSIVES[stats.passive].name] as [string, string]] : []),
    ...(stats.stall ? [['Habilidad', 'Abre su propia tienda de pasivas cuando quiera'] as [string, string]] : []),
    ...(stats.beer ? [['Pasiva', `Cada minuto y medio toma una cerveza: mientras la toma no camina ni recibe daño, y después, por ${BEER.time} segundos, pega ×${BEER.damage} pero camina al revés y torcido`] as [string, string]] : []),
    ...(growthText(characterId) ? [['Por nivel', growthText(characterId)] as [string, string]] : []),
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
            {label === 'Arma inicial' && stats.weapon && (
              <dd className="stat-weapon">
                <img src={WEAPONS[stats.weapon].icon} alt="" draggable={false} />
                {introOf(stats.weapon)}
              </dd>
            )}
            {bars[label] !== undefined && <dd className="stat-bar" aria-hidden="true"><i style={{ transform: `scaleX(${bars[label]})` }} /></dd>}
          </div>
        ))}
      </dl>
      <MasteryPanel accountId={accountId} characterId={characterId} />
    </aside>
  )
}

export default function CharacterSelectModal({ accountId, currentCharacter, full, onFull, onConfirm, onCancel }: Props) {
  const [characterId, setCharacterId] = useState(currentCharacter)
  const selected = CHARACTERS.find((character) => character.id === characterId) ?? CHARACTERS[0]
  const look = useLook(accountId, selected.id)
  const has = useOwned(accountId)
  const owns = (id: string) => (full || id === CHARACTERS[0].id) && has(id)
  const locked = !owns(selected.id)
  const dialog = useDialog()
  const [filter, setFilter] = useState<'todos' | 'tengo' | 'faltan'>('todos')
  const small = useSmall()
  /** En el celular las estadísticas van en el lugar de la lista: así hay una sola cosa para desplazar */
  const [stats, setStats] = useState(false)
  const owned = CHARACTERS.filter((c) => owns(c.id)).length
  const shown = CHARACTERS.filter((c) => filter === 'todos' || owns(c.id) === (filter === 'tengo'))
  /** Tarjeta con el mouse encima: su personaje camina */
  const [hover, setHover] = useState<string | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div ref={dialog} className="modal-backdrop character-select-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      {!small && <StatsPanel accountId={accountId} characterId={selected.id} name={selected.name} />}
      <section className="modal character-select-modal" role="dialog" aria-modal="true" aria-labelledby="character-select-title">
        <div className="character-select-heading">
          <div>
            <p className="character-select-kicker">Darkness Survivors</p>
            <h2 id="character-select-title">Elegí tu personaje</h2>
          </div>
          <button type="button" className="st-close" aria-label="Volver" onClick={onCancel}>✕</button>
        </div>

        {owned < CHARACTERS.length && (
          <div className="st-choices achievement-filters" role="radiogroup" aria-label="Qué personajes ver">
            {([['todos', `Todos (${CHARACTERS.length})`], ['tengo', `Desbloqueados (${owned})`], ['faltan', `Bloqueados (${CHARACTERS.length - owned})`]] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={filter === id} className={`st-choice${filter === id ? ' on' : ''}`} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
        )}
        <div className="character-select-body">
        {small && stats ? <StatsPanel accountId={accountId} characterId={selected.id} name={selected.name} /> : <div className="character-roster" role="group" aria-label="Personajes disponibles">
          {shown.map((character) => (
            <button
              key={character.id}
              type="button"
              onMouseEnter={() => setHover(character.id)}
              onMouseLeave={() => setHover(null)}
              className={`character-card${character.id === characterId ? ' selected' : ''}${owns(character.id) ? '' : ' locked'}`}
              aria-pressed={character.id === characterId}
              autoFocus={character.id === characterId}
              onClick={() => setCharacterId(character.id)}
            >
              <CardPortrait accountId={accountId} character={character.id} locked={!owns(character.id)} walking={hover === character.id} />
              <span className="character-card-name">{character.name}</span>
              {!owns(character.id) && (full ? <CharacterPrice characterId={character.id} /> : <span className="character-price">Completa</span>)}
              {character.id === characterId && <span className="character-card-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>}

        <div className="character-focus">
          {/* Vista previa: el personaje con el color elegido */}
          <div className="character-focus-stage">
            <Portrait character={selected.id} color={look} size="focus" locked={locked} walking />
          </div>
          <h3>{selected.name}</h3>
          {locked && !full ? (
            <div className="unlock-character">
              <button type="button" className="btn primary" onClick={onFull}>Versión completa</button>
              <small>En la demo se juega con {CHARACTERS[0].name}.</small>
            </div>
          ) : locked ? (
            <UnlockCharacter accountId={accountId} characterId={selected.id} />
          ) : (
            <>
              <LookEditor accountId={accountId} characterId={selected.id} />
              <small className="character-color-hint">Los demás colores se ganan con tareas: están en Desbloqueados.</small>
            </>
          )}
        </div>
        </div>

        <div className="character-select-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>
          {small && <button type="button" className="btn ghost" aria-pressed={stats} onClick={() => setStats(!stats)}>{stats ? 'Personajes' : 'Estadísticas'}</button>}
          <button type="button" className="btn primary" disabled={locked} onClick={() => onConfirm(selected.id)}>Jugar</button>
        </div>
      </section>
    </div>
  )
}
