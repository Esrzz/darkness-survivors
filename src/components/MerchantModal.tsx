import { groupCoins, MERCHANT_LIMIT, merchantBlock, merchantPrice } from '../game/merchant'
import type { Game } from '../game/engine'
import { purchaseFx } from '../lib/fx'
import { describeUpgrade, MAX_PASSIVES, passiveTotal, PASSIVES, type PassiveId } from '../game/upgrades'
import { useDialog } from '../lib/dialog'

interface Props {
  game: Game
  onBuy: (id: PassiveId) => void
  onClose: () => void
}

const number = (n: number) => n.toLocaleString('es-AR')

const Price = ({ amount }: { amount: number }) => (
  <span className="shop-price">
    <img src="/game/icons/moneda.png" alt="" draggable={false} />
    {number(amount)}
  </span>
)

/** Tienda de la Criatura (o la propia, jugando con ella): pasivas de esta partida, con el oro juntado en ella. GameScreen la vuelve a dibujar con cada compra. */
export default function MerchantModal({ game, onBuy, onClose }: Props) {
  const dialog = useDialog()
  const p = game.player
  const own = game.stall === p.id
  const bought = own ? [] : (game.merchant?.bought ?? [])
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation">
      <section className="modal shop-modal merchant-modal" role="dialog" aria-modal="true" aria-labelledby="merchant-title">
        <div className="st-header">
          <h2 id="merchant-title">{own ? 'Tu tienda' : 'Criatura'}</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="merchant-hello">
          <span className="merchant-portrait" aria-hidden="true" />
          {!own && <p>«Toma lo que quieras, a un precio. Asegurate de matar a estos palmereros, por favor.»</p>}
        </div>
        <p className="shop-wallet">
          Tenés <Price amount={groupCoins(game)} />
        </p>
        <p className="st-hint shop-hint">
          {own
            ? `Comprá las que quieras: podés llevar hasta ${MAX_PASSIVES + 1} pasivas (${p.passives.length}/${MAX_PASSIVES + 1}).`
            : `Hasta ${MERCHANT_LIMIT} pasivas distintas, con los niveles que quieras (${bought.length}/${MERCHANT_LIMIT}). Cuando cierres, se va.`}
        </p>
        <div className="shop-grid">
          {(Object.keys(PASSIVES) as PassiveId[]).map((id) => {
            const level = p.passives.find((x) => x.id === id)?.level ?? 0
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
      </section>
    </div>
  )
}
