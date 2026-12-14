import { COLORS } from '../lib/color'

interface Props {
  color: string
  onChange: (colorId: string) => void
  /** Colores que se pueden elegir (los desbloqueados); si no se pasa, todos */
  options?: string[]
}

/** Control de color anterior/siguiente, compartido por la elección de personaje y Configuración. */
export default function ColorStepper({ color, onChange, options }: Props) {
  const list = options?.length ? COLORS.filter((c) => options.includes(c.id)) : COLORS
  const index = Math.max(0, list.findIndex((item) => item.id === color))
  const selected = list[index]
  const move = (step: number) => onChange(list[(index + step + list.length) % list.length].id)
  const single = list.length < 2

  return (
    <div className="color-stepper" role="group" aria-label="Color del personaje">
      <button type="button" className="color-arrow" aria-label="Color anterior" disabled={single} onClick={() => move(-1)}>‹</button>
      <button type="button" className="color-current" aria-label={`Color actual: ${selected.label}. Cambiar al siguiente`} disabled={single} onClick={() => move(1)} aria-live="polite">
        <span className="color-current-swatch" style={{ backgroundColor: selected.swatch }} />
        <span>{selected.label}</span>
      </button>
      <button type="button" className="color-arrow" aria-label="Color siguiente" disabled={single} onClick={() => move(1)}>›</button>
      {!single && (
        <div className="color-dots" aria-hidden="true">
          {list.map((item, i) => (
            <button key={item.id} type="button" tabIndex={-1} className={`color-dot${i === index ? ' on' : ''}`} style={{ backgroundColor: item.swatch }} onClick={() => onChange(item.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
