import { useEffect, useState } from 'react'
import { DEMO_MAP, ITCH, ITCH_PUBLIC, itchOpen } from '../../shared/full'
import { ROOM_MAPS, ROOM_MAX_PLAYERS } from '../../shared/room'
import { CHARACTERS } from '../game/sprite'
import { goToItch } from '../lib/full'
import { useDialog } from '../lib/dialog'

interface Props {
  accountId: string
  guest: boolean
  /** Está comprobando la compra con itch.io */
  checking: boolean
  /** Lo que pasó al volver de itch.io */
  problem: string | null
  /** Ya lo tiene (recién vinculado o recién dado) */
  full: boolean
  onRegister: () => void
  onClose: () => void
}

/** Versión completa: qué trae, dónde se compra y vincular la compra de itch.io con la cuenta. */
export default function FullModal({ accountId, guest, checking, problem, full, onRegister, onClose }: Props) {
  const dialog = useDialog()
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      // Puede estar encima de otra ventana: esa queda
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const demoMap = ROOM_MAPS.find((m) => m.id === DEMO_MAP)?.name
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal full-modal" role="dialog" aria-modal="true" aria-labelledby="full-title">
        <div className="character-select-heading">
          <h2 id="full-title">Versión completa</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {full ? (
          <>
            <p className="full-lead" role="status">¡Listo! Tu cuenta tiene la versión completa.</p>
            <button type="button" className="btn primary" autoFocus onClick={onClose}>Jugar</button>
          </>
        ) : (
          <>
            <div className="full-compare">
              <article>
                <h3>Demo</h3>
                <ul>
                  <li>{demoMap}</li>
                  <li>{CHARACTERS[0].name}</li>
                  <li>Jugar solo</li>
                </ul>
              </article>
              <article className="best">
                <h3>Completa</h3>
                <ul>
                  <li>Los {ROOM_MAPS.length} mapas</li>
                  <li>Los {CHARACTERS.length} personajes</li>
                  <li>Jugar en red, hasta {ROOM_MAX_PLAYERS} jugadores</li>
                </ul>
              </article>
            </div>
            <p className="st-hint">Tus monedas, pasivas y logros de la demo siguen con vos.</p>
            {problem && <p className="err" role="alert">{problem}</p>}
            {checking ? (
              <p className="room-note" role="status">Comprobando tu compra en itch.io…</p>
            ) : !itchOpen() ? (
              <p className="full-lead">La venta en itch.io abre pronto.</p>
            ) : (
              <>
                {ITCH_PUBLIC ? <a className="btn primary" href={ITCH.page} target="_blank" rel="noreferrer">Comprar en itch.io</a> : <p className="full-lead">La venta en itch.io abre pronto.</p>}
                {guest ? (
                  <>
                    <button type="button" className="btn" onClick={onRegister}>Crear cuenta</button>
                    <p className="st-hint">La compra queda en tu cuenta del juego: creala primero.</p>
                  </>
                ) : (
                  <>
                    <button type="button" className="btn" disabled={leaving} onClick={() => (setLeaving(true), void goToItch(accountId).catch(() => setLeaving(false)))}>Ya lo compré en itch.io</button>
                    <p className="st-hint">Entrás a itch.io, confirmás y volvés. Cada compra sirve para una sola cuenta del juego.</p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
