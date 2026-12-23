import { useEffect } from 'react'
import { useDialog } from '../lib/dialog'
import { keyLabel } from '../lib/settings'
import { useSettings } from '../lib/settingsStore'
import { useTouch } from '../lib/touch'

/** Cómo se juega: en la primera partida de la cuenta y, después, desde el menú de pausa. La partida espera. */
export default function GuideModal({ first, net = false, onClose }: { first: boolean; /** En grupo: suma los mensajes y las marcas */ net?: boolean; onClose: () => void }) {
  const { keys, other } = useSettings()
  const touch = useTouch()
  const ref = useDialog()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const Key = ({ code }: { code: string }) => <kbd>{keyLabel(code)}</kbd>
  return (
    <div ref={ref} className="modal-backdrop game-pause-backdrop" role="presentation">
      <section className="modal guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <h2 id="guide-title">Cómo se juega</h2>
        <ul>
          <li>
            {touch ? <span className="guide-icon"><i className="guide-stick"><i /></i></span> : <span className="guide-keys"><Key code={keys.up} /><Key code={keys.left} /><Key code={keys.down} /><Key code={keys.right} /></span>}
            <span><b>Movete.</b> {!touch ? 'También con las flechas, con un joystick o haciendo clic en el suelo.' : other.touchMove === 'dedo' ? 'Tocá hacia dónde querés ir.' : 'Apoyá el dedo en cualquier lado y arrastrá hacia donde querés ir.'}</span>
          </li>
          <li>
            <span className="guide-icon"><img src="/game/icons/tajo.png" alt="" draggable={false} /></span>
            <span><b>Tus armas atacan solas.</b> Vos ocupate de que no te rodeen.</span>
          </li>
          <li>
            <span className="guide-icon"><i className="guide-gem" /></span>
            <span><b>Juntá las gemas.</b> Al subir de nivel elegís un arma o una pasiva.</span>
          </li>
          <li>
            <span className="guide-icon guide-evo"><img src="/game/icons/tajo.png" alt="" draggable={false} />+<img src="/game/icons/colmillo.png" alt="" draggable={false} /></span>
            <span><b>Las armas evolucionan.</b> Llevá una al nivel máximo y conseguí la pasiva que va con ella.</span>
          </li>
          <li>
            <span className="guide-icon guide-mark">?</span>
            <span><b>Los jefes sueltan signos de pregunta.</b> Suben un nivel de un arma o pasiva que ya tengas.</span>
          </li>
          <li>
            <span className="guide-icon guide-relic"><img src="/game/icons/guantelete.png" alt="" draggable={false} /></span>
            <span><b>Recorré el mapa y juntá Maestría.</b> Las pasivas con borde dorado quedan guardadas en tu personaje y lo hacen más fuerte desde la próxima partida.</span>
          </li>
          {!touch && <li>
            <span className="guide-keys"><Key code={keys.board} /><Key code={keys.minimap} /><kbd>Esc</kbd></span>
            <span>Mapa y estadísticas, minimapa y pausa.</span>
          </li>}
          {net && !touch && (
            <li>
              <span className="guide-keys"><Key code={keys.msgHelp} /><Key code={keys.msgCome} /><Key code={keys.msgCare} /></span>
              <span><b>Hablale a tu grupo.</b> «¡Ayuda!», «¡Vení!» y «¡Cuidado!». Con {keyLabel(keys.mark)} marcás un lugar del mapa.</span>
            </li>
          )}
        </ul>
        <button type="button" className="btn primary" autoFocus onClick={onClose}>{first ? 'Empezar' : 'Volver'}</button>
      </section>
    </div>
  )
}
