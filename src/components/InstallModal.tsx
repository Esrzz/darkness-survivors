import { useEffect } from 'react'
import { useDialog } from '../lib/dialog'

/** Cómo instalar el juego en un iPhone o iPad (ahí no hay aviso del navegador) */
export default function InstallModal({ onClose }: { onClose: () => void }) {
  const dialog = useDialog()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal install-modal" role="dialog" aria-modal="true" aria-labelledby="install-title">
        <img src="/icono-192.png" alt="" draggable={false} />
        <h2 id="install-title">Instalar el juego</h2>
        <ol>
          <li>Abrilo en Safari y tocá <b>Compartir</b>.</li>
          <li>Elegí <b>Agregar a inicio</b>.</li>
        </ol>
        <p className="st-hint">Queda con su ícono y se abre sin la barra del navegador.</p>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>Listo</button>
      </section>
    </div>
  )
}
