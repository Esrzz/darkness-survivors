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
  onClosed: (reason: string) => void
}

/** Conexión abierta con una sala. Los manejadores se pueden cambiar (la sala pasa del modal a la partida). */
export class RoomLink {
  readonly code: string
  private ws: WebSocket
  private closedByMe = false
  private gotClosed = false
  handlers: RoomHandlers

  constructor(code: string, me: RoomMe, handlers: RoomHandlers, key?: string) {
    this.code = code
    this.handlers = handlers
    const params = new URLSearchParams({ id: me.id, name: me.name, color: me.color })
    if (key) params.set('key', key)
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    this.ws = new WebSocket(`${scheme}://${location.host}/api/rooms/${encodeURIComponent(code)}/ws?${params}`)
    this.ws.onmessage = (event) => {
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
      else if (msg.t === 'closed') {
        this.gotClosed = true
        this.handlers.onClosed(msg.reason)
      }
    }
    this.ws.onclose = () => {
      if (!this.closedByMe && !this.gotClosed) this.handlers.onClosed('Se perdió la conexión con la sala.')
    }
  }

  send(msg: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  close(): void {
    this.closedByMe = true
    this.ws.close()
  }
}
