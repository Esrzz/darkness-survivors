interface Props {
  onClose: () => void
  onPassword: () => void
}

/** Configuración de la cuenta. Por ahora solo la contraseña; acá van a ir las opciones del juego. */
export default function SettingsModal({ onClose, onPassword }: Props) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="settings-title">Configuración</h2>
        <button type="button" className="btn" onClick={onPassword}>Cambiar contraseña</button>
        <button type="button" className="link" onClick={onClose}>Cerrar</button>
      </div>
    </div>
  )
}
