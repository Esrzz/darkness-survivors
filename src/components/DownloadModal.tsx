import { useEffect } from 'react'
import { useDialog } from '../lib/dialog'
import { INSTALLER } from '../lib/desktop'
import { DISCORD_APP } from '../../shared/discord'

/** Descargar la aplicación de Windows */
export default function DownloadModal({ onClose }: { onClose: () => void }) {
  const dialog = useDialog()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal install-modal" role="dialog" aria-modal="true" aria-labelledby="download-title">
        <img src="/icono-192.png" alt="" draggable={false} />
        <h2 id="download-title">Darkness Survivors para Windows</h2>
        <ul>
          <li>Se abre en su propia ventana, con su ícono.</li>
          {DISCORD_APP && <li>En Discord aparece que estás jugando.</li>}
          <li>Te avisa cuando hay una versión nueva.</li>
          <li>Entrás con tu misma cuenta.</li>
        </ul>
        <p className="st-hint">Si Windows avisa que no conoce el programa, tocá <b>Más información</b> y después <b>Ejecutar de todas formas</b>.</p>
        <div className="install-buttons">
          <button type="button" className="btn" onClick={onClose}>Volver</button>
          <a className="btn primary" href={INSTALLER} download autoFocus>Descargar instalador</a>
        </div>
      </section>
    </div>
  )
}
