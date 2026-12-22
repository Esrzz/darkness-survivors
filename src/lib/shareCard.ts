// Imagen para compartir una partida: el mapa de fondo, el personaje, el tiempo y las armas. Se dibuja acá mismo, en el navegador.
import { MAPS, type MapId } from '../game/maps'
import { CHARACTERS, FRAME_HEIGHT, FRAME_WIDTH, loadPlayerSheet } from '../game/sprite'
import { PASSIVES, WEAPONS, type PassiveId } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { formatTime } from './ranking'

export interface ShareData {
  map: MapId
  mapName: string
  time: number
  record: boolean
  name: string
  character: string
  color: string
  level: number
  kills: number
  damage: number
  weapons: { id: WeaponId; level: number }[]
  passives: { id: PassiveId; level: number }[]
}

const W = 1200
const H = 630
const SERIF = "'Cinzel', 'Times New Roman', serif"
const number = (n: number) => Math.round(n).toLocaleString('es-AR')

const loadImage = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((done) => {
    const img = new Image()
    img.onload = () => done(img)
    img.onerror = () => done(null)
    img.src = src
  })

export async function drawShareCard(data: ShareData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const [ground, sheet, weapons, passives] = await Promise.all([
    loadImage(MAPS[data.map].ground),
    loadPlayerSheet(data.character, data.color).catch(() => null),
    Promise.all(data.weapons.map((w) => loadImage(WEAPONS[w.id].icon))),
    Promise.all(data.passives.map((p) => loadImage(PASSIVES[p.id].icon))),
    document.fonts.load(`700 40px 'Cinzel'`).catch(() => undefined),
  ])

  // Fondo: el suelo del mapa, oscurecido hacia la derecha para que se lea el texto
  ctx.fillStyle = '#0b090a'
  ctx.fillRect(0, 0, W, H)
  if (ground) {
    const scale = Math.max(W / ground.width, H / ground.height)
    ctx.drawImage(ground, (W - ground.width * scale) / 2, (H - ground.height * scale) / 2, ground.width * scale, ground.height * scale)
  }
  const shade = ctx.createLinearGradient(0, 0, W, 0)
  shade.addColorStop(0, 'rgba(6,4,5,0.45)')
  shade.addColorStop(0.4, 'rgba(6,4,5,0.86)')
  shade.addColorStop(1, 'rgba(6,4,5,0.95)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = '#8a6a2a'
  ctx.lineWidth = 3
  ctx.strokeRect(14, 14, W - 28, H - 28)

  // Personaje
  if (sheet) {
    const height = 430
    const width = (height * FRAME_WIDTH) / FRAME_HEIGHT
    ctx.fillStyle = 'rgba(0,0,0,0.5)'
    ctx.beginPath()
    ctx.ellipse(215, 516, width * 0.42, 20, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(sheet, 0, 0, FRAME_WIDTH, FRAME_HEIGHT, 215 - width / 2, 88, width, height)
  }

  const text = (value: string, x: number, y: number, font: string, color: string, max?: number) => {
    ctx.font = font
    ctx.fillStyle = color
    ctx.fillText(value, x, y, max)
  }
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 8
  ctx.textAlign = 'center'
  text(data.name, 215, 568, `700 30px ${SERIF}`, '#f6ead0', 360)
  text(CHARACTERS.find((c) => c.id === data.character)?.name ?? '', 215, 598, `400 20px ${SERIF}`, '#c9b98f', 360)
  ctx.textAlign = 'left'
  const x = 440
  text('DARKNESS SURVIVORS', x, 76, `700 30px ${SERIF}`, '#e3b84b')
  text(`${data.mapName} · tiempo sobrevivido`, x, 118, `400 22px ${SERIF}`, '#c9bea9', 720)
  text(formatTime(data.time), x, 226, `700 112px ${SERIF}`, '#f6ead0')
  if (data.record) {
    ctx.font = `700 112px ${SERIF}`
    const after = x + ctx.measureText(formatTime(data.time)).width + 28
    text('¡Nuevo récord!', after, 212, `700 26px ${SERIF}`, '#ffe39a', W - 40 - after)
  }
  const facts = [`Nivel ${data.level}`, `${number(data.kills)} enemigos`, `${number(data.damage)} de daño`]
  text(facts.join('   ·   '), x, 282, `600 24px ${SERIF}`, '#e3d6b8', 720)

  // Armas y pasivas, con su nivel
  const row = (images: (HTMLImageElement | null)[], levels: number[], y: number, most: number) => {
    const size = Math.min(most, (720 - (images.length - 1) * 8) / Math.max(1, images.length))
    images.forEach((img, i) => {
      const left = x + i * (size + 8)
      ctx.shadowBlur = 0
      ctx.fillStyle = 'rgba(34,27,22,0.95)'
      ctx.fillRect(left, y, size, size)
      ctx.strokeStyle = '#7a6040'
      ctx.lineWidth = 2
      ctx.strokeRect(left, y, size, size)
      if (img) {
        const fit = (size * 0.86) / Math.max(img.width, img.height)
        ctx.drawImage(img, left + (size - img.width * fit) / 2, y + (size - img.height * fit) / 2, img.width * fit, img.height * fit)
      }
      ctx.shadowBlur = 6
      ctx.textAlign = 'right'
      text(String(levels[i]), left + size - 5, y + 20, `700 18px ${SERIF}`, '#ffe39a')
      ctx.textAlign = 'left'
    })
  }
  if (weapons.length) {
    text('ARMAS', x, 340, `600 17px ${SERIF}`, '#d0a24a')
    row(weapons, data.weapons.map((w) => w.level), 352, 78)
  }
  if (passives.length) {
    text('PASIVAS', x, 474, `600 17px ${SERIF}`, '#d0a24a')
    row(passives, data.passives.map((p) => p.level), 486, 64)
  }
  ctx.textAlign = 'right'
  text(location.host, W - 36, H - 34, `400 17px ${SERIF}`, '#b9ae9a')
  return canvas
}

export const cardBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, 'image/png'))
