import { useEffect, useRef, useState } from 'react'
import { createGame, devAdvance, devLevelUp, maxHealth, resizeGame, step, xpForNext, type Game } from '../game/engine'
import { createSprites, draw } from '../game/render'
import { loadPlayerSheet } from '../game/sprite'
import { applyChoice, type Choice } from '../game/upgrades'
import GameSlots, { slotsOf, type Slots } from './GameSlots'

interface Props {
  name: string
  character: string
  color: string
  onExit: () => void
}

const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']
const MAX_DT = 0.05

export default function GameScreen({ character, color, name, onExit }: Props) {
  const fieldRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const healthRef = useRef<HTMLDivElement>(null)
  const xpRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<HTMLDivElement>(null)
  const identityRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const pausedRef = useRef(false)
  const [paused, setPaused] = useState(false)
  const [over, setOver] = useState(false)
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [slots, setSlots] = useState<Slots>({ weapons: [], passives: [] })

  // Todo el juego vive en este efecto: el bucle corre fuera de React y dibuja directo en el canvas.
  // React solo se entera cuando cambia algo de la interfaz (pausa, fin de la partida).
  useEffect(() => {
    const field = fieldRef.current
    const canvas = canvasRef.current
    const healthFill = healthRef.current
    const xpFill = xpRef.current
    const identity = identityRef.current
    const timerLabel = timerRef.current
    if (!field || !canvas || !healthFill || !xpFill || !identity || !timerLabel) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    const keys = new Set<string>()
    let dpr = window.devicePixelRatio || 1
    let dirty = true
    const redraw = () => {
      dirty = true
    }
    let sprites = createSprites(dpr)
    let disposed = false
    loadPlayerSheet(character, color).then((sheet) => {
      if (disposed) return
      sprites.player = sheet
      redraw()
    })
    let shownHealth = -1
    let shownXp = -1
    let shownSeconds = -1
    let shownX = NaN
    let shownY = NaN

    const rect = field.getBoundingClientRect()
    const game = createGame(rect.width || window.innerWidth, rect.height || window.innerHeight, undefined, character)
    gameRef.current = game
    setSlots(slotsOf(game.player))

    const fit = () => {
      const r = field.getBoundingClientRect()
      dpr = window.devicePixelRatio || 1
      if (sprites.dpr !== dpr) sprites = { ...createSprites(dpr), player: sprites.player }
      canvas.width = Math.max(1, Math.round(r.width * dpr))
      canvas.height = Math.max(1, Math.round(r.height * dpr))
      resizeGame(game, r.width, r.height)
      dirty = true
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)

    const pause = () => {
      if (game.over || game.choices || pausedRef.current) return
      pausedRef.current = true
      keys.clear()
      game.target = null
      setPaused(true)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      // Eligiendo mejora: el juego está quieto; las teclas 1, 2 y 3 eligen la opción de esa posición
      if (game.choices) {
        const index = Number(event.key) - 1
        if (Number.isInteger(index) && index >= 0 && index < game.choices.length) {
          applyChoice(game, index)
          setChoices(game.choices)
        }
        event.preventDefault()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        pause()
        return
      }
      // Teclas de desarrollo: 0 sube un nivel; 9 adelanta la partida 1 minuto (más dificultad)
      if (event.key === '0' || event.key === '9') {
        event.preventDefault()
        if (pausedRef.current || game.over) return
        if (event.key === '0') devLevelUp(game)
        else devAdvance(game, 60)
        dirty = true
        return
      }
      const key = event.key.toLowerCase()
      if (MOVE_KEYS.includes(key)) {
        event.preventDefault()
        keys.add(key)
        game.target = null
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.key.toLowerCase())
    }
    // Al perder el foco se sueltan las teclas (si no, el personaje sigue caminando) y se pausa
    const onBlur = () => {
      keys.clear()
      pause()
    }
    const onVisibility = () => {
      if (document.hidden) onBlur()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)

    let shownChoices: Choice[] | null = null
    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, MAX_DT)
      last = now
      if (window.devicePixelRatio !== dpr) fit()

      if (!pausedRef.current && !game.over) {
        const dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
        const dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))
        step(game, dx, dy, dt)
        dirty = true
        if (game.over) {
          keys.clear()
          setOver(true)
        }
      }

      if (game.choices !== shownChoices) {
        shownChoices = game.choices
        if (shownChoices) {
          keys.clear()
          game.target = null
        }
        setChoices(shownChoices)
        // Elegir una mejora cambia lo que tiene el jugador: se actualizan los casilleros
        setSlots(slotsOf(game.player))
      }

      if (dirty) {
        dirty = false
        draw(ctx, game, sprites)
        const p = game.player
        const screenX = p.x - game.camera.x
        const screenY = p.y - game.camera.y
        if (screenX !== shownX || screenY !== shownY) {
          shownX = screenX
          shownY = screenY
          identity.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`
        }
        const healthShare = p.health / maxHealth(p)
        if (healthShare !== shownHealth) {
          shownHealth = healthShare
          healthFill.style.width = `${healthShare * 100}%`
        }
        const seconds = Math.floor(game.clock)
        if (seconds !== shownSeconds) {
          shownSeconds = seconds
          timerLabel.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        }
        const xpShare = p.xp / xpForNext(p.level)
        if (xpShare !== shownXp) {
          shownXp = xpShare
          xpFill.style.width = `${xpShare * 100}%`
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
      gameRef.current = null
    }
  }, [character, color])

  const pick = (index: number) => {
    const game = gameRef.current
    if (!game?.choices) return
    applyChoice(game, index)
    setChoices(game.choices)
  }

  const moveTo = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const game = gameRef.current
    if (!game || game.over || game.choices || pausedRef.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    game.target = { x: event.clientX - rect.left + game.camera.x, y: event.clientY - rect.top + game.camera.y }
  }

  return (
    <main ref={fieldRef} className="game-field" aria-label="Campo de juego">
      <canvas ref={canvasRef} className="game-canvas" onPointerDown={moveTo} />
      <div className="game-hud" aria-label="Vida del jugador">
        <span>Vida</span>
        <div className="game-health-track">
          <div ref={healthRef} className="game-health-fill" style={{ width: '100%' }} />
        </div>
      </div>
      <div ref={timerRef} className="game-timer" aria-label="Tiempo de partida">0:00</div>
      <GameSlots weapons={slots.weapons} passives={slots.passives} />
      <div className="game-xp-track" aria-label="Experiencia del jugador">
        <div ref={xpRef} className="game-xp-fill" style={{ width: '0%' }} />
      </div>
      <div ref={identityRef} className="game-identity">
        <div className="game-player-identity">
          <span>{name}</span>
        </div>
      </div>
      {paused && (
        <div className="modal-backdrop game-pause-backdrop" role="presentation">
          <div className="modal game-pause-modal" role="dialog" aria-modal="true" aria-labelledby="game-pause-title">
            <h2 id="game-pause-title">¿Salir o seguir jugando?</h2>
            <button type="button" className="btn danger" onClick={onExit}>Salir</button>
            <button
              type="button"
              className="btn primary"
              autoFocus
              onClick={() => {
                pausedRef.current = false
                setPaused(false)
              }}
            >
              Seguir jugando
            </button>
          </div>
        </div>
      )}
      {choices && (
        <div className="modal-backdrop game-pause-backdrop" role="presentation">
          <div key={choices.map((c) => c.id).join()} className="modal game-choice-modal" role="dialog" aria-modal="true">
            {choices.map((choice, index) => (
              <button key={choice.id} type="button" className="btn game-choice" autoFocus={index === 0} onClick={() => pick(index)}>
                <img className="game-choice-icon" src={choice.icon} alt="" draggable={false} />
                <div className="game-choice-body">
                  <strong>{choice.name}</strong>
                  <span>Nivel {choice.level}</span>
                  <small className="game-choice-text">{choice.description}</small>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
      {over && (
        <div className="modal-backdrop game-pause-backdrop" role="presentation">
          <div className="modal game-pause-modal" role="dialog" aria-modal="true">
            <button type="button" className="btn danger" autoFocus onClick={onExit}>Salir</button>
          </div>
        </div>
      )}
    </main>
  )
}
