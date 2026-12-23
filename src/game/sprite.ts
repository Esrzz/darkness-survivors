import { clothOf, COLORS, hairOf, HAIR_TONES } from '../lib/color'

// Atlas de cada personaje: 8 filas, una por color (ya pintadas), con 11 cuadros por fila (quieto + 10 de caminata).
export const WALK_FRAMES = 10
export const FRAME_COLUMNS = WALK_FRAMES + 1
export const COLOR_ROWS = 8
export const FRAME_WIDTH = 1000 / FRAME_COLUMNS
export const FRAME_HEIGHT = 124
export const PREVIEW_WIDTH = Math.ceil(FRAME_WIDTH)

// `defaultColor` es el color con el que se muestra cada personaje en las tarjetas del selector y el que usa una cuenta
// que todavía no eligió. Los atlas no tienen una fila azul: el violeta es lo más cercano para Luna.
// `hair` es el color de fábrica del pelo; Miles, Aaron y Olgrim no muestran el pelo: ahí cambia la capucha o el casco
// (`hairLabel`). Manatitood va sin ropa: ahí cambia la piel (`clothLabel`). El pelo se pinta encima con su máscara (`<atlas>-pelo.png`: misma grilla, tono y cobertura).
export const CHARACTERS = [
  { id: 'kirian', name: 'Kirian', atlas: '/game/player-cartoon.png', defaultColor: 'rojo', hair: 'marron', hairLabel: 'Pelo' },
  { id: 'luna', name: 'Luna', atlas: '/game/luna-cartoon.png', defaultColor: 'violeta', hair: 'marron', hairLabel: 'Pelo' },
  { id: 'miles', name: 'Miles', atlas: '/game/miles-cartoon.png', defaultColor: 'negro', hair: 'negro', hairLabel: 'Capucha' },
  { id: 'aaron', name: 'Aaron', atlas: '/game/aaron-cartoon.png', defaultColor: 'dorado', hair: 'dorado', hairLabel: 'Casco' },
  { id: 'olgrim', name: 'Olgrim', atlas: '/game/olgrim-cartoon.png', defaultColor: 'verde', hair: 'negro', hairLabel: 'Capucha' },
  { id: 'eldric', name: 'Eldric', atlas: '/game/eldric-cartoon.png', defaultColor: 'plateado', hair: 'marron', hairLabel: 'Pelo' },
  { id: 'lilith', name: 'Lilith', atlas: '/game/lilith-cartoon.png', defaultColor: 'naranja', hair: 'marron', hairLabel: 'Pelo' },
  { id: 'charlotte', name: 'Charlotte', atlas: '/game/charlotte-cartoon.png', defaultColor: 'violeta', hair: 'plateado', hairLabel: 'Pelo' },
  { id: 'vorgath', name: 'Vorgath', atlas: '/game/vorgath-cartoon.png', defaultColor: 'violeta', hair: 'plateado', hairLabel: 'Cuernos' },
  { id: 'solanne', name: 'Solanne', atlas: '/game/solanne-cartoon.png', defaultColor: 'naranja', hair: 'dorado', hairLabel: 'Pelo' },
  { id: 'selene', name: 'Selene', atlas: '/game/selene-cartoon.png', defaultColor: 'negro', hair: 'plateado', hairLabel: 'Máscara' },
  { id: 'gareth', name: 'Gareth', atlas: '/game/gareth-cartoon.png', defaultColor: 'rojo', hair: 'marron', hairLabel: 'Pelo' },
  { id: 'cuervo', name: 'Cuervo', atlas: '/game/cuervo-cartoon.png', defaultColor: 'negro', hair: 'plateado', hairLabel: 'Vincha' },
  { id: 'manatitood', name: 'Manatitood', atlas: '/game/manatitood-cartoon.png', defaultColor: 'plateado', clothLabel: 'Piel', drink: '/game/manatitood-cerveza-cartoon.png', hair: 'marron', hairLabel: 'Pelaje' },
  { id: 'criatura', name: 'Criatura', atlas: '/game/criatura-cartoon.png', defaultColor: 'verde', hair: 'rojo', hairLabel: 'Detalles' },
] as const

export type CharacterId = (typeof CHARACTERS)[number]['id']

/** Color por defecto del personaje (el primero de la lista si el id no existe). */
export function defaultColorOf(characterId: string): string {
  return (CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0]).defaultColor
}

const atlases = new Map<string, Promise<HTMLImageElement>>()

/** Cada atlas se descarga y decodifica una sola vez aunque lo pidan varios retratos a la vez. */
function loadImage(src: string): Promise<HTMLImageElement> {
  let pending = atlases.get(src)
  if (!pending) {
    pending = fetchImage(src)
    pending.catch(() => atlases.delete(src))
    atlases.set(src, pending)
  }
  return pending
}

function fetchImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Could not load ${src}`))
    image.src = src
  })
}

/** Tono (0 a 1) que queda en el color medio del pelo */
const HAIR_MID = 0.42
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Pinta el pelo de la fila ya dibujada en `ctx` con la máscara del personaje */
function paintHair(ctx: CanvasRenderingContext2D, mask: HTMLImageElement, row: number, hair: string): void {
  const width = ctx.canvas.width
  const scratch = document.createElement('canvas')
  scratch.width = width
  scratch.height = FRAME_HEIGHT
  const m = scratch.getContext('2d', { willReadFrequently: true })!
  m.drawImage(mask, 0, row * FRAME_HEIGHT, width, FRAME_HEIGHT, 0, 0, width, FRAME_HEIGHT)
  const tones = m.getImageData(0, 0, width, FRAME_HEIGHT).data
  const image = ctx.getImageData(0, 0, width, FRAME_HEIGHT)
  const px = image.data
  const [dark, mid, light] = HAIR_TONES[hair].map(rgb)
  for (let i = 0; i < px.length; i += 4) {
    const cover = tones[i + 3] / 255
    if (!cover) continue
    const t = tones[i] / 255
    const [from, to, part] = t < HAIR_MID ? [dark, mid, t / HAIR_MID] : [mid, light, (t - HAIR_MID) / (1 - HAIR_MID)]
    for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - cover) + (from[k] + (to[k] - from[k]) * part) * cover
  }
  ctx.putImageData(image, 0, 0)
}

/** La fila de un atlas: su archivo liviano (ver tools/pack-art.py) o, si no está, recortada del atlas entero */
async function loadRow(atlas: string, row: number): Promise<{ image: HTMLImageElement; row: number }> {
  try {
    return { image: await loadImage(atlas.replace('/game/', '/game/filas/').replace('.png', `-${row}.webp`)), row: 0 }
  } catch {
    const image = await loadImage(atlas)
    if (image.naturalWidth !== 1000 || image.naturalHeight !== FRAME_HEIGHT * COLOR_ROWS) throw new Error(`Unexpected player atlas size: ${image.naturalWidth}x${image.naturalHeight}`)
    return { image, row }
  }
}

/** Cuadros de tomar cerveza: van en un atlas aparte, más anchos (por la botella) y corridos `DRINK_PAD` respecto de los demás */
export const DRINK_WIDTH = 200
export const DRINK_PAD = 10
/** Orden en que se ven (cuadro y segundos): va hasta el trago largo y vuelve. Suman `BEER.drink` */
const DRINK_STEPS = [[0, 0.16], [1, 0.16], [2, 0.16], [3, 0.16], [4, 0.6], [3, 0.14], [2, 0.14], [1, 0.14], [0, 0.14]] as const
export function drinkFrame(time: number): number {
  for (const [frame, lasts] of DRINK_STEPS) {
    if (time < lasts) return frame
    time -= lasts
  }
  return 0
}
const drinks = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
/** Los cuadros de tomar cerveza que acompañan a la hoja de un personaje (solo Manatitood) */
export const drinkSheetOf = (sheet: HTMLCanvasElement): HTMLCanvasElement | undefined => drinks.get(sheet)

/** Arma la fila del personaje con el aspecto pedido («ropa/pelo», ver `look.ts`) en un canvas. */
export async function loadPlayerSheet(characterId: string, look: string): Promise<HTMLCanvasElement> {
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0]
  const cloth = clothOf(look) || character.defaultColor
  const hair = hairOf(look) in HAIR_TONES ? hairOf(look) : character.hair
  // El pelo, la capucha o el casco se pintan siempre: el dibujo los trae de un solo color, sin importar el de la ropa
  const line = COLORS.find((color) => color.id === cloth)?.row ?? 0
  // Sin los cuadros de la cerveza se puede jugar igual
  const [sheet, drink] = await Promise.all([paintSheet(character.atlas, line, hair), 'drink' in character ? paintSheet(character.drink, line, hair).catch(() => null) : null])
  if (drink) drinks.set(sheet, drink)
  return sheet
}

/** La fila `line` de un atlas, con el pelo pintado */
async function paintSheet(path: string, line: number, hair: string): Promise<HTMLCanvasElement> {
  const [{ image: atlas, row }, mask] = await Promise.all([loadRow(path, line), loadRow(path.replace('-cartoon', '-pelo'), line)])
  const sheet = document.createElement('canvas')
  sheet.width = atlas.naturalWidth
  sheet.height = FRAME_HEIGHT
  const ctx = sheet.getContext('2d')
  if (!ctx) throw new Error('Could not create player sprite canvas')
  ctx.drawImage(atlas, 0, row * FRAME_HEIGHT, atlas.naturalWidth, FRAME_HEIGHT, 0, 0, atlas.naturalWidth, FRAME_HEIGHT)
  paintHair(ctx, mask.image, mask.row, hair)
  return sheet
}
