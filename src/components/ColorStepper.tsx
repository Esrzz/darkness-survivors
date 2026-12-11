import { COLORS } from '../lib/color'

interface Props {
  color: string
  onChange: (colorId: string) => void
}

/** Control de color anterior/siguiente, compartido por la elección de personaje y Configuración. */
export default function ColorStepper({ color, onChange }: Props) {
  const index = Math.max(0, COLORS.findIndex((item) => item.id === color))
  const selected = COLORS[index]
  const move = (step: number) => onChange(COLORS[(index + step + COLORS.length) % COLORS.length].id)

  return (
    <div className="color-stepper" role="group" aria-label="Color del personaje">
      <button type="button" className="color-arrow" aria-label="Color anterior" onClick={() => move(-1)}>‹</button>
      <button type="button" className="color-current" aria-label={`Color actual: ${selected.label}. Cambiar al siguiente`} onClick={() => move(1)} aria-live="polite">
        <span className="color-current-swatch" style={{ backgroundColor: selected.swatch }} />
        <span>{selected.label}</span>
      </button>
      <button type="button" className="color-arrow" aria-label="Color siguiente" onClick={() => move(1)}>›</button>
    </div>
  )
}
