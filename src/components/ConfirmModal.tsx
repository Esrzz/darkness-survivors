import { useEffect } from 'react'
import { useDialog } from '../lib/dialog'

interface Props {
  title: string
  text: string
  /** El botón que hace lo que se pregunta */
  confirm: string
  onConfirm: () => void
  onCancel: () => void
  /** Una salida mejor, si la hay (va destacada) */
  other?: { label: string; onClick: () => void }
}

/** Pregunta antes de algo que no se puede deshacer. */
export default function ConfirmModal({ title, text, confirm, onConfirm, onCancel, other }: Props) {
  const ref = useDialog()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return (
    <div ref={ref} className="modal-backdrop confirm-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <section className="modal confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{title}</h2>
        <p>{text}</p>
        {other && <button type="button" className="btn primary" autoFocus onClick={other.onClick}>{other.label}</button>}
        <button type="button" className="btn danger" onClick={onConfirm}>{confirm}</button>
        <button type="button" className="btn" autoFocus={!other} onClick={onCancel}>Cancelar</button>
      </section>
    </div>
  )
}
