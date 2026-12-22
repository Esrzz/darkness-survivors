import { useEffect, useState } from 'react'
import { useDialog } from '../lib/dialog'
import { cardBlob, drawShareCard, type ShareData } from '../lib/shareCard'

/** La imagen de la partida, para copiarla o guardarla */
export default function ShareModal({ data, onClose }: { data: ShareData; onClose: () => void }) {
  const dialog = useDialog()
  const [image, setImage] = useState<{ url: string; blob: Blob } | null | undefined>(undefined)
  const [note, setNote] = useState('')

  useEffect(() => {
    let off = false
    let url = ''
    drawShareCard(data)
      .then(cardBlob)
      .then((blob) => {
        if (off) return
        if (!blob) return setImage(null)
        url = URL.createObjectURL(blob)
        setImage({ url, blob })
      })
      .catch(() => !off && setImage(null))
    return () => {
      off = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [data])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image!.blob })])
      setNote('Imagen copiada.')
    } catch {
      setNote('Este navegador no deja copiar imágenes: guardala.')
    }
  }

  return (
    <div ref={dialog} className="modal-backdrop confirm-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <div className="st-header">
          <h2 id="share-title">Compartir la partida</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {image === undefined && <p className="st-hint ranking-empty">Armando la imagen…</p>}
        {image === null && <p className="err ranking-empty">No se pudo armar la imagen.</p>}
        {image && <img className="share-image" src={image.url} alt="Resumen de tu partida" />}
        {note && <p className="st-hint" role="status">{note}</p>}
        <div className="over-actions">
          <button type="button" className="btn" onClick={onClose}>Volver</button>
          {image && <a className="btn" href={image.url} download="darkness-survivors.png">Guardar</a>}
          {image && <button type="button" className="btn primary" autoFocus onClick={copy}>Copiar imagen</button>}
        </div>
      </section>
    </div>
  )
}
