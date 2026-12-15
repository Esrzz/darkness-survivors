// Conexión con la sala (el Worker): crear, entrar, elegir personaje, votar y comenzar. También pasa los mensajes para
// que los navegadores se conecten directo entre ellos (ver peers.ts).
import type { ClientMessage, RoomState, ServerMessage } from '../../shared/room'

export interface RoomMe {
  id: string
  name: string
  color: string
}

/** Crea una sala nueva: devuelve su código y la llave con la que se entra como anfitrión. */
export async function createRoom(): Promise<{ code: string; key: string }> {
  const res = await fetch('/api/rooms', { method: 'POST' })
  if (!res.ok) throw new Error('No se pudo crear la sala.')
  return (await res.json()) as { code: string; key: string }
}

export interface RoomHandlers {
  onState: (state: RoomState) => void
  onSignal: (from: string, data: unknown) => void
  onStart: (map: string, state: RoomState) => void
  /** Terminada la partida, todos vuelven a la sala */
  onLobby?: (state: RoomState) => void
  /** Un jugador salió de la partida a propósito */
  onLeft?: (id: string) => void
  onClosed: (reason: string) => void
}

/** En plena partida, si se corta la conexión con la sala se reintenta (cada vez esperando más) durante este tiempo */
const RECONNECT_FOR = 2 * 60 * 1000
const RECONNECT_DELAYS = [500, 1000, 2000, 4000, 8000]

/** Conexión abierta con una sala. Los manejadores se pueden cambiar (la sala pasa del modal a la partida). */
export class RoomLink {
  readonly code: string
  private ws!: WebSocket
  private params: URLSearchParams
  private closedByMe = false
  private gotClosed = false
  /** En plena partida: si se corta, se reconecta sola (true desde que empieza la partida) */
  keepAlive = false
  private lostAt = 0
  private tries = 0
  private retryTimer = 0
  handlers: RoomHandlers

  constructor(code: string, me: RoomMe, handlers: RoomHandlers, key?: string) {
    this.code = code
    this.handlers = handlers
    this.params = new URLSearchParams({ id: me.id, name: me.name, color: me.color })
    if (key) this.params.set('key', key)
    this.open()
  }

  /** ¿Está conectada con la sala ahora? */
  get connected(): boolean {
    return this.ws.readyState === WebSocket.OPEN
  }

  private open(back = false): void {
    const params = new URLSearchParams(this.params)
    if (back) params.set('back', '1')
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${scheme}://${location.host}/api/rooms/${encodeURIComponent(this.code)}/ws?${params}`)
    this.ws = ws
    ws.onopen = () => {
      this.tries = 0
      this.lostAt = 0
    }
    ws.onmessage = (event) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage
      } catch {
        return
      }
      if (msg.t === 'state') this.handlers.onState(msg.state)
      else if (msg.t === 'signal') this.handlers.onSignal(msg.from, msg.data)
      else if (msg.t === 'start') this.handlers.onStart(msg.map, msg.state)
      else if (msg.t === 'lobby') this.handlers.onLobby?.(msg.state)
      else if (msg.t === 'left') this.handlers.onLeft?.(msg.id)
      else if (msg.t === 'closed') {
        this.gotClosed = true
        this.handlers.onClosed(msg.reason)
      }
    }
    ws.onclose = (event) => {
      if (this.ws !== ws || this.closedByMe || this.gotClosed) return
      // Otra pestaña (o una reconexión) tomó este lugar en la sala: esta conexión queda sin uso
      if (event.code === 4000) return
      if (this.keepAlive) {
        const now = Date.now()
        if (!this.lostAt) this.lostAt = now
        if (now - this.lostAt < RECONNECT_FOR) {
          const delay = RECONNECT_DELAYS[Math.min(this.tries++, RECONNECT_DELAYS.length - 1)]
          this.retryTimer = window.setTimeout(() => !this.closedByMe && this.open(true), delay)
          return
        }
      }
      this.handlers.onClosed('Se perdió la conexión con la sala.')
    }
  }

  send(msg: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  /** Sale de la sala a propósito (los demás no lo esperan) */
  close(): void {
    this.closedByMe = true
    window.clearTimeout(this.retryTimer)
    this.send({ t: 'leave' })
    this.ws.close()
  }
}
