import { useEffect, useRef, useState } from 'react'
import Avatar from './Avatar'

interface Props {
  name: string
  avatar: string | null
  onExit: () => void
}

interface Enemy { id: number; x: number; y: number; hp: number }
interface Snapshot { x: number; y: number; enemies: Enemy[]; health: number; swing: number; facing: number }

const PLAYER_SPEED = 230
const ENEMY_SPEED = 54
const PLAYER_RADIUS = 18

export default function GameScreen({ name, avatar, onExit }: Props) {
  const fieldRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<Snapshot>({ x: 0, y: 0, enemies: [], health: 100, swing: 0, facing: 1 })
  const keysRef = useRef(new Set<string>())
  const targetRef = useRef<{ x: number; y: number } | null>(null)
  const pausedRef = useRef(false)
  const sequenceRef = useRef(0)
  const [snapshot, setSnapshot] = useState<Snapshot>(stateRef.current)
  const [paused, setPaused] = useState(false)
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight })

  useEffect(() => {
    const field = fieldRef.current
    if (!field) return
    const resize = () => {
      const rect = field.getBoundingClientRect()
      setBounds({ width: rect.width, height: rect.height })
      const s = stateRef.current
      if (!s.x && !s.y) { s.x = rect.width / 2; s.y = rect.height / 2 }
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(field)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        pausedRef.current = true
        keysRef.current.clear()
        targetRef.current = null
        setPaused(true)
        return
      }
      const key = event.key.toLowerCase()
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        event.preventDefault()
        keysRef.current.add(key)
        targetRef.current = null
      }
    }
    const up = (event: KeyboardEvent) => keysRef.current.delete(event.key.toLowerCase())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [onExit])

  useEffect(() => {
    let frame = 0
    let last = performance.now()
    let lastSpawn = last
    let lastAttack = last
    let lastPublish = last
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      if (pausedRef.current) { frame = requestAnimationFrame(tick); return }
      const s = stateRef.current
      const keys = keysRef.current
      let dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
      let dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))
      if (!dx && !dy && targetRef.current) {
        dx = targetRef.current.x - s.x
        dy = targetRef.current.y - s.y
        if (Math.hypot(dx, dy) < 8) { targetRef.current = null; dx = 0; dy = 0 }
      }
      if (dx || dy) {
        const length = Math.hypot(dx, dy)
        s.x += dx / length * PLAYER_SPEED * dt
        s.y += dy / length * PLAYER_SPEED * dt
        if (Math.abs(dx) > 0.1) s.facing = Math.sign(dx)
      }
      s.x = Math.max(PLAYER_RADIUS, Math.min(bounds.width - PLAYER_RADIUS, s.x))
      s.y = Math.max(PLAYER_RADIUS, Math.min(bounds.height - PLAYER_RADIUS, s.y))

      if (now - lastSpawn > 1500) {
        lastSpawn = now
        const edge = Math.floor(Math.random() * 4)
        const margin = 24
        const x = edge < 2 ? (edge === 0 ? margin : bounds.width - margin) : margin + Math.random() * (bounds.width - margin * 2)
        const y = edge >= 2 ? (edge === 2 ? margin : bounds.height - margin) : margin + Math.random() * (bounds.height - margin * 2)
        s.enemies.push({ id: ++sequenceRef.current, x, y, hp: 3 })
      }
      for (const enemy of s.enemies) {
        const ex = s.x - enemy.x
        const ey = s.y - enemy.y
        const distance = Math.hypot(ex, ey) || 1
        if (distance > PLAYER_RADIUS + 13) { enemy.x += ex / distance * ENEMY_SPEED * dt; enemy.y += ey / distance * ENEMY_SPEED * dt }
        else if (now - lastAttack > 850) s.health = Math.max(0, s.health - 4)
      }
      if (now - lastAttack > 850 && s.enemies.length) {
        const closest = s.enemies.reduce((best, enemy) => Math.hypot(enemy.x - s.x, enemy.y - s.y) < Math.hypot(best.x - s.x, best.y - s.y) ? enemy : best)
        const distance = Math.hypot(closest.x - s.x, closest.y - s.y)
        if (distance < 88) {
          closest.hp -= 1
          s.facing = closest.x >= s.x ? 1 : -1
          s.swing = now
          lastAttack = now
          s.enemies = s.enemies.filter((enemy) => enemy.hp > 0)
        }
      }
      if (now - lastPublish > 32) { lastPublish = now; setSnapshot({ ...s, enemies: s.enemies.map((enemy) => ({ ...enemy })) }) }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [bounds.height, bounds.width])

  const moveTo = (event: React.PointerEvent<HTMLElement>) => {
    if (pausedRef.current) return
    if ((event.target as HTMLElement).closest('button')) return
    const rect = event.currentTarget.getBoundingClientRect()
    targetRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  return (
    <main ref={fieldRef} className="game-field" onPointerDown={moveTo} aria-label="Campo de juego">
      <div className="game-hud" aria-label="Vida del jugador"><span>Vida</span><div className="game-health-track"><div className="game-health-fill" style={{ width: `${snapshot.health}%` }} /></div></div>
      {snapshot.enemies.map((enemy) => (
        <div key={enemy.id} className="game-enemy-wrap" style={{ left: enemy.x, top: enemy.y }}>
          <div className="game-enemy-health"><i style={{ width: `${enemy.hp / 3 * 100}%` }} /></div>
          <div className="game-enemy" />
        </div>
      ))}
      <div className="game-player-wrap" style={{ left: snapshot.x, top: snapshot.y }}>
        <div className="game-player-identity"><Avatar name={name} src={avatar} size={30} /><span>{name}</span></div>
        <div className="game-player-health"><i style={{ width: `${snapshot.health}%` }} /></div>
        <div className={`game-player${performance.now() - snapshot.swing < 240 ? ' swinging' : ''}`} style={{ transform: `translate(-50%, -50%) scaleX(${snapshot.facing})` }}>
          <span className="game-sword" />
        </div>
      </div>
      {paused && (
        <div className="modal-backdrop game-pause-backdrop" role="presentation">
          <div className="modal game-pause-modal" role="dialog" aria-modal="true" aria-labelledby="game-pause-title">
            <h2 id="game-pause-title">¿Salir o seguir jugando?</h2>
            <button type="button" className="btn danger" onClick={onExit}>Salir</button>
            <button type="button" className="btn primary" autoFocus onClick={() => { pausedRef.current = false; setPaused(false) }}>Seguir jugando</button>
          </div>
        </div>
      )}
    </main>
  )
}
