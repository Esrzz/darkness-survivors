import { useEffect, useRef, useState } from 'react'
import { FRAME_HEIGHT, FRAME_WIDTH, PREVIEW_WIDTH, loadPlayerSheet } from '../game/sprite'
import { COLORS } from '../lib/color'
import ColorStepper from './ColorStepper'

interface Props {
  current: string | null
  character: string
  onConfirm: (colorId: string) => void
  onCancel?: () => void
}

/** Cambia la variante de color (ya pintada) del personaje elegido. */
export default function ColorModal({ current, character, onConfirm, onCancel }: Props) {
  const [color, setColor] = useState(current ?? COLORS[0].id)
  const preview = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    loadPlayerSheet(character, color).then((sheet) => {
      const ctx = preview.current?.getContext('2d')
      if (!ctx || cancelled) return
      ctx.clearRect(0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(sheet, 0, 0, FRAME_WIDTH, FRAME_HEIGHT, 0, 0, PREVIEW_WIDTH, FRAME_HEIGHT)
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [character, color])

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onCancel?.()}>
      <section className="modal color-modal" role="dialog" aria-modal="true" aria-labelledby="color-title">
        <h2 id="color-title">Elegí tu color</h2>
        <canvas ref={preview} className="color-preview" width={PREVIEW_WIDTH} height={FRAME_HEIGHT} aria-hidden="true" />
        <ColorStepper color={color} onChange={setColor} />
        <div className="modal-actions">
          {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Volver</button>}
          <button type="button" className="btn primary" onClick={() => onConfirm(color)}>Confirmar</button>
        </div>
      </section>
    </div>
  )
}
