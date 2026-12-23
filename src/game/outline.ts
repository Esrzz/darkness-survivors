// Contornos que cierran el paso, pegados al dibujo: las raíces de las arboledas y el pie de las piedras grandes. Son figuras
// cerradas; se dan por su borde de atrás y su borde de adelante, los dos de izquierda a derecha.

export type Points = readonly (readonly [number, number])[]
/** Dónde se apoya un dibujo, en píxeles de su recorte: hasta dónde se puede entrar por atrás y por adelante */
export interface Footing {
  back: Points
  front: Points
}

/** La figura en el mapa: sus vértices (en el sentido del reloj), lo recorrido hasta cada uno y su caja */
export interface Outline {
  x: number[]
  y: number[]
  along: number[]
  long: number
  left: number
  top: number
  right: number
  bottom: number
  /** La misma figura sin sus huecos (la suya, si no tiene): por acá la rodea el que persigue a alguien */
  hull?: Outline
}

/** La altura de un borde en `x` (null si no llega hasta ahí) */
function heightAt(line: Points, x: number): number | null {
  if (x < line[0][0] || x > line[line.length - 1][0]) return null
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]
    const [bx, by] = line[i]
    if (x <= bx) return bx === ax ? by : ay + ((by - ay) * (x - ax)) / (bx - ax)
  }
  return null
}

/** Junta varios apoyos ya ubicados en una sola figura: de atrás del todo hasta adelante del todo */
export function outlineOf(parts: readonly Footing[]): Outline {
  const xs = [...new Set(parts.flatMap(({ back, front }) => [...back, ...front].flatMap(([x]) => [x - 0.01, x, x + 0.01])))].sort((a, b) => a - b)
  const back: [number, number][] = []
  const front: [number, number][] = []
  for (const x of xs) {
    const tops = parts.map((p) => heightAt(p.back, x)).filter((v): v is number => v !== null)
    const bottoms = parts.map((p) => heightAt(p.front, x)).filter((v): v is number => v !== null)
    if (!tops.length || !bottoms.length) continue
    back.push([x, Math.min(...tops)])
    front.push([x, Math.max(...bottoms)])
  }
  // Primero se van los repetidos y después los que quedaron en medio de una recta
  const apart = [...back, ...front.reverse()].filter(([x, y], i, all) => {
    const [ax, ay] = all[(i + all.length - 1) % all.length]
    return Math.hypot(x - ax, y - ay) > 0.05
  })
  const points = apart.filter(([x, y], i) => {
    const [ax, ay] = apart[(i + apart.length - 1) % apart.length]
    const [bx, by] = apart[(i + 1) % apart.length]
    return Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) > 0.05 * Math.hypot(bx - ax, by - ay)
  })
  return { ...shape(points), hull: shape(hullOf(points)) }
}

function shape(points: Points): Outline {
  const x = points.map((p) => p[0])
  const y = points.map((p) => p[1])
  const along = [0]
  for (let i = 0; i < x.length; i++) along.push(along[i] + Math.hypot(x[(i + 1) % x.length] - x[i], y[(i + 1) % x.length] - y[i]))
  return { x, y, along, long: along[x.length], left: Math.min(...x), top: Math.min(...y), right: Math.max(...x), bottom: Math.max(...y) }
}

/** Sin huecos y en el mismo sentido (de izquierda a derecha por atrás y de vuelta por adelante) */
function hullOf(points: Points): Points {
  const half = (list: Points): (readonly [number, number])[] => {
    const out: (readonly [number, number])[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return [...half(sorted), ...half(sorted.reverse())]
}

/** El punto del borde más cercano: dónde está, cuánto se recorrió hasta él y a qué distancia (negativa si el punto está adentro) */
function nearest(o: Outline, px: number, py: number): { x: number; y: number; along: number; d: number } {
  let best = Infinity
  let [x, y, along] = [0, 0, 0]
  let inside = false
  const n = o.x.length
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1
    const [ax, ay, bx, by] = [o.x[i], o.y[i], o.x[j], o.y[j]]
    const lx = bx - ax
    const ly = by - ay
    const k = Math.max(0, Math.min(1, ((px - ax) * lx + (py - ay) * ly) / (lx * lx + ly * ly)))
    const qx = ax + lx * k
    const qy = ay + ly * k
    const d = (px - qx) ** 2 + (py - qy) ** 2
    if (d < best) [best, x, y, along] = [d, qx, qy, o.along[i] + (o.along[i + 1] - o.along[i]) * k]
    if (ay > py !== by > py && px < (lx * (py - ay)) / ly + ax) inside = !inside
  }
  return { x, y, along, d: inside ? -Math.sqrt(best) : Math.sqrt(best) }
}

const near = (o: Outline, x: number, y: number, pad: number): boolean => x > o.left - pad && x < o.right + pad && y > o.top - pad && y < o.bottom + pad

export const within = (o: Outline, x: number, y: number, pad: number): boolean => near(o, x, y, pad) && nearest(o, x, y).d < pad

/** Lo que falta recorrer por el borde de un punto al otro, por el lado más corto (negativo: al revés) */
function gapOf(o: Outline, from: number, to: number): number {
  const way = to - from
  return way > o.long / 2 ? way - o.long : way < -o.long / 2 ? way + o.long : way
}

/** Desde esta distancia por el borde, el que persigue a alguien metido en un hueco entra a buscarlo */
const MOUTH = 90

/** Saca un punto de la figura: igual que `ashore` de obstacles.ts, siguiendo el borde por el lado más corto */
export function pushOut(o: Outline, at: { x: number; y: number }, feet: number, pad: number, toward?: { x: number; y: number }, move = 0, side = 1): boolean {
  const x = at.x
  const y = at.y + feet
  if (!near(o, x, y, pad)) return false
  const { hull } = o
  if (hull && toward && move > 0) {
    const q = nearest(hull, x, y)
    if (q.d >= pad) return false
    const goal = nearest(hull, toward.x, toward.y + feet)
    if (goal.d >= 0 || Math.abs(gapOf(hull, q.along, goal.along)) > MOUTH) {
      // Metido en un hueco: sale derecho hacia afuera, sin volver a buscar en línea recta al que persigue
      if (q.d < pad - move * 2.5) {
        const away = beside(hull, q.along, pad)
        const back = Math.hypot(toward.x - at.x, toward.y - at.y) || 1
        const px = x - ((toward.x - at.x) / back) * move
        const py = y - ((toward.y - at.y) / back) * move
        const far = Math.hypot(away.x - px, away.y - py) || 1
        at.x = px + ((away.x - px) / far) * move
        at.y = py + ((away.y - py) / far) * move - feet
        pushOut(o, at, feet, pad)
        return true
      }
      return pushOut(hull, at, feet, pad, toward, move, side)
    }
  }
  const q = nearest(o, x, y)
  if (q.d >= pad) return false
  if (toward && move > 0) {
    // Ya dio un paso derecho hacia él: se sigue el borde desde donde estaba antes de darlo (en los huecos entre dos raíces, si
    // no, cada paso lo volvería a meter en el mismo)
    const far = Math.hypot(toward.x - at.x, toward.y - at.y) || 1
    const { along } = nearest(o, x - ((toward.x - at.x) / far) * move, y - ((toward.y - at.y) / far) * move)
    const way = gapOf(o, along, nearest(o, toward.x, toward.y + feet).along)
    // Justo del otro lado, cada uno elige por dónde dar la vuelta
    const sign = Math.abs(way) > o.long * 0.46 ? side : Math.sign(way)
    let to = Math.min(Math.abs(way), move)
    let spot = beside(o, along + sign * to, pad)
    // En un hueco, hasta salir de encima del otro lado (y que lo más cercano ya sea lo que sigue, no lo que quedó atrás)
    const stuck = () => {
      const now = nearest(o, spot.x, spot.y)
      let gain = (now.along - along) * sign
      if (gain < -o.long / 2) gain += o.long
      return now.d < pad - 0.5 || gain < to * 0.5
    }
    for (let i = 0; i < 16 && stuck(); i++) spot = beside(o, along + sign * (to += 2), pad)
    // …y un poco más, para no volver a caer en él
    if (to > move + 1) spot = beside(o, along + sign * (to + 5), pad)
    at.x = spot.x
    at.y = spot.y - feet
  } else if (Math.abs(q.d) > 0.01) {
    // Derecho hacia afuera desde el borde
    const k = pad / q.d
    at.x = q.x + (x - q.x) * k
    at.y = q.y + (y - q.y) * k - feet
  } else {
    const spot = beside(o, q.along, pad)
    at.x = spot.x
    at.y = spot.y - feet
  }
  return true
}

/** El punto que queda a `pad` del borde, por afuera, habiéndolo recorrido hasta `along` */
function beside(o: Outline, along: number, pad: number): { x: number; y: number } {
  const n = o.x.length
  const at = ((along % o.long) + o.long) % o.long
  const i = edgeAt(o, at)
  const long = o.along[i + 1] - o.along[i]
  const ux = (o.x[(i + 1) % n] - o.x[i]) / long
  const uy = (o.y[(i + 1) % n] - o.y[i]) / long
  const k = at - o.along[i]
  return { x: o.x[i] + ux * k + uy * pad, y: o.y[i] + uy * k - ux * pad }
}

function edgeAt(o: Outline, along: number): number {
  let i = 0
  while (i < o.x.length - 1 && o.along[i + 1] <= along) i++
  return i
}
