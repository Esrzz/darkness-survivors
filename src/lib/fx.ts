import { isCalm } from './settingsStore'

/** ¿La persona pidió menos movimiento en su sistema? Entonces no hay adornos animados */
const still = () => isCalm()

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

/**
 * Devolver pasivas: de cada una salen monedas que vuelan a la billetera, que salta al recibirlas. `buttons`: los «Devolver»
 * de lo que se devolvió, mientras siguen en la página.
 */
export function refundFx(buttons: HTMLElement[]): void {
  if (still()) return
  const modal = buttons[0]?.closest('.modal')
  const wallet = modal?.querySelector<HTMLElement>('.shop-wallet img')
  if (!modal || !wallet) return
  const box = modal.getBoundingClientRect()
  const to = wallet.getBoundingClientRect()
  // Solo salen de las que se ven, y entre todas nunca son más de 18
  const icons = buttons
    .map((b) => b.closest('.shop-item')?.querySelector('.shop-icon')?.getBoundingClientRect())
    .filter((r): r is DOMRect => !!r && r.bottom > box.top && r.top < box.bottom)
    .slice(0, 9)
  const each = icons.length > 6 ? 2 : icons.length > 1 ? 3 : 5
  let last = 0
  icons.forEach((from, i) => {
    for (let n = 0; n < each; n++) {
      const coin = Object.assign(new Image(), { src: '/game/icons/moneda.png', alt: '' })
      coin.className = 'fx-coin'
      const x = from.left + from.width / 2 - 12
      const y = from.top + from.height / 2 - 12
      coin.style.left = `${x}px`
      coin.style.top = `${y}px`
      document.body.append(coin)
      const dx = to.left + to.width / 2 - 12 - x
      const dy = to.top + to.height / 2 - 12 - y
      // Primero se abren alrededor de la pasiva y después van todas a la billetera
      const side = (n - (each - 1) / 2) * 20
      const delay = i * 45 + n * 55
      last = Math.max(last, delay)
      coin.animate(
        [
          { transform: 'scale(0.4)', opacity: 0 },
          { transform: `translate(${side}px, -26px) rotate(160deg) scale(1.15)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
          { transform: `translate(${dx}px, ${dy}px) rotate(560deg) scale(0.75)`, opacity: 0.9 },
        ],
        { duration: 560, delay, easing: 'ease-out', fill: 'backwards' },
      ).onfinish = () => coin.remove()
    }
  })
  if (icons.length) wallet.animate([{ transform: 'none', filter: 'none' }, { transform: 'scale(1.35)', filter: 'brightness(1.8) drop-shadow(0 0 8px #ffd77a)' }, { transform: 'none', filter: 'none' }], { duration: 260, delay: 520, iterations: 1 + Math.round(last / 260), easing: 'ease-out' })
}

/** Mapa cerrado: el candado se sacude y brilla lo que hay que hacer para abrirlo */
export function lockedFx(card: HTMLElement): void {
  if (still()) return
  card.querySelector('.map-lock-break')?.animate(
    [0, -13, 11, -9, 7, -3, 0].map((deg) => ({ transform: `rotate(${deg}deg)`, transformOrigin: '50% 10%' })),
    { duration: 480, easing: 'ease-in-out' },
  )
  card.querySelector('.map-lock')?.animate([{ filter: 'none' }, { filter: 'brightness(1.7) drop-shadow(0 0 6px #ffd77a)' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' })
}

/** Cambio de pestaña: la línea se desliza desde la anterior y lo de abajo entra desde ese lado. `tabs`: las que cambiaron. */
export function tabFx(tabs: HTMLElement[]): void {
  if (still()) return
  const to = tabs.find((t) => t.getAttribute('aria-selected') === 'true')
  const list = to?.closest('[role="tablist"]')
  const from = tabs.find((t) => t !== to && t.closest('[role="tablist"]') === list && t.getAttribute('aria-selected') === 'false')
  if (!to || !list || !from) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  if (!b.width) return
  const timing = { duration: 240, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' }
  to.animate([{ transform: `translate(${a.left - b.left}px, ${a.bottom - b.bottom}px) scaleX(${a.width / b.width})` }, { transform: 'none' }], { ...timing, pseudoElement: '::after' })
  const side = a.left < b.left || a.top < b.top ? 14 : -14
  // Lo que está a la vista debajo de las pestañas
  let count = 0
  for (let el = list.nextElementSibling; el && count < 14; el = el.nextElementSibling) {
    const box = el.getBoundingClientRect()
    if (!box.height) continue
    if (box.top > window.innerHeight) break
    count++
    el.animate([{ opacity: 0, transform: `translateX(${side}px)` }, { opacity: 1, transform: 'none' }], timing)
  }
}
