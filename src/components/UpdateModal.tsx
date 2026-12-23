import { useState } from 'react'
import { useDialog } from '../lib/dialog'
import { applyUpdate, INSTALLER, type Update } from '../lib/desktop'

/** En la aplicación de Windows: hay una versión nueva. No se puede cerrar: hay que actualizar para seguir. */
export default function UpdateModal({ update }: { update: Update }) {
  const dialog = useDialog()
  const [percent, setPercent] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const start = () => {
    setProblem(null)
    setPercent(0)
    applyUpdate(update, setPercent).catch((e: Error) => {
      setPercent(null)
      setProblem(e.message)
    })
  }
  return (
    <div ref={dialog} className="modal-backdrop update-backdrop" role="presentation">
      <section className="modal install-modal" role="alertdialog" aria-modal="true" aria-labelledby="update-title">
        <img src="/icono-192.png" alt="" draggable={false} />
        <h2 id="update-title">Hay una versión nueva</h2>
        <p>Para seguir jugando hay que actualizar. Tu progreso no se pierde.</p>
        {problem && <p className="err" role="alert">No se pudo actualizar: {problem}.</p>}
        {percent === null ? (
          <button type="button" className="btn primary" autoFocus onClick={start}>{problem ? 'Reintentar' : 'Actualizar'}</button>
        ) : (
          <div className="update-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${percent}%` }} />
            <span>{percent < 100 ? `Descargando… ${percent} %` : 'Instalando…'}</span>
          </div>
        )}
        {problem && update.kind === 'app' && <a className="link" href={INSTALLER} target="_blank" rel="noreferrer">Bajar el instalador</a>}
      </section>
    </div>
  )
}
