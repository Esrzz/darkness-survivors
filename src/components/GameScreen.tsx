import { useEffect, useRef, useState } from 'react'
import { createGame, devAdvance, devLevelUp, resizeGame, step, xpForNext, type Game } from '../game/engine'
import type { ActionId, KeyBinds } from '../lib/settings'
import { getSettings, useSettings } from '../lib/settingsStore'
import { createSprites, draw, drawBigMap, drawMinimap, WALK_FPS } from '../game/render'
import { COLOR_UNLOCK_LEVEL, discoverEnemies, unlockNextColor } from '../lib/progress'
import { COLORS } from '../lib/color'
import { playMusic, playSound, preloadSounds } from '../lib/audio'
import { CHARACTERS, loadPlayerSheet, WALK_FRAMES } from '../game/sprite'
import { applyChoice, type Choice } from '../game/upgrades'
import GameSlots, { slotsOf, type Slots } from './GameSlots'

interface Props {
  accountId: string
  name: string
  character: string
  color: string
  /** Hay un menú abierto encima (Configuración y lo que se abre desde ahí): la partida espera */
  menuOpen: boolean
  /** Esc: abre Configuración (Esc otra vez la cierra, desde la ventana) */
  onSettings: () => void
  onExit: () => void
}

/** Las flechas mueven siempre, además de los atajos de Configuración, salvo que una esté asignada a otra dirección. */
const ARROWS: KeyBinds = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

/** Teclas que mueven hacia cada dirección con los atajos actuales. */
function moveKeys(binds: KeyBinds): Record<ActionId, string[]> {
  const bound = new Set(Object.values(binds))
  const out = {} as Record<ActionId, string[]>
  for (const a of Object.keys(ARROWS) as ActionId[]) {
    out[a] = [binds[a]]
    if (!bound.has(ARROWS[a])) out[a].push(ARROWS[a])
  }
  return out
}
const MAX_DT = 0.05
/** Diámetro base del minimapa redondo (la escala de Interfaz → Minimapa lo agranda o achica) */
const MINIMAP_SIZE = 170
/** El minimapa se redibuja cada tantos cuadros: alcanza y ahorra */
const MINIMAP_EVERY = 3
const MINIMAP_KEY = 'ds-minimap'
/** Cuadros de la animación de caminar por cada paso: el ciclo de 10 cuadros tiene 2 pasos */
const STEP_FRAMES = WALK_FRAMES / 2
/** El DPS del tablero es el promedio de los últimos tantos segundos */
const DPS_WINDOW = 10

function readMinimap(): boolean {
  try {
    return localStorage.getItem(MINIMAP_KEY) !== 'off'
  } catch {
    return true
  }
}

export default function GameScreen({ accountId, character, color, name, menuOpen, onSettings, onExit }: Props) {
  const fieldRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const xpRef = useRef<HTMLDivElement>(null)
  const xpTextRef = useRef<HTMLSpanElement>(null)
  const timerRef = useRef<HTMLDivElement>(null)
  const identityRef = useRef<HTMLDivElement>(null)
  const fpsRef = useRef<HTMLDivElement>(null)
  const levelRef = useRef<HTMLSpanElement>(null)
  const minimapRef = useRef<HTMLCanvasElement>(null)
  const settings = useSettings()
  const { showFps } = settings.video
  const [minimap, setMinimap] = useState(readMinimap)
  const minimapOnRef = useRef(minimap)
  const [notice, setNotice] = useState<string | null>(null)
  const gameRef = useRef<Game | null>(null)
  const pausedRef = useRef(false)
  const [paused, setPaused] = useState(false)
  const [over, setOver] = useState(false)
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [slots, setSlots] = useState<Slots>({ weapons: [], passives: [] })
  const menuRef = useRef(menuOpen)
  menuRef.current = menuOpen
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings
  // Tablero (mientras se mantiene Tab): mapa grande, muertes y DPS
  const [board, setBoard] = useState(false)
  const boardRef = useRef(false)
  boardRef.current = board
  const bigMapRef = useRef<HTMLCanvasElement>(null)
  const killsRef = useRef<HTMLTableCellElement>(null)
  const dpsRef = useRef<HTMLTableCellElement>(null)

  // Todo el juego vive en este efecto: el bucle corre fuera de React y dibuja directo en el canvas.
  // React solo se entera cuando cambia algo de la interfaz (pausa, fin de la partida).
  useEffect(() => {
    const field = fieldRef.current
    const canvas = canvasRef.current
    const xpFill = xpRef.current
    const xpText = xpTextRef.current
    const identity = identityRef.current
    const timerLabel = timerRef.current
    if (!field || !canvas || !xpFill || !xpText || !identity || !timerLabel) return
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
    let shownXp = ''
    let shownLevel = 0
    let shownRevision = 0
    let shownSeen = 0
    let colorUnlocked = false
    let lastStep = -1
    preloadSounds()
    playMusic('pradera')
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

    // Esc o perder el foco: se abre Configuración y la partida espera hasta cerrarla
    const openSettings = () => {
      keys.clear()
      game.target = null
      if (game.over || menuRef.current) return
      playSound('pausa')
      onSettingsRef.current()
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
      if (event.code === 'Escape') {
        event.preventDefault()
        openSettings()
        return
      }
      // Movimiento (atajos de Configuración); va antes que las demás teclas para que una tecla asignada no haga otra cosa
      if (Object.values(moveKeys(getSettings().keys)).some((list) => list.includes(event.code))) {
        event.preventDefault()
        keys.add(event.code)
        game.target = null
        return
      }
      // V muestra u oculta el minimapa
      if (event.code === 'KeyV') {
        event.preventDefault()
        if (event.repeat) return
        minimapOnRef.current = !minimapOnRef.current
        setMinimap(minimapOnRef.current)
        try {
          localStorage.setItem(MINIMAP_KEY, minimapOnRef.current ? 'on' : 'off')
        } catch {
          /* sin almacenamiento: dura esta partida */
        }
        return
      }
      // Tab: mientras se mantiene, se ve el tablero
      if (event.code === 'Tab') {
        event.preventDefault()
        if (!event.repeat) setBoard(true)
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
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code)
      if (event.code === 'Tab') setBoard(false)
    }
    // Al perder el foco se sueltan las teclas (si no, el personaje sigue caminando) y se pausa
    const onBlur = () => {
      setBoard(false)
      openSettings()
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
    // Cuadros dibujados desde la última vez que se actualizó el contador
    let fpsFrames = 0
    let fpsSince = last
    // Con límite de cuadros: cuándo toca el próximo
    let due = last
    let dpsSecond = -1
    const dpsSamples: number[] = []
    const tick = (now: number) => {
      const cap = getSettings().video.fpsCap
      if (cap) {
        // El margen evita saltear un cuadro que llega apenas antes de tiempo
        if (now < due - 1) {
          frame = requestAnimationFrame(tick)
          return
        }
        due = Math.max(due + 1000 / cap, now)
      }
      fpsFrames++
      if (now - fpsSince >= 500) {
        if (fpsRef.current) fpsRef.current.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsSince))} FPS`
        fpsFrames = 0
        fpsSince = now
      }
      const dt = Math.min((now - last) / 1000, MAX_DT)
      last = now
      if (window.devicePixelRatio !== dpr) fit()

      // Daño hecho al empezar cada uno de los últimos segundos (para el DPS)
      const second = Math.floor(game.clock)
      if (second !== dpsSecond) {
        dpsSecond = second
        dpsSamples.push(game.damageDone)
        if (dpsSamples.length > DPS_WINDOW + 1) dpsSamples.shift()
      }

      if (!pausedRef.current && !menuRef.current && !game.over) {
        const move = moveKeys(getSettings().keys)
        const held = (a: ActionId) => Number(move[a].some((code) => keys.has(code)))
        const dx = held('right') - held('left')
        const dy = held('down') - held('up')
        step(game, dx, dy, dt)
        dirty = true
        // Pasos: van con la animación de caminar (un ciclo son 2 pasos), uno cada vez que se completa medio ciclo
        const stepIndex = Math.floor((game.clock * WALK_FPS) / STEP_FRAMES)
        if (game.player.moving && stepIndex !== lastStep) playSound('paso')
        lastStep = game.player.moving ? stepIndex : -1
        if (game.over) {
          keys.clear()
          setOver(true)
        }
      }

      // Sonidos que dejó el motor en este cuadro
      if (game.sounds.length) {
        for (const id of game.sounds) playSound(id)
        game.sounds.length = 0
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
      // Un signo de pregunta también cambia las armas
      if (game.revision !== shownRevision) {
        shownRevision = game.revision
        setSlots(slotsOf(game.player))
      }
      // Bestiario: cada enemigo nuevo que aparece se guarda en el progreso de la cuenta
      if (game.seen.size !== shownSeen) {
        shownSeen = game.seen.size
        discoverEnemies(accountId, game.seen)
      }
      // Llegar al nivel 50 desbloquea un color nuevo del personaje (uno por partida)
      if (!colorUnlocked && game.player.level >= COLOR_UNLOCK_LEVEL) {
        colorUnlocked = true
        const unlocked = unlockNextColor(accountId, character)
        const label = COLORS.find((c) => c.id === unlocked)?.label
        if (label) {
          setNotice(`Nuevo color desbloqueado: ${label}`)
          playSound('logro')
        }
      }

      // Con el tablero abierto se redibuja siempre (aunque la partida esté quieta eligiendo mejora)
      if (boardRef.current) dirty = true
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
        const seconds = Math.floor(game.clock)
        if (seconds !== shownSeconds) {
          shownSeconds = seconds
          timerLabel.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        }
        if (p.level !== shownLevel && levelRef.current) {
          shownLevel = p.level
          levelRef.current.textContent = `Nv. ${p.level}`
        }
        const mini = minimapRef.current
        if (mini && minimapOnRef.current && fpsFrames % MINIMAP_EVERY === 0) {
          const mctx = mini.getContext('2d')
          const size = mini.clientWidth
          if (mctx && size) {
            const real = Math.round(size * dpr)
            if (mini.width !== real) mini.width = mini.height = real
            drawMinimap(mctx, game, size, dpr)
          }
        }
        const big = bigMapRef.current
        if (boardRef.current && big && fpsFrames % MINIMAP_EVERY === 0) {
          const bctx = big.getContext('2d')
          const w = big.clientWidth
          const h = big.clientHeight
          if (bctx && w && h) {
            if (big.width !== Math.round(w * dpr)) big.width = Math.round(w * dpr)
            if (big.height !== Math.round(h * dpr)) big.height = Math.round(h * dpr)
            drawBigMap(bctx, game, w, h, dpr)
          }
          if (killsRef.current) killsRef.current.textContent = String(game.kills)
          const span = Math.min(game.clock, DPS_WINDOW)
          const from = dpsSamples.length > DPS_WINDOW ? dpsSamples[0] : 0
          if (dpsRef.current) dpsRef.current.textContent = (span > 0 ? (game.damageDone - from) / span : 0).toFixed(1).replace('.', ',')
        }
        const next = xpForNext(p.level)
        const xp = `${Math.floor(p.xp)} / ${next}`
        if (xp !== shownXp) {
          shownXp = xp
          xpFill.style.width = `${(p.xp / next) * 100}%`
          xpText.textContent = xp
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
  }, [accountId, character, color])

  // Al abrir un menú se sueltan las teclas y se cierra el tablero
  useEffect(() => {
    if (menuOpen) setBoard(false)
  }, [menuOpen])

  // El aviso de color nuevo se va solo
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const minimapSize = (MINIMAP_SIZE * settings.ui.minimap) / 100

  const pick = (index: number) => {
    const game = gameRef.current
    if (!game?.choices) return
    applyChoice(game, index)
    setChoices(game.choices)
  }

  const moveTo = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const game = gameRef.current
    if (!game || game.over || game.choices || pausedRef.current || menuRef.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    game.target = { x: event.clientX - rect.left + game.camera.x, y: event.clientY - rect.top + game.camera.y }
  }

  return (
    <main ref={fieldRef} className="game-field" aria-label="Campo de juego" style={{ '--hud-scale': settings.ui.hud / 100 } as React.CSSProperties}>
      <canvas ref={canvasRef} className="game-canvas" onPointerDown={moveTo} />
      <div className="game-xp" aria-label="Experiencia del jugador">
        <div className="game-xp-track">
          <div ref={xpRef} className="game-xp-fill" style={{ width: '0%' }} />
        </div>
        <span ref={xpTextRef} className="game-xp-text" />
        <span ref={levelRef} className="game-level" aria-label="Nivel">Nv. 1</span>
      </div>
      {showFps && <div ref={fpsRef} className="game-fps" />}
      {/* Columna de la derecha: el minimapa y, debajo, el reloj (si el minimapa se oculta, el reloj sube) */}
      <div className="game-right">
        <canvas
          ref={minimapRef}
          className={`game-minimap${minimap ? '' : ' hidden'}`}
          style={{ width: minimapSize, height: minimapSize }}
          aria-label="Minimapa (V para mostrar u ocultar)"
        />
        <div ref={timerRef} className="game-timer" aria-label="Tiempo de partida">0:00</div>
      </div>
      {notice && <div className="game-notice" role="status">{notice}</div>}
      <GameSlots weapons={slots.weapons} passives={slots.passives} />
      <div ref={identityRef} className="game-identity">
        <div className="game-player-identity">
          <span>{name}</span>
        </div>
      </div>
      {board && (
        <div className="game-board" aria-label="Tablero (Tab)">
          <table className="game-board-stats">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Kills</th>
                <th>DPS</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  {name} <small>{CHARACTERS.find((c) => c.id === character)?.name}</small>
                </td>
                <td ref={killsRef}>{gameRef.current?.kills ?? 0}</td>
                <td ref={dpsRef}>0,0</td>
              </tr>
            </tbody>
          </table>
          <canvas ref={bigMapRef} className="game-board-map" />
          {/* Chico, apagado y sin atajo a propósito: salir no tiene que pasar sin querer */}
          <button
            type="button"
            className="game-board-exit"
            tabIndex={-1}
            onClick={() => {
              pausedRef.current = true
              setPaused(true)
              setBoard(false)
            }}
          >
            Salir de la partida
          </button>
        </div>
      )}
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
              <button key={choice.id} type="button" className={`btn game-choice ${choice.kind}`} autoFocus={index === 0} onClick={() => pick(index)}>
                <span className="game-choice-kind">{choice.kind === 'weapon' ? 'Arma' : 'Pasiva'}</span>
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
