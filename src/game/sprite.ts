import { COLORS } from '../lib/color'

// Atlas de cada personaje: 8 filas, una por color (ya pintadas), con 11 cuadros por fila (quieto + 10 de caminata).
export const WALK_FRAMES = 10
export const FRAME_COLUMNS = WALK_FRAMES + 1
export const COLOR_ROWS = 8
export const FRAME_WIDTH = 1000 / FRAME_COLUMNS
export const FRAME_HEIGHT = 124
export const PREVIEW_WIDTH = Math.ceil(FRAME_WIDTH)

export const CHARACTERS = [
  { id: 'kirian', name: 'Kirian', atlas: '/game/player-cartoon.png' },
  { id: 'luna', name: 'Luna', atlas: '/game/luna-cartoon.png' },
] as const

export type CharacterId = (typeof CHARACTERS)[number]['id']

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Could not load ${src}`))
    image.src = src
  })
}

/** Extrae del atlas la fila del color elegido en el perfil y la deja en un canvas de una sola fila. */
export async function loadPlayerSheet(characterId: string, colorId: string): Promise<HTMLCanvasElement> {
  const character = CHARACTERS.find((item) => item.id === characterId) ?? CHARACTERS[0]
  const atlas = await loadImage(character.atlas)
  if (atlas.naturalWidth !== 1000 || atlas.naturalHeight !== FRAME_HEIGHT * COLOR_ROWS) {
    throw new Error(`Unexpected player atlas size: ${atlas.naturalWidth}x${atlas.naturalHeight}`)
  }
  const row = COLORS.find((color) => color.id === colorId)?.row ?? 0
  const sheet = document.createElement('canvas')
  sheet.width = atlas.naturalWidth
  sheet.height = FRAME_HEIGHT
  const ctx = sheet.getContext('2d')
  if (!ctx) throw new Error('Could not create player sprite canvas')
  ctx.drawImage(atlas, 0, row * FRAME_HEIGHT, atlas.naturalWidth, FRAME_HEIGHT, 0, 0, atlas.naturalWidth, FRAME_HEIGHT)
  return sheet
}
