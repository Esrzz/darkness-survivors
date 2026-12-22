import { useDialog } from '../lib/dialog'

interface Props {
  /** En red la partida puede seguir con el menú abierto */
  net: boolean
  onResume: () => void
  onSettings: () => void
  onGuide: () => void
  onQuit: () => void
}

/** Menú de pausa (Esc en la partida, o al perder el foco jugando solo). Esc otra vez sigue la partida. */
export default function PauseModal({ net, onResume, onSettings, onGuide, onQuit }: Props) {
  const ref = useDialog()
  return (
    <div ref={ref} className="modal-backdrop game-pause-backdrop" role="presentation">
      <div className="modal game-pause-modal" role="dialog" aria-modal="true" aria-labelledby="game-pause-title">
        <h2 id="game-pause-title">{net ? 'Menú' : 'Pausa'}</h2>
        <button type="button" className="btn primary" autoFocus onClick={onResume}>Seguir jugando</button>
        <button type="button" className="btn" onClick={onSettings}>Configuración</button>
        <button type="button" className="btn" onClick={onGuide}>Cómo se juega</button>
        <button type="button" className="btn danger" onClick={onQuit}>Salir de la partida</button>
      </div>
    </div>
  )
}
