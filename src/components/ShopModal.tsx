import { useEffect, useState } from 'react'
import { passiveTotal, shopIntroOf, PASSIVES, type PassiveId } from '../game/upgrades'
import { playSound } from '../lib/audio'
import { purchaseFx, refundFx } from '../lib/fx'
import { Tween } from './Count'
import { BANISH_PRICE, buyBanish, buyPassive, buyReroll, onProgress, readProgress, refundOf, refundAll, refundPassive, REFUND_SHARE, REROLL_PRICE, shopMax, shopSpent, shopPrice } from '../lib/progress'
import ConfirmModal from './ConfirmModal'
import { useDialog } from '../lib/dialog'

interface Props {
  accountId: string
  onClose: () => void
}

type Filter = 'todas' | 'puedo' | 'faltan'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'puedo', label: 'Puedo comprar' },
  { id: 'faltan', label: 'Sin completar' },
]
/** Para buscar sin fijarse en mayúsculas ni tildes */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const number = (n: number) => n.toLocaleString('es-AR')

/** Precio con el ícono de la moneda */
const Price = ({ amount, live }: { amount: number; /** Cuenta hasta el valor nuevo cuando cambia */ live?: boolean }) => (
  <span className="shop-price">
    <img src="/game/icons/moneda.png" alt="" draggable={false} />
    {live ? <Tween value={amount} format={number} /> : number(amount)}
  </span>
)

/**
 * Tienda: rerolls (se gastan al usarlos, en cualquier partida) y niveles de pasivas que tienen todos los personajes desde
 * el principio de cada partida, sin ocupar casillero. Cada nivel se puede devolver por una parte de lo que costó (`REFUND_SHARE`).
 */
export default function ShopModal({ accountId, onClose }: Props) {
  const dialog = useDialog()
  const [progress, setProgress] = useState(() => readProgress(accountId))
  /** Se pregunta antes de devolver todo */
  const [refunding, setRefunding] = useState(false)
  const spent = shopSpent(progress)
  const [filter, setFilter] = useState<Filter>('todas')
  const [search, setSearch] = useState('')
  const shown = (Object.keys(PASSIVES) as PassiveId[]).filter((id) => {
    const level = progress.shop[id] ?? 0
    if (filter !== 'todas' && level >= shopMax(id)) return false
    if (filter === 'puedo' && progress.coins < shopPrice(id, level + 1)) return false
    return plain(`${PASSIVES[id].name} ${shopIntroOf(id)}`).includes(plain(search.trim()))
  })
  useEffect(() => onProgress(() => setProgress(readProgress(accountId))), [accountId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const buy = (button: HTMLElement, done: boolean) => {
    playSound(done ? 'compra' : 'boton-clic')
    if (done) purchaseFx(button)
  }

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal shop-modal" role="dialog" aria-modal="true" aria-labelledby="shop-title">
        <div className="st-header">
          <h2 id="shop-title">Tienda</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <p className="shop-wallet">
          Tenés <Price amount={progress.coins} live />
          {spent > 0 && (
            <>
              <span className="shop-spent">· Gastaste en pasivas <Price amount={spent} /></span>
              <button type="button" className="link shop-refund-all" onClick={() => setRefunding(true)}>Devolver todo</button>
            </>
          )}
        </p>

        <h3 className="shop-section">Para subir de nivel</h3>
        <div className="shop-uses">
        <div className="shop-item">
          <img className="shop-icon" src="/game/icons/reroll.png" alt="" draggable={false} />
          <div className="shop-body">
            <strong>Nuevo sorteo</strong>
            <small>Al subir de nivel, vuelve a sortear las mejoras. Se gasta al usarlo, en cualquier partida.</small>
            <span className="shop-level">Tenés {progress.rerolls}</span>
          </div>
          <button type="button" className="btn shop-buy" disabled={progress.coins < REROLL_PRICE} onClick={(e) => buy(e.currentTarget, buyReroll(accountId))}>
            <Price amount={REROLL_PRICE} />
          </button>
        </div>

        <div className="shop-item">
          <img className="shop-icon" src="/game/icons/descarte.png" alt="" draggable={false} />
          <div className="shop-body">
            <strong>Descarte</strong>
            <small>Al subir de nivel, saca una mejora: no vuelve a salir en esa partida. Se gasta al usarlo.</small>
            <span className="shop-level">Tenés {progress.banishes}</span>
          </div>
          <button type="button" className="btn shop-buy" disabled={progress.coins < BANISH_PRICE} onClick={(e) => buy(e.currentTarget, buyBanish(accountId))}>
            <Price amount={BANISH_PRICE} />
          </button>
        </div>

        </div>

        <h3 className="shop-section">Pasivas</h3>
        <p className="st-hint shop-hint">Las tienen todos tus personajes desde el principio de cada partida, sin ocupar casillero.</p>
        <div className="shop-filters">
          <div className="st-choices" role="radiogroup" aria-label="Qué pasivas ver">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className={`st-choice${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
            ))}
          </div>
          <input className="input" type="search" placeholder="Buscar" aria-label="Buscar una pasiva" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {!shown.length && <p className="st-hint">{search.trim() ? 'Ninguna pasiva coincide.' : filter === 'puedo' ? 'No te alcanza para ninguna todavía.' : 'Ya las tenés todas al máximo.'}</p>}
        <div className="shop-grid">
          {shown.map((id) => {
            const level = progress.shop[id] ?? 0
            const max = shopMax(id)
            const full = level >= max
            const price = shopPrice(id, level + 1)
            return (
              <div key={id} className={`shop-item${full ? ' full' : progress.coins >= price ? ' afford' : ''}`}>
                <img className="shop-icon" src={PASSIVES[id].icon} alt="" draggable={false} />
                <div className="shop-body">
                  <strong>{PASSIVES[id].name}</strong>
                  <small>{shopIntroOf(id)}</small>
                  <span className="shop-level">
                    Nivel {level}/{max}<span className="shop-each"> · {passiveTotal(id, 1, true)} por nivel</span>
                  </span>
                  <span className="shop-steps">
                    <span>Ahora: <b>{passiveTotal(id, level, true)}</b></span>
                    {!full && <span>Con esta compra: <b className="up">{passiveTotal(id, level + 1, true)}</b></span>}
                  </span>
                </div>
                <div className="shop-actions">
                  <button type="button" className="btn shop-buy" disabled={full || progress.coins < price} onClick={(e) => buy(e.currentTarget, buyPassive(accountId, id))}>
                    {full ? 'Máximo' : <Price amount={price} />}
                  </button>
                  {level > 0 && (
                    <button type="button" className="link shop-refund" aria-label={`Devolver un nivel de ${PASSIVES[id].name}: +${number(refundOf(progress, id))}`} onClick={(e) => (refundPassive(accountId, id), refundFx([e.currentTarget]))}>
                      Devolver +{number(refundOf(progress, id))}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>
      {refunding && (
        <ConfirmModal
          title="¿Devolver todo?"
          text={`Se quitan todos los niveles de pasivas que compraste y recuperás ${number(shopSpent(progress, true))} monedas, el ${Math.round(REFUND_SHARE * 100)} % de lo que pagaste. Los nuevos sorteos y los descartes no se tocan.`}
          confirm="Devolver todo"
          onConfirm={() => (refundAll(accountId), refundFx([...(dialog.current?.querySelectorAll<HTMLElement>('.shop-refund') ?? [])]), setRefunding(false))}
          onCancel={() => setRefunding(false)}
        />
      )}
    </div>
  )
}
