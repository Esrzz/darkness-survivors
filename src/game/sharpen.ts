/**
 * Agranda un dibujo sin que quede borroso: lo estira con curvas suaves y después afina los bordes (filtro de choque), que
 * es lo que mejor le va a un dibujo de contornos marcados. Lento para la pantalla: corre en `sharpenWorker.ts`.
 */

/** Cuántas veces más grande queda */
export const SHARP = 3
const PASSES = 6
const EDGE = 0.21

/** Interpolación cúbica: los pesos de los 4 puntos de alrededor */
function cubic(t: number): [number, number, number, number] {
  const a = -0.5
  const near = (x: number) => (a + 2) * x * x * x - (a + 3) * x * x + 1
  const far = (x: number) => a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a
  return [far(1 + t), near(t), near(1 - t), far(2 - t)]
}

function enlarge(src: Float32Array, w: number, h: number): Float32Array {
  const W = w * SHARP
  const H = h * SHARP
  const wide = new Float32Array(W * h * 4)
  const out = new Float32Array(W * H * 4)
  const at = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : v)
  for (let x = 0; x < W; x++) {
    const p = (x + 0.5) / SHARP - 0.5
    const i = Math.floor(p)
    const k = cubic(p - i)
    const cols = [-1, 0, 1, 2].map((d) => at(i + d, w - 1) * 4)
    for (let y = 0; y < h; y++)
      for (let c = 0; c < 4; c++) {
        const line = y * w * 4 + c
        wide[(y * W + x) * 4 + c] = src[line + cols[0]] * k[0] + src[line + cols[1]] * k[1] + src[line + cols[2]] * k[2] + src[line + cols[3]] * k[3]
      }
  }
  for (let y = 0; y < H; y++) {
    const p = (y + 0.5) / SHARP - 0.5
    const i = Math.floor(p)
    const k = cubic(p - i)
    const [r0, r1, r2, r3] = [-1, 0, 1, 2].map((d) => at(i + d, h - 1) * W * 4)
    for (let x = 0; x < W * 4; x++) out[y * W * 4 + x] = Math.min(255, Math.max(0, wide[r0 + x] * k[0] + wide[r1 + x] * k[1] + wide[r2 + x] * k[2] + wide[r3 + x] * k[3]))
  }
  return out
}

/** Desenfoque de `side` puntos a cada lado; `n` canales */
function blur(src: Float32Array, out: Float32Array, tmp: Float32Array, w: number, h: number, n: number, kernel: number[]): void {
  const side = kernel.length - 1
  const pass = (from: Float32Array, to: Float32Array, step: number, max: (i: number) => number, pos: (i: number) => number) => {
    for (let i = 0; i < w * h; i++) {
      const p = pos(i)
      const last = max(i)
      for (let c = 0; c < n; c++) {
        let sum = from[i * n + c] * kernel[0]
        for (let d = 1; d <= side; d++) sum += (from[(i - Math.min(d, p) * step) * n + c] + from[(i + Math.min(d, last - p) * step) * n + c]) * kernel[d]
        to[i * n + c] = sum
      }
    }
  }
  pass(src, tmp, 1, () => w - 1, (i) => i % w)
  pass(tmp, out, w, () => h - 1, (i) => (i / w) | 0)
}

const gauss = (sigma: number, side: number): number[] => {
  const k = Array.from({ length: side + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)))
  const sum = k[0] + 2 * k.slice(1).reduce((a, b) => a + b, 0)
  return k.map((v) => v / sum)
}

/** `pixels`: RGBA de w × h. Devuelve el RGBA de (w × SHARP) × (h × SHARP) */
export function sharpen(pixels: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  // Con el color multiplicado por la opacidad, los bordes no toman el color de lo transparente
  const flat = new Float32Array(pixels.length)
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3] / 255
    for (let c = 0; c < 3; c++) flat[i + c] = pixels[i + c] * a
    flat[i + 3] = pixels[i + 3]
  }
  const W = w * SHARP
  const H = h * SHARP
  const row = W * 4
  let now: Float32Array = enlarge(flat, w, h)
  let next: Float32Array = new Float32Array(now.length)
  const soft = new Float32Array(now.length)
  const tmp = new Float32Array(now.length)
  const light = new Float32Array(W * H)
  const smooth = new Float32Array(W * H)
  const wide = gauss(1, 3)
  const thin = gauss(0.5, 1)
  for (let pass = 0; pass < PASSES; pass++) {
    for (let i = 0, j = 0; i < light.length; i++, j += 4) light[i] = now[j] * 0.3 + now[j + 1] * 0.5 + now[j + 2] * 0.2 + now[j + 3] * 0.6
    blur(light, smooth, tmp, W, H, 1, wide)
    next.set(now)
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x
        const gx = (smooth[i + 1] - smooth[i - 1]) / 2
        const gy = (smooth[i + W] - smooth[i - W]) / 2
        const m = gx * gx + gy * gy
        if (m < 0.01) continue
        const xx = smooth[i + 1] - 2 * smooth[i] + smooth[i - 1]
        const yy = smooth[i + W] - 2 * smooth[i] + smooth[i - W]
        const xy = (smooth[i + W + 1] - smooth[i + W - 1] - smooth[i - W + 1] + smooth[i - W - 1]) / 4
        // De qué lado del borde está: hacia el claro o hacia el oscuro
        const push = Math.tanh(((gx * gx * xx + 2 * gx * gy * xy + gy * gy * yy) / m) * 1.2)
        const sign = push < 0 ? 1 : -1
        const j = i * 4
        for (let c = j; c < j + 4; c++) {
          const v = now[c]
          const l = Math.max(0, (now[c - 4] - v) * sign)
          const r = Math.max(0, (now[c + 4] - v) * sign)
          const u = Math.max(0, (now[c - row] - v) * sign)
          const d = Math.max(0, (now[c + row] - v) * sign)
          next[c] = v - push * EDGE * Math.sqrt(l * l + r * r + u * u + d * d)
        }
      }
    // Un poco de suavidad para que las curvas no queden escalonadas
    blur(next, soft, tmp, W, H, 4, thin)
    for (let i = 0; i < next.length; i++) next[i] += (soft[i] - next[i]) * 0.08
    ;[now, next] = [next, now]
  }
  const out = new Uint8ClampedArray(now.length)
  for (let i = 0; i < now.length; i += 4) {
    const a = Math.min(255, Math.max(0, now[i + 3]))
    if (a < 1) continue
    for (let c = 0; c < 3; c++) out[i + c] = (now[i + c] * 255) / a
    out[i + 3] = a
  }
  return out
}
