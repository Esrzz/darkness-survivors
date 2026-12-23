// Topes para que nadie sature el servidor: por conexión a internet, por mensajes seguidos y por tamaño de lo que mandan.

/** La conexión de quien pide. En IPv6 cuenta la red (/64): cada casa tiene miles de direcciones */
export function ipOf(request: Request): string {
  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  if (!ip.includes(':')) return ip
  const [head, tail = ''] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  return [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right].slice(0, 4).join(':')
}

/** ¿Puede seguir? Sin el tope configurado (al probar en la computadora), siempre */
export const allowed = async (limit: RateLimit | undefined, key: string): Promise<boolean> => !limit || (await limit.limit({ key })).success

/** Lee el cuerpo cortando apenas se pasa de `max` bytes; null si se pasó. Lo que no es un objeto JSON cuenta como vacío */
export async function readBody(request: Request, max: number): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null
  if (!request.body) return {}
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    const body = JSON.parse(text + decoder.decode()) as unknown
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Mensajes seguidos de cada conexión: `burst` de golpe y después `perSecond`. Los que sobran no se atienden */
export class Flood {
  private seen = new WeakMap<WebSocket, { left: number; at: number; dropped: number }>()
  constructor(
    private burst: number,
    private perSecond: number,
  ) {}

  /** `drop`: este mensaje no se atiende; `cut`: manda tanto que hay que cortarle */
  check(ws: WebSocket): 'ok' | 'drop' | 'cut' {
    const now = Date.now()
    const s = this.seen.get(ws) ?? { left: this.burst, at: now, dropped: 0 }
    s.left = Math.min(this.burst, s.left + ((now - s.at) / 1000) * this.perSecond)
    s.at = now
    this.seen.set(ws, s)
    if (s.left >= 1) {
      s.left--
      return 'ok'
    }
    return ++s.dropped > this.burst * 3 ? 'cut' : 'drop'
  }
}
