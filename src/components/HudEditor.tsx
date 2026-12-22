import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HUD_BORDER_MAX, HUD_PAD_MAX, HUD_PARTS, HUD_RADIUS_MAX, HUD_SCALE_MAX, HUD_SCALE_MIN, type HudLayout, type HudLook, type HudLooks, type HudPart, type HudSpot } from '../lib/settings'

interface Props {
  /** El campo de juego: las partes del HUD se buscan adentro por `data-hud` */
  field: HTMLElement | null
  layout: HudLayout
  /** Cada cambio mientras se arrastra (el HUD real se mueve en vivo) */
  onChange: (layout: HudLayout) => void
  /** Aspecto de cada parte (colores, borde, redondeo, relleno, apilado, forma) y su cambio, también en vivo */
  looks: HudLooks
  onLook: (looks: HudLooks) => void
  onDone: () => void
  onCancel: () => void
}

interface Box {
  part: HudPart
  left: number
  top: number
  width: number
  height: number
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const round = (v: number) => Math.round(v * 1000) / 1000

/**
 * Move anything (como el addon de WoW): un recuadro sobre cada parte del HUD. Arrastrar el recuadro la mueve; la rueda
 * del mouse o la esquina de abajo a la derecha la agrandan o achican. Todo se ve en vivo; Listo guarda.
 */
/** Lo que se ve de fábrica en cada parte, para que los selectores de color y las barras empiecen desde ahí */
const FACTORY: Record<HudPart, Required<Pick<HudLook, 'bg' | 'bgAlpha' | 'border' | 'borderWidth' | 'radius' | 'pad'>>> = {
  armas: { bg: '#0c0908', bgAlpha: 0.78, border: '#6b5536', borderWidth: 1, radius: 0, pad: 5 },
  experiencia: { bg: '#1b1a22', bgAlpha: 1, border: '#2d3a6b', borderWidth: 1, radius: 0, pad: 0 },
  minimapa: { bg: '#000000', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  reloj: { bg: '#0c0908', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  fps: { bg: '#0c0908', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  grupo: { bg: '#0e0b0a', bgAlpha: 0.85, border: '#6b5536', borderWidth: 1, radius: 0, pad: 3 },
}

export default function HudEditor({ field, layout, onChange, looks, onLook, onDone, onCancel }: Props) {
  const [boxes, setBoxes] = useState<Box[]>([])
  // Parte elegida (con un clic) para cambiarle el aspecto en el panel
  const [picked, setPicked] = useState<HudPart | null>(null)
  // El propio panel de Move anything también se arrastra (para ver qué queda debajo); no se guarda
  const [barAt, setBarAt] = useState<{ x: number; y: number } | null>(null)
  const barDrag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null)
  const drag = useRef<{ part: HudPart; mode: 'move' | 'size'; startX: number; startY: number; spot: HudSpot; box: Box } | null>(null)

  // Recuadros: se miden sobre las partes reales cada vez que cambia el diseño
  useLayoutEffect(() => {
    if (!field) return
    const area = field.getBoundingClientRect()
    const found: Box[] = []
    for (const { id } of HUD_PARTS) {
      const el = field.querySelector<HTMLElement>(`[data-hud="${id}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      found.push({ part: id, left: r.left - area.left, top: r.top - area.top, width: r.width, height: r.height })
    }
    setBoxes(found)
  }, [field, layout, looks])

  // Esc cancela, Enter guarda (antes que el juego y que Configuración)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' && e.code !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      if (e.code === 'Escape') onCancel()
      else onDone()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel, onDone])

  /** Lugar actual de una parte: el guardado o, si nunca se movió, donde está ahora (su centro y escala 1) */
  const spotOf = (box: Box): HudSpot => {
    const area = field!.getBoundingClientRect()
    return layout[box.part] ?? { x: (box.left + box.width / 2) / area.width, y: (box.top + box.height / 2) / area.height, scale: 1 }
  }

  const set = (part: HudPart, spot: HudSpot) =>
    onChange({ ...layout, [part]: { x: round(clamp(spot.x, 0, 1)), y: round(clamp(spot.y, 0, 1)), scale: round(clamp(spot.scale, HUD_SCALE_MIN, HUD_SCALE_MAX)) } })

  const start = (box: Box, mode: 'move' | 'size') => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    setPicked(box.part)
    drag.current = { part: box.part, mode, startX: e.clientX, startY: e.clientY, spot: spotOf(box), box }
  }

  const startBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const area = field!.getBoundingClientRect()
    barDrag.current = { startX: e.clientX, startY: e.clientY, x: r.left - area.left, y: r.top - area.top }
  }

  const move = (e: React.PointerEvent) => {
    const b = barDrag.current
    if (b) {
      setBarAt({ x: b.x + e.clientX - b.startX, y: b.y + e.clientY - b.startY })
      return
    }
    const d = drag.current
    if (!d || !field) return
    const area = field.getBoundingClientRect()
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (d.mode === 'move') set(d.part, { ...d.spot, x: d.spot.x + dx / area.width, y: d.spot.y + dy / area.height })
    else {
      // La esquina se aleja del centro: la escala crece en la misma proporción
      const half = Math.hypot(d.box.width, d.box.height) / 2
      set(d.part, { ...d.spot, scale: d.spot.scale * ((half + (dx + dy) / Math.SQRT2) / half) })
    }
  }

  const end = () => {
    barDrag.current = null
    drag.current = null
  }

  const wheel = (box: Box) => (e: React.WheelEvent) => {
    const spot = spotOf(box)
    set(box.part, { ...spot, scale: spot.scale * (e.deltaY < 0 ? 1.05 : 1 / 1.05) })
  }

  return (
    <div className="hud-editor" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {boxes.map((box) => (
        <div
          key={box.part}
          className={`hud-editor-box ${box.part}${box.top < 24 ? ' top' : ''}${picked === box.part ? ' picked' : ''}`}
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          onPointerDown={start(box, 'move')}
          onWheel={wheel(box)}
        >
          <span className="hud-editor-label">
            {HUD_PARTS.find((p) => p.id === box.part)?.label} · {Math.round((layout[box.part]?.scale ?? 1) * 100)} %
          </span>
          <span className="hud-editor-handle" onPointerDown={start(box, 'size')} aria-hidden="true" />
        </div>
      ))}
      <div
        className="hud-editor-bar modal"
        style={barAt ? { left: barAt.x, top: barAt.y, bottom: 'auto', transform: 'none' } : undefined}
        onPointerDown={startBar}
        onPointerMove={move}
        onPointerUp={end}
      >
        <strong>Mover la interfaz</strong>
        <span>Arrastrá cada parte para moverla. Rueda del mouse o la esquina para el tamaño. Hacé clic en una para cambiar su aspecto.</span>
        {picked && <LookPanel part={picked} look={looks[picked] ?? {}} onChange={(look) => onLook({ ...looks, [picked]: look })} />}
        <div className="hud-editor-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              onChange({})
              onLook({})
            }}
          >
            Restablecer todo
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn primary" onClick={onDone}>Listo</button>
        </div>
      </div>
    </div>
  )
}

/** Aspecto de la parte elegida: fondo, borde, redondeo y relleno; el apilado en Armas y pasivas y la forma en el minimapa */
function LookPanel({ part, look, onChange }: { part: HudPart; look: HudLook; onChange: (look: HudLook) => void }) {
  const base = FACTORY[part]
  const set = (patch: HudLook) => onChange({ ...look, ...patch })
  const slider = (label: string, key: 'bgAlpha' | 'borderWidth' | 'radius' | 'pad', max: number, step: number, unit: string) => {
    const value = look[key] ?? base[key]
    return (
      <label className="hud-look-field">
        <span>{label}</span>
        <input type="range" min={0} max={max} step={step} value={value} onChange={(e) => set({ [key]: Number(e.target.value) })} />
        <b>{unit === '%' ? `${Math.round(value * 100)} %` : `${value} px`}</b>
      </label>
    )
  }
  const choice = <K extends 'stack' | 'shape'>(label: string, key: K, options: [NonNullable<HudLook[K]>, string][], fallback: NonNullable<HudLook[K]>) => (
    <div className="hud-look-field">
      <span>{label}</span>
      <div className="hud-look-choice">
        {options.map(([value, text]) => (
          <button key={value} type="button" className={`btn ghost${(look[key] ?? fallback) === value ? ' on' : ''}`} onClick={() => set({ [key]: value } as HudLook)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div className="hud-look" onPointerDown={(e) => e.stopPropagation()}>
      <strong>{HUD_PARTS.find((p) => p.id === part)?.label}</strong>
      <div className="hud-look-grid">
        <label className="hud-look-field">
          <span>Fondo</span>
          <input type="color" value={look.bg ?? base.bg} onChange={(e) => set({ bg: e.target.value })} />
        </label>
        {slider('Opacidad', 'bgAlpha', 1, 0.05, '%')}
        <label className="hud-look-field">
          <span>Borde</span>
          <input type="color" value={look.border ?? base.border} onChange={(e) => set({ border: e.target.value })} />
        </label>
        {slider('Grosor', 'borderWidth', HUD_BORDER_MAX, 1, 'px')}
        {slider('Redondeo', 'radius', HUD_RADIUS_MAX, 1, 'px')}
        {slider('Relleno', 'pad', HUD_PAD_MAX, 1, 'px')}
        {part === 'armas' && choice('Apilado', 'stack', [['filas', 'Filas'], ['columnas', 'Columnas']], 'filas')}
        {part === 'minimapa' && choice('Forma', 'shape', [['redondo', 'Redondo'], ['cuadrado', 'Cuadrado']], 'redondo')}
      </div>
      <button type="button" className="btn ghost" onClick={() => onChange({})}>Restablecer aspecto</button>
    </div>
  )
}
