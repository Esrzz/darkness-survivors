import { useEffect, useRef, useState } from 'react'
import { groupCoins, MERCHANT_LIMIT, merchantBlock, merchantPrice } from '../game/merchant'
import type { Game } from '../game/engine'
import { purchaseFx } from '../lib/fx'
import { Tween } from './Count'
import { describeUpgrade, MAX_PASSIVES, passiveTotal, PASSIVES, type PassiveId } from '../game/upgrades'
import { useDialog } from '../lib/dialog'
import ConfirmModal from './ConfirmModal'

interface Props {
  game: Game
  onBuy: (id: PassiveId) => void
  onClose: () => void
}

const number = (n: number) => n.toLocaleString('es-AR')

const Price = ({ amount, live }: { amount: number; /** Cuenta hasta el valor nuevo cuando cambia */ live?: boolean }) => (
  <span className="shop-price">
    <img src="/game/icons/moneda.png" alt="" draggable={false} />
    {live ? <Tween value={amount} format={number} /> : number(amount)}
  </span>
)

/** Tienda de la Criatura (o la propia, jugando con ella): pasivas de esta partida, con el oro juntado en ella. GameScreen la vuelve a dibujar con cada compra. */
export default function MerchantModal({ game, onBuy, onClose }: Props) {
  const dialog = useDialog()
  const p = game.player
  const own = game.stall === p.id
  const bought = own ? [] : (game.merchant?.bought ?? [])
  const levelOf = (id: PassiveId) => p.passives.find((x) => x.id === id)?.level ?? 0
  /** Lo que tenía al abrirla: lo de más es lo que compró */
  const before = useRef(new Map(p.passives.map((x) => [x.id, x.level])))
  // Arriba las que puede pagar, abajo las que ya están al máximo. El orden queda fijo mientras está abierta: si no, se
  // correrían debajo del mouse con cada compra
  const [order] = useState(() => {
    const rank = (id: PassiveId) => ({ maximo: 3, casilleros: 2, limite: 2, oro: 1, libre: 0 })[merchantBlock(game, p, id) ?? 'libre']
    return (Object.keys(PASSIVES) as PassiveId[]).sort((a, b) => rank(a) - rank(b) || Number(levelOf(b) > 0) - Number(levelOf(a) > 0) || merchantPrice(levelOf(a) + 1) - merchantPrice(levelOf(b) + 1))
  })
  const taken = order.filter((id) => levelOf(id) > (before.current.get(id) ?? 0))
  /** Se despide sin haber visto el resumen (con la cruz o Esc): se pregunta, porque no vuelve */
  const [leaving, setLeaving] = useState(false)
  const ask = () => (own ? onClose() : setLeaving(true))
  const askRef = useRef(ask)
  askRef.current = ask
  const leavingRef = useRef(leaving)
  leavingRef.current = leaving
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || leavingRef.current) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) askRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation">
      <section className="modal shop-modal merchant-modal" role="dialog" aria-modal="true" aria-labelledby="merchant-title">
        <div className="st-header">
          <h2 id="merchant-title">{own ? 'Tu tienda' : 'Criatura'}</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={ask}>✕</button>
        </div>
        <div className="merchant-hello">
          <span className="merchant-portrait" aria-hidden="true" />
          {!own && <p>«Toma lo que quieras, a un precio. Asegurate de matar a estos palmereros, por favor.»</p>}
        </div>
        <p className="shop-wallet">
          Tenés <Price amount={groupCoins(game)} live />
        </p>
        <p className="st-hint shop-hint">
          {own
            ? `Comprá las que quieras: podés llevar hasta ${MAX_PASSIVES + 1} pasivas (${p.passives.length}/${MAX_PASSIVES + 1}).`
            : `Hasta ${MERCHANT_LIMIT} pasivas distintas, con los niveles que quieras (${bought.length}/${MERCHANT_LIMIT}). Cuando cierres, se va.`}
        </p>
        <div className="shop-grid">
          {order.map((id) => {
            const level = levelOf(id)
            const max = PASSIVES[id].maxLevel
            const block = merchantBlock(game, p, id)
            return (
              <div key={id} className={`shop-item${level >= max ? ' full' : block ? '' : ' afford'}${bought.includes(id) ? ' bought' : ''}`}>
                <img className="shop-icon" src={PASSIVES[id].icon} alt="" draggable={false} />
                <div className="shop-body">
                  <strong>{PASSIVES[id].name}</strong>
                  <small>{describeUpgrade(id)}</small>
                  <span className="shop-level">
                    Nivel {level}/{max}
                  </span>
                  <span className="shop-steps">
                    {level >= max ? <b>{passiveTotal(id, level)}</b> : <>{passiveTotal(id, level)} → <b>{passiveTotal(id, level + 1)}</b></>}
                  </span>
                </div>
                <button type="button" className="btn shop-buy" disabled={!!block} onClick={(e) => (purchaseFx(e.currentTarget), onBuy(id))}>
                  {block === 'maximo' ? 'Máximo' : block === 'casilleros' ? 'Sin lugar' : block === 'limite' ? `Ya elegiste ${MERCHANT_LIMIT}` : <Price amount={merchantPrice(level + 1)} />}
                </button>
              </div>
            )
          })}
        </div>
        <div className="merchant-foot">
          {taken.length > 0 ? (
            <div>
              <span className="merchant-total">Gastaste <Price amount={p.visit} /></span>
              <ul>
                {taken.map((id) => (
                  <li key={id}><img src={PASSIVES[id].icon} alt="" draggable={false} />{PASSIVES[id].name} <b>nivel {levelOf(id)}</b></li>
                ))}
              </ul>
            </div>
          ) : <span>Todavía no compraste nada.</span>}
          <button type="button" className="btn primary" onClick={onClose}>{own ? 'Cerrar' : 'Despedirme'}</button>
        </div>
      </section>
      {leaving && (
        <ConfirmModal
          title="¿Te despedís?"
          text={`${taken.length ? `Te llevás ${taken.map((id) => PASSIVES[id].name).join(' y ')} por ${number(p.visit)} monedas.` : 'No compraste nada.'} La Criatura se va y no vuelve en esta partida.`}
          confirm="Despedirme"
          onConfirm={onClose}
          onCancel={() => setLeaving(false)}
        />
      )}
    </div>
  )
}
