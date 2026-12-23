import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HUD_NUMBERS, HUD_PARTS, HUD_SCALE_MAX, HUD_SCALE_MIN, MAP_ZOOMS, type HudLayout, type HudLook, type HudLooks, type HudPart, type HudSpot } from '../lib/settings'
import { updateSettings, useSettings } from '../lib/settingsStore'
import { useSmall, useTouch } from '../lib/touch'

interface Props {
  /** El campo de juego: las partes del HUD se buscan adentro por `data-hud` */
  field: HTMLElement | null
  layout: HudLayout
  /** Cada cambio mientras se arrastra (el HUD real se mueve en vivo) */
  onChange: (layout: HudLayout) => void
  /** Aspecto de cada parte y su cambio, también en vivo */
  looks: HudLooks
  onLook: (looks: HudLooks) => void
  /** Muestra los casilleros llenos (nueve armas y ocho pasivas), para ver cómo quedan */
  full: boolean
  onFull: (on: boolean) => void
  /** En red los casilleros van en los marcos del grupo */
  net: boolean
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
/** Dónde va el cartel con el nombre de cada parte (para que no se pisen) */
type LabelAt = { side: 'above' | 'below' | 'inside'; right: boolean }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const round = (v: number) => Math.round(v * 10000) / 10000
/** A esta distancia (px) una parte se acomoda sola al centro de la pantalla o al borde de otra */
const SNAP = 7
const UNDO_MAX = 60
/** Con el dedo: cuánto se acomoda sola, cuánto corre cada toque de flecha (px) y cuánto cambia el tamaño cada toque de − y + */
const TOUCH_SNAP = 10
const TOUCH_STEP = 2
const TOUCH_SCALE = 0.05

/** Lo que se ve de fábrica en cada parte, para que los controles empiecen desde ahí */
const FACTORY: Record<HudPart, HudLook> = {
  armas: { bg: '#0c0908', bgAlpha: 0.78, border: '#6b5536', borderWidth: 1, radius: 0, pad: 5, slot: 46, gap: 4, groupGap: 4 },
  experiencia: { bg: '#1b1a22', bgAlpha: 1, border: '#2d3a6b', borderWidth: 1, radius: 0, pad: 0, width: 1, height: 20 },
  minimapa: { bg: '#000000', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  reloj: { bg: '#0c0908', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  fps: { bg: '#0c0908', bgAlpha: 0, border: '#6b5536', borderWidth: 0, radius: 0, pad: 0 },
  grupo: { bg: '#0e0b0a', bgAlpha: 0.85, border: '#6b5536', borderWidth: 1, radius: 0, pad: 3, slot: 22, gap: 2, groupGap: 2 },
  jefe: { bg: '#120a0a', bgAlpha: 1, border: '#8a6a2a', borderWidth: 1, radius: 0, pad: 2, width: 0.3, height: 20 },
}

/**
 * Mover la interfaz: un recuadro sobre cada parte del HUD. Arrastrar el recuadro la mueve (se acomoda sola al centro y a los
 * bordes de las demás; con Alt, no); la rueda del mouse o la esquina la agrandan o achican, y las flechas la corren de a un
 * píxel. El panel cambia cómo se ve la elegida. Todo se ve en vivo; Listo guarda.
 * Con el dedo: elegida una parte, se mueve arrastrando en cualquier lugar (así el dedo no la tapa) y con dos dedos cambia el
 * tamaño; la barra es chica y se corre a la mitad de la pantalla donde no está la parte.
 */
export default function HudEditor({ field, layout, onChange, looks, onLook, full, onFull, net, onDone, onCancel }: Props) {
  const [boxes, setBoxes] = useState<Box[]>([])
  const [labels, setLabels] = useState<Partial<Record<HudPart, LabelAt>>>({})
  /** Parte elegida para cambiarla en el panel */
  const [picked, setPicked] = useState<HudPart | null>(null)
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({})
  // El propio panel también se arrastra (para ver qué queda debajo); no se guarda
  const [barAt, setBarAt] = useState<{ x: number; y: number } | null>(null)
  const barDrag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null)
  const drag = useRef<{ part: HudPart; mode: 'move' | 'size'; startX: number; startY: number; spot: HudSpot; box: Box; moved?: boolean } | null>(null)
  const finger = useTouch()
  const compact = useSmall() || finger
  /** Con el dedo: la barra va arriba si la parte está abajo; se abren todos los ajustes con «Más»; y se esconde al arrastrar */
  const [barTop, setBarTop] = useState(false)
  const [more, setMore] = useState(false)
  const [dragging, setDragging] = useState(false)
  /** Dedos apoyados, y el pellizco: distancia y tamaño al empezar */
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ part: HudPart; from: number; spot: HudSpot } | null>(null)
  const apart = () => {
    const [a, b] = [...fingers.current.values()]
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))
  }
  const [undo, setUndo] = useState<{ layout: HudLayout; looks: HudLooks }[]>([])
  const undoAt = useRef(0)

  /** Se anota antes de cambiar, para Deshacer; los cambios seguidos (mover una barra, la rueda) cuentan como uno */
  const mark = (force = false) => {
    const now = performance.now()
    if (force || now - undoAt.current > 600) setUndo((list) => [...list, { layout, looks }].slice(-UNDO_MAX))
    undoAt.current = now
  }
  const back = () => {
    const last = undo[undo.length - 1]
    if (!last) return
    setUndo(undo.slice(0, -1))
    undoAt.current = 0
    onChange(last.layout)
    onLook(last.looks)
  }

  // Recuadros: se miden sobre las partes reales cada vez que cambia el diseño o el tamaño de la ventana
  const [size, setSize] = useState(0)
  useEffect(() => {
    const again = () => setSize((n) => n + 1)
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
  }, [])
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
    // Carteles: arriba, abajo o adentro del recuadro, donde no pisen a otro cartel
    const placed: { l: number; t: number; r: number; b: number }[] = []
    const next: Partial<Record<HudPart, LabelAt>> = {}
    for (const box of found) {
      const text = `${HUD_PARTS.find((p) => p.id === box.part)!.label}${compact ? '' : ' · 100 %'}`
      const width = text.length * 8.5 + 12
      const height = 24
      const rects = (['above', 'below', 'inside'] as const).flatMap((side) =>
        [false, true].map((right) => {
          const l = right ? box.left + box.width - width : box.left
          const t = side === 'above' ? box.top - height : side === 'below' ? box.top + box.height : box.top
          return { side, right, l, t, r: l + width, b: t + height }
        }),
      )
      const free = rects.find((q) => q.l >= 0 && q.r <= area.width && q.t >= 0 && q.b <= area.height && !placed.some((p) => q.l < p.r && q.r > p.l && q.t < p.b && q.b > p.t)) ?? rects[4]
      placed.push(free)
      next[box.part] = { side: free.side, right: free.right }
    }
    setLabels(next)
  }, [field, layout, looks, full, size, compact])

  /** Lugar actual de una parte: el guardado o, si nunca se movió, donde está ahora (su centro y escala 1) */
  const spotOf = (box: Box): HudSpot => {
    const area = field!.getBoundingClientRect()
    return layout[box.part] ?? { x: (box.left + box.width / 2) / area.width, y: (box.top + box.height / 2) / area.height, scale: 1 }
  }

  const set = (part: HudPart, spot: HudSpot) =>
    onChange({ ...layout, [part]: { x: round(clamp(spot.x, 0, 1)), y: round(clamp(spot.y, 0, 1)), scale: round(clamp(spot.scale, HUD_SCALE_MIN, HUD_SCALE_MAX)) } })

  const boxOf = (part: HudPart) => boxes.find((b) => b.part === part)
  const nudge = (dx: number, dy: number) => {
    const box = picked && boxOf(picked)
    if (!box || !field) return
    mark()
    const area = field.getBoundingClientRect()
    const spot = spotOf(box)
    set(box.part, { ...spot, x: spot.x + dx / area.width, y: spot.y + dy / area.height })
  }

  // Esc cancela, Enter guarda, las flechas corren la parte elegida y Ctrl + Z deshace (antes que el juego y que Configuración)
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => undefined)
  keysRef.current = (e) => {
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code]
    const undoing = e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)
    const typing = e.target instanceof HTMLInputElement
    // Con el foco en un botón, Enter lo aprieta
    if (e.code === 'Enter' && e.target instanceof HTMLButtonElement) return e.stopPropagation()
    if (e.code !== 'Escape' && e.code !== 'Enter' && !undoing && !(arrow && picked && !typing)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.code === 'Escape') onCancel()
    else if (undoing) back()
    else if (arrow) nudge(arrow[0] * (e.shiftKey ? 10 : 1), arrow[1] * (e.shiftKey ? 10 : 1))
    else onDone()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keysRef.current(e)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /** Elige una parte y corre la barra a la otra mitad de la pantalla */
  const pick = (part: HudPart | null) => {
    setPicked(part)
    const box = part && boxOf(part)
    if (box && field) setBarTop(box.top + box.height / 2 > field.clientHeight / 2)
  }
  const step = (by: number) => {
    const listed = HUD_PARTS.filter((p) => boxOf(p.id))
    const at = listed.findIndex((p) => p.id === picked)
    pick(listed[(at + by + listed.length) % listed.length]?.id ?? null)
  }
  const resize = (by: number) => {
    const box = picked && boxOf(picked)
    if (!box) return
    mark()
    const spot = spotOf(box)
    set(box.part, { ...spot, scale: Math.round((spot.scale + by) / TOUCH_SCALE) * TOUCH_SCALE })
  }
  /** Antes que los recuadros: anota el dedo y, con dos, empieza el pellizco */
  const touchDown = (e: React.PointerEvent) => {
    if (!compact || (e.target as Element).closest('.hud-editor-bar')) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const box = picked && boxOf(picked)
    if (fingers.current.size !== 2 || !box) return
    e.stopPropagation()
    drag.current = null
    setGuides({})
    mark(true)
    pinch.current = { part: box.part, from: apart(), spot: spotOf(box) }
  }
  /** Afuera de los recuadros, arrastrar mueve la parte elegida */
  const touchBack = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = picked && boxOf(picked)
    if (compact && box && e.target === e.currentTarget) start(box, 'move')(e)
  }

  const start = (box: Box, mode: 'move' | 'size') => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    ;(document.activeElement as HTMLElement | null)?.blur()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    if (box.part !== picked) setPicked(box.part)
    setDragging(true)
    drag.current = { part: box.part, mode, startX: e.clientX, startY: e.clientY, spot: spotOf(box), box }
  }

  const startBar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (compact || (e.target as Element).closest('button, input, label')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    const area = field!.getBoundingClientRect()
    barDrag.current = { startX: e.clientX, startY: e.clientY, x: r.left - area.left, y: r.top - area.top }
  }

  /** Corrimiento para que alguno de los bordes o el centro de la parte caiga justo en una de las líneas */
  const snapTo = (edges: number[], lines: number[]): { by: number; line?: number } => {
    let best: { by: number; line?: number } = { by: 0 }
    let near = compact ? TOUCH_SNAP : SNAP
    for (const edge of edges)
      for (const line of lines)
        if (Math.abs(line - edge) < near) {
          near = Math.abs(line - edge)
          best = { by: line - edge, line }
        }
    return best
  }

  const move = (e: React.PointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current) {
      if (fingers.current.size === 2) set(pinch.current.part, { ...pinch.current.spot, scale: pinch.current.spot.scale * (apart() / pinch.current.from) })
      return
    }
    const b = barDrag.current
    if (b) {
      setBarAt({ x: b.x + e.clientX - b.startX, y: b.y + e.clientY - b.startY })
      return
    }
    const d = drag.current
    if (!d || !field) return
    const area = field.getBoundingClientRect()
    let dx = e.clientX - d.startX
    let dy = e.clientY - d.startY
    if (!dx && !dy) return
    // Un arrastre entero se deshace de una vez
    if (!d.moved) {
      d.moved = true
      mark(true)
    }
    if (d.mode === 'move') {
      const others = boxes.filter((x) => x.part !== d.part)
      const { left, top, width, height } = d.box
      const sx = e.altKey ? { by: 0 } : snapTo([left + dx, left + dx + width / 2, left + dx + width], [area.width / 2, ...others.flatMap((o) => [o.left, o.left + o.width])])
      const sy = e.altKey ? { by: 0 } : snapTo([top + dy, top + dy + height / 2, top + dy + height], [area.height / 2, ...others.flatMap((o) => [o.top, o.top + o.height])])
      dx += sx.by
      dy += sy.by
      setGuides({ x: (sx as { line?: number }).line, y: (sy as { line?: number }).line })
      // Con el dedo no se puede ir afuera de la pantalla
      if (compact) {
        if (width <= area.width) dx = clamp(dx, -left, area.width - left - width)
        if (height <= area.height) dy = clamp(dy, -top, area.height - top - height)
      }
      set(d.part, { ...d.spot, x: d.spot.x + dx / area.width, y: d.spot.y + dy / area.height })
    } else {
      // La esquina se aleja del centro: la escala crece en la misma proporción
      const half = Math.hypot(d.box.width, d.box.height) / 2
      set(d.part, { ...d.spot, scale: d.spot.scale * ((half + (dx + dy) / Math.SQRT2) / half) })
    }
  }

  const end = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId)
    // Al soltar un pellizco, el dedo que queda no mueve nada
    if (pinch.current && fingers.current.size < 2) pinch.current = null
    if (dragging && compact && !fingers.current.size) pick(picked)
    setDragging(false)
    barDrag.current = null
    drag.current = null
    undoAt.current = 0
    setGuides({})
  }

  const wheel = (box: Box) => (e: React.WheelEvent) => {
    const spot = spotOf(box)
    mark()
    set(box.part, { ...spot, scale: spot.scale * (e.deltaY < 0 ? 1.05 : 1 / 1.05) })
  }

  const pickedBox = picked ? boxOf(picked) : undefined
  const listed = HUD_PARTS.filter((p) => boxes.some((b) => b.part === p.id))
  return (
    <div className={`hud-editor${compact ? ' compact' : ''}${dragging ? ' dragging' : ''}`} onPointerDownCapture={touchDown} onPointerDown={touchBack} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {guides.x !== undefined && <i className="hud-editor-guide x" style={{ left: guides.x }} />}
      {guides.y !== undefined && <i className="hud-editor-guide y" style={{ top: guides.y }} />}
      {boxes.map((box) => {
        const at = labels[box.part]
        return (
          <div
            key={box.part}
            className={`hud-editor-box ${box.part}${at?.side === 'below' ? ' top' : ''}${picked === box.part ? ' picked' : ''}${looks[box.part]?.hidden ? ' ghost' : ''}`}
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
            onPointerDown={start(box, 'move')}
            onWheel={wheel(box)}
          >
            <span className={`hud-editor-label${at?.side === 'inside' ? ' inside' : ''}`} style={at?.right ? { left: 'auto', right: 0 } : undefined}>
              {HUD_PARTS.find((p) => p.id === box.part)?.label}{(!compact || looks[box.part]?.hidden) && ` · ${looks[box.part]?.hidden ? 'oculta' : `${Math.round((layout[box.part]?.scale ?? 1) * 100)} %`}`}
            </span>
            <span className="hud-editor-handle" onPointerDown={start(box, 'size')} aria-hidden="true" />
          </div>
        )
      })}
      <div
        className={`hud-editor-bar modal${compact && barTop ? ' up' : ''}${more ? ' more' : ''}`}
        style={barAt ? { left: barAt.x, top: barAt.y, bottom: 'auto', transform: 'none' } : undefined}
        onPointerDown={startBar}
        onPointerMove={(e) => (e.stopPropagation(), move(e))}
        onPointerUp={(e) => (e.stopPropagation(), end(e))}
      >
        {compact && !picked && <span className="hud-editor-hint">Tocá una parte y arrastrá en cualquier lugar para moverla. Con dos dedos cambiás el tamaño.</span>}
        {compact && picked && pickedBox && (
          <div className="hud-editor-tools">
            <span className="hud-editor-which">
              <button type="button" className="btn small" aria-label="Parte anterior" onClick={() => step(-1)}>‹</button>
              <b>{HUD_PARTS.find((p) => p.id === picked)?.label}</b>
              <button type="button" className="btn small" aria-label="Parte siguiente" onClick={() => step(1)}>›</button>
            </span>
            <span className="hud-editor-size">
              <button type="button" className="btn small" aria-label="Más chica" onClick={() => resize(-TOUCH_SCALE)}>−</button>
              <b>{Math.round(spotOf(pickedBox).scale * 100)} %</b>
              <button type="button" className="btn small" aria-label="Más grande" onClick={() => resize(TOUCH_SCALE)}>+</button>
            </span>
            <span className="hud-editor-nudge">
              {([['←', 'a la izquierda', -1, 0], ['↑', 'arriba', 0, -1], ['↓', 'abajo', 0, 1], ['→', 'a la derecha', 1, 0]] as const).map(([arrow, where, x, y]) => (
                <button key={arrow} type="button" className="btn small" aria-label={`Correr ${where}`} onClick={() => nudge(x * TOUCH_STEP, y * TOUCH_STEP)}>{arrow}</button>
              ))}
            </span>
            <span className="hud-editor-more">
              <button type="button" className="btn small" onClick={() => (mark(true), onLook({ ...looks, [picked]: { ...looks[picked], hidden: !looks[picked]?.hidden } }))}>{looks[picked]?.hidden ? 'Mostrar' : 'Ocultar'}</button>
              <button type="button" className="btn small" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Menos' : 'Más'}</button>
            </span>
          </div>
        )}
        {!compact && <strong>Mover la interfaz</strong>}
        {!compact && <span>Arrastrá una parte para moverla y usá la rueda o la esquina para el tamaño. Las flechas la corren de a un píxel. Elegí una para cambiarla:</span>}
        {!compact && <div className="hud-editor-chips" role="group" aria-label="Partes de la interfaz">
          {listed.map((p) => (
            <button key={p.id} type="button" className={`st-choice${picked === p.id ? ' on' : ''}${looks[p.id]?.hidden ? ' off' : ''}`} aria-pressed={picked === p.id} onClick={() => setPicked(picked === p.id ? null : p.id)}>
              {p.label}
            </button>
          ))}
        </div>}
        {picked && pickedBox && (!compact || more) && (
          <LookPanel
            part={picked}
            look={looks[picked] ?? {}}
            spot={spotOf(pickedBox)}
            full={full}
            net={net}
            onFull={onFull}
            onSpot={(spot) => (mark(), set(picked, spot))}
            onChange={(look) => (mark(), onLook({ ...looks, [picked]: look }))}
            onReset={() => {
              mark(true)
              const { [picked]: _spot, ...rest } = layout
              onChange(rest)
              onLook({ ...looks, [picked]: {} })
            }}
          />
        )}
        <div className="hud-editor-actions">
          <button type="button" className="btn ghost" disabled={!undo.length} onClick={back}>Deshacer</button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              mark(true)
              onChange({})
              onLook({})
            }}
          >
            {compact ? 'Restablecer' : 'Restablecer todo'}
          </button>
          <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn primary" onClick={onDone}>Listo</button>
        </div>
      </div>
    </div>
  )
}

interface PanelProps {
  part: HudPart
  look: HudLook
  spot: HudSpot
  full: boolean
  net: boolean
  onFull: (on: boolean) => void
  onSpot: (spot: HudSpot) => void
  onChange: (look: HudLook) => void
  onReset: () => void
}

type NumberKey = keyof typeof HUD_NUMBERS
type SwitchKey = 'hidden' | 'empty' | 'level' | 'pips' | 'wait' | 'text' | 'next' | 'coins' | 'speed'
type WordKey = 'stack' | 'shape' | 'side' | 'order' | 'only' | 'flow'

/** Todo lo que se puede cambiar de la parte elegida */
function LookPanel({ part, look, spot, full, net, onFull, onSpot, onChange, onReset }: PanelProps) {
  const base = FACTORY[part]
  const { mapZoom } = useSettings().other
  const set = (patch: HudLook) => onChange({ ...look, ...patch })
  const range = (label: string, value: number, min: number, max: number, step: number, show: string, change: (v: number) => void) => (
    <label className="hud-look-field">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(Number(e.target.value))} />
      <b>{show}</b>
    </label>
  )
  const slider = (label: string, key: NumberKey, step: number, unit: '%' | 'px') => {
    const value = look[key] ?? base[key] ?? HUD_NUMBERS[key][1]
    return range(label, value, HUD_NUMBERS[key][0], HUD_NUMBERS[key][1], step, unit === '%' ? `${Math.round(value * 100)} %` : `${value} px`, (v) => set({ [key]: v }))
  }
  const buttons = (label: string, options: [string, boolean, () => void][]) => (
    <div className="hud-look-field">
      <span>{label}</span>
      <div className="hud-look-choice" role="group" aria-label={label}>
        {options.map(([text, on, act]) => (
          <button key={text} type="button" className={`st-choice${on ? ' on' : ''}`} aria-pressed={on} onClick={act}>{text}</button>
        ))}
      </div>
    </div>
  )
  const choice = <K extends WordKey>(label: string, key: K, options: [NonNullable<HudLook[K]>, string][], fallback: NonNullable<HudLook[K]>) =>
    buttons(label, options.map(([value, text]) => [text, (look[key] ?? fallback) === value, () => set({ [key]: value } as HudLook)]))
  const toggle = (label: string, key: SwitchKey, fallback = true) =>
    buttons(label, [['Sí', look[key] ?? fallback, () => set({ [key]: true })], ['No', !(look[key] ?? fallback), () => set({ [key]: false })]])
  const slots = part === 'armas' || (part === 'grupo' && net)
  const lines = look.stack === 'columnas' ? 'columna' : 'fila'
  return (
    <div className="hud-look" onPointerDown={(e) => e.stopPropagation()}>
      <h4>Lugar y tamaño</h4>
      <div className="hud-look-grid">
        {buttons('Mostrar', [['Sí', !look.hidden, () => set({ hidden: false })], ['No', !!look.hidden, () => set({ hidden: true })]])}
        {buttons('Centrar', [['A lo ancho', false, () => onSpot({ ...spot, x: 0.5 })], ['A lo alto', false, () => onSpot({ ...spot, y: 0.5 })]])}
        {range('Tamaño', spot.scale, HUD_SCALE_MIN, HUD_SCALE_MAX, 0.05, `${Math.round(spot.scale * 100)} %`, (scale) => onSpot({ ...spot, scale }))}
        {slider('Opacidad', 'alpha', 0.05, '%')}
      </div>

      {slots && (
        <>
          <h4>Casilleros</h4>
          <div className="hud-look-grid">
            {choice('Armado', 'stack', [['filas', 'Filas'], ['columnas', 'Columnas']], 'filas')}
            <label className="hud-look-field">
              <span>Por {lines}</span>
              <input type="range" min={0} max={HUD_NUMBERS.perLine[1]} step={1} value={look.perLine ?? 0} onChange={(e) => {
                const { perLine: _old, ...rest } = look
                const value = Number(e.target.value)
                onChange(value ? { ...rest, perLine: value } : rest)
              }} />
              <b>{look.perLine ?? (part === 'armas' ? 'Todos' : 'Auto')}</b>
            </label>
            {choice('Pasivas', 'side', [['abajo', 'Debajo'], ['lado', 'Al lado']], look.stack === 'columnas' ? 'lado' : 'abajo')}
            {choice('Primero', 'order', [['armas', 'Armas'], ['pasivas', 'Pasivas']], 'armas')}
            {choice('Mostrar', 'only', [['ambas', 'Las dos'], ['armas', 'Armas'], ['pasivas', 'Pasivas']], 'ambas')}
            {part === 'armas' && toggle('Vacíos', 'empty')}
            {slider('Casillero', 'slot', 1, 'px')}
            {slider('Separación', 'gap', 1, 'px')}
            {slider('Entre grupos', 'groupGap', 1, 'px')}
            {toggle('Nivel', 'level')}
            {part === 'armas' && toggle('Puntitos', 'pips')}
            {toggle('Espera', 'wait')}
            {part === 'armas' && buttons('Ver llenos', [['Sí', full, () => onFull(true)], ['No', !full, () => onFull(false)]])}
          </div>
        </>
      )}

      {(part === 'experiencia' || part === 'jefe') && (
        <>
          <h4>Barra</h4>
          <div className="hud-look-grid">
            {slider('Ancho', 'width', 0.01, '%')}
            {slider('Alto', 'height', 1, 'px')}
            {toggle(part === 'jefe' ? 'Nombre' : 'Nivel', 'text')}
          </div>
        </>
      )}
      {part === 'reloj' && (
        <>
          <h4>Qué muestra</h4>
          <div className="hud-look-grid">
            {toggle('Jefe y oleada', 'next')}
            {toggle('Monedas', 'coins')}
            {toggle('Velocidad', 'speed')}
          </div>
        </>
      )}
      {part === 'minimapa' && (
        <>
          <h4>Mapa</h4>
          <div className="hud-look-grid">
            {choice('Forma', 'shape', [['redondo', 'Redondo'], ['cuadrado', 'Cuadrado']], 'redondo')}
            {buttons('Acercar', MAP_ZOOMS.map((z) => [z.label, mapZoom === z.id, () => updateSettings((s) => void (s.other.mapZoom = z.id))]))}
          </div>
        </>
      )}
      {part === 'grupo' && (
        <>
          <h4>Marcos</h4>
          <div className="hud-look-grid">{choice('Acomodar', 'flow', [['columna', 'Uno abajo del otro'], ['fila', 'Uno al lado del otro']], 'columna')}</div>
        </>
      )}

      <h4>Fondo y borde</h4>
      <div className="hud-look-grid">
        <label className="hud-look-field">
          <span>Fondo</span>
          <input type="color" value={look.bg ?? base.bg} onChange={(e) => set({ bg: e.target.value })} />
        </label>
        {slider('Opacidad', 'bgAlpha', 0.05, '%')}
        <label className="hud-look-field">
          <span>Borde</span>
          <input type="color" value={look.border ?? base.border} onChange={(e) => set({ border: e.target.value })} />
        </label>
        {slider('Grosor', 'borderWidth', 1, 'px')}
        {slider('Redondeo', 'radius', 1, 'px')}
        {slider('Relleno', 'pad', 1, 'px')}
      </div>
      <button type="button" className="btn ghost" onClick={onReset}>Restablecer esta parte</button>
    </div>
  )
}
