/** ¿La persona pidió menos movimiento en su sistema? Entonces no hay adornos animados */
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Compra: una moneda vuela de la billetera a lo comprado, que brilla, y su nivel salta. Son animaciones del navegador
 * (transformación y opacidad) sobre un elemento suelto que se borra solo.
 */
export function purchaseFx(button: HTMLElement): void {
  if (still()) return
  const item = button.closest<HTMLElement>('.shop-item')
  const icon = item?.querySelector<HTMLElement>('.shop-icon')
  const wallet = button.closest('.modal')?.querySelector('.shop-wallet img')
  if (!item || !icon || !wallet) return
  const from = wallet.getBoundingClientRect()
  const to = icon.getBoundingClientRect()
  const coin = Object.assign(new Image(), { src: '/game/icons/moneda.png', alt: '' })
  coin.className = 'fx-coin'
  coin.style.left = `${from.left}px`
  coin.style.top = `${from.top}px`
  document.body.append(coin)
  const dx = to.left + to.width / 2 - from.left - 12
  const dy = to.top + to.height / 2 - from.top - 12
  coin.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 46}px) rotate(300deg) scale(1.25)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) rotate(620deg) scale(0.6)`, opacity: 0.4 },
    ],
    { duration: 420, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' },
  ).onfinish = () => coin.remove()
  icon.animate([{ filter: 'none', transform: 'none' }, { filter: 'brightness(2.2) drop-shadow(0 0 10px #ffd77a)', transform: 'scale(1.18)' }, { filter: 'none', transform: 'none' }], { duration: 480, delay: 360, easing: 'ease-out' })
  item.querySelector('.shop-level')?.animate([{ transform: 'none' }, { transform: 'scale(1.25)', color: '#ffe7a8' }, { transform: 'none' }], { duration: 380, delay: 400, easing: 'ease-out' })
}
