import { sharpen } from './sharpen'

/** Agranda los dibujos aparte, para que el menú no se trabe */
self.onmessage = ({ data: { id, pixels, w, h } }: MessageEvent<{ id: number; pixels: Uint8ClampedArray; w: number; h: number }>) => {
  const out = sharpen(pixels, w, h)
  ;(self as unknown as { postMessage: (m: unknown, t: Transferable[]) => void }).postMessage({ id, out }, [out.buffer as ArrayBuffer])
}
