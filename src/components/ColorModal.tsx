import { useEffect, useRef, useState } from 'react'
import { FRAME_HEIGHT, FRAME_WIDTH, loadPlayerSheet } from '../game/sprite'
import { COLORS } from '../lib/color'

interface Props {
  current: string | null
  onConfirm: (colorId: string) => void
  /** Sin esto no se puede cerrar: es la primera elección */
  onCancel?: () => void
}

/** Elegir el color de la capa y la bufanda, con vista previa del personaje. */
export default function ColorModal({ current, onConfirm, onCancel }: Props) {
  const [color, setColor] = useState(current ?? COLORS[0].id)
  const preview = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let off = false
    loadPlayerSheet(color).then((sheet) => {
      const ctx = preview.current?.getContext('2d')
      if (off || !ctx) return
      ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      ctx.drawImage(sheet, 0, 0, FRAME_WIDTH, FRAME_HEIGHT, 0, 0, FRAME_WIDTH, FRAME_HEIGHT)
    })
    return () => {
      off = true
    }
  }, [color])

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal color-modal" role="dialog" aria-modal="true" aria-labelledby="color-title">
        <h2 id="color-title">Elegí tu color</h2>
        <canvas ref={preview} className="color-preview" width={FRAME_WIDTH} height={FRAME_HEIGHT} />
        <div className="color-options" role="radiogroup" aria-labelledby="color-title">
          {COLORS.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={c.id === color} aria-label={c.label} title={c.label} className="color-option" style={{ background: c.swatch }} onClick={() => setColor(c.id)} />
          ))}
        </div>
        <button type="button" className="btn primary" onClick={() => onConfirm(color)}>Confirmar</button>
        {onCancel && <button type="button" className="link" onClick={onCancel}>Cancelar</button>}
      </div>
    </div>
  )
}
