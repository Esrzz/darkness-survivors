import { useState } from 'react'
import { press } from '../lib/gamepad'
import { getSettings } from '../lib/settingsStore'

interface Props {
  /** El mapa y las estadísticas están abiertos: su botón los cierra */
  board: boolean
  /** Jugando en red: mensajes y marcar */
  net: boolean
  marking: boolean
  onMark: () => void
}

const Icon = ({ d }: { d: string }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
)

/** Botones para jugar con el dedo: lo que en la computadora se hace con el teclado. */
export default function TouchControls({ board, net, marking, onMark }: Props) {
  const [open, setOpen] = useState(false)
  const say = (action: 'msgHelp' | 'msgCome' | 'msgCare') => {
    press(getSettings().keys[action])
    setOpen(false)
  }
  return (
    <div className={`touch-controls${board ? ' board' : ''}`}>
      {!board && (
        <button type="button" tabIndex={-1} aria-label="Pausa" onClick={() => press('Escape')}>
          <Icon d="M8 5v14M16 5v14" />
        </button>
      )}
      <button type="button" tabIndex={-1} aria-label={board ? 'Cerrar el mapa' : 'Mapa y estadísticas'} onClick={() => press(getSettings().keys.board)}>
        <Icon d={board ? 'M6 6l12 12M18 6L6 18' : 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14'} />
      </button>
      {net && !board && (
        <>
          <button type="button" tabIndex={-1} aria-label="Marcar en el mapa" aria-pressed={marking} className={marking ? 'on' : ''} onClick={onMark}>
            <Icon d="M5 21V4h12l-2.5 4L17 12H5" />
          </button>
          <button type="button" tabIndex={-1} aria-label="Mensajes" aria-expanded={open} className={open ? 'on' : ''} onClick={() => setOpen(!open)}>
            <Icon d="M4 5h16v11H10l-5 4v-4H4z" />
          </button>
          {open && (
            <div className="touch-says">
              <button type="button" tabIndex={-1} onClick={() => say('msgHelp')}>¡Ayuda!</button>
              <button type="button" tabIndex={-1} onClick={() => say('msgCome')}>¡Vení!</button>
              <button type="button" tabIndex={-1} onClick={() => say('msgCare')}>¡Cuidado!</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
