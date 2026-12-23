import { FRAME_HEIGHT, FRAME_WIDTH, loadPlayerSheet } from './sprite'
import { SHARP } from './sharpen'

let worker: Worker | null = null
let count = 0
const waiting = new Map<number, (out: Uint8ClampedArray | null) => void>()

function ask(pixels: Uint8ClampedArray, w: number, h: number): Promise<Uint8ClampedArray | null> {
  return new Promise((resolve) => {
    try {
      if (!worker) {
        worker = new Worker(new URL('./sharpenWorker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }: MessageEvent<{ id: number; out: Uint8ClampedArray }>) => {
          waiting.get(data.id)?.(data.out)
          waiting.delete(data.id)
        }
        worker.onerror = () => {
          for (const done of waiting.values()) done(null)
          waiting.clear()
          worker = null
        }
      }
      waiting.set(++count, resolve)
      worker.postMessage({ id: count, pixels, w, h }, [pixels.buffer as ArrayBuffer])
    } catch {
      resolve(null)
    }
  })
}

/** Las últimas que se armaron (cada una ocupa unos 4 MB) */
const KEEP = 6
const made = new Map<string, Promise<HTMLCanvasElement | null>>()

/** La hoja del personaje `SHARP` veces más grande, para mostrarlo en grande: solo el cuadro quieto o también la caminata. Null si el navegador no puede. */
export function loadSharpSheet(character: string, look: string, walking: boolean): Promise<HTMLCanvasElement | null> {
  const key = `${character}|${look}|${walking}`
  const old = made.get(key)
  if (old) {
    made.delete(key)
    made.set(key, old)
    return old
  }
  const pending = (async () => {
    const sheet = await loadPlayerSheet(character, look)
    const w = walking ? sheet.width : Math.ceil(FRAME_WIDTH)
    const out = await ask(sheet.getContext('2d')!.getImageData(0, 0, w, FRAME_HEIGHT).data, w, FRAME_HEIGHT)
    if (!out) return null
    const canvas = document.createElement('canvas')
    canvas.width = w * SHARP
    canvas.height = FRAME_HEIGHT * SHARP
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(canvas.width, canvas.height)
    image.data.set(out)
    ctx.putImageData(image, 0, 0)
    return canvas
  })()
  made.set(key, pending)
  pending.then((canvas) => canvas ?? made.delete(key), () => made.delete(key))
  if (made.size > KEEP) made.delete(made.keys().next().value!)
  return pending
}
