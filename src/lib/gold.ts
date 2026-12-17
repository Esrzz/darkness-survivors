/**
 * Oro en vivo: conexión con el Worker mientras el juego está abierto. Aplica en el momento lo que el desarrollador da o
 * quita, le informa cuánto hay y, al desarrollador, le trae la lista de usuarios (ver worker/gold.ts).
 */
import { useSyncExternalStore } from 'react'
import type { GoldClientMessage, GoldServerMessage, GoldUser } from '../../shared/gold'
import { applyGrant, onProgress, readProgress } from './progress'

const RETRY = [1000, 2000, 5000, 15000, 30000]
const PING_EVERY = 30_000
/** Las compras seguidas se informan juntas */
const REPORT_AFTER = 400

interface GoldState {
  connected: boolean
  users: GoldUser[]
}
let state: GoldState = { connected: false, users: [] }
let current: WebSocket | null = null
const listeners = new Set<() => void>()
const setState = (change: Partial<GoldState>) => {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
export const useGold = (): GoldState => useSyncExternalStore(subscribe, () => state)

/** Da (o quita, en negativo) oro a un usuario; false si no hay conexión */
export function giveGold(to: string, amount: number): boolean {
  if (!current || !state.connected) return false
  current.send(JSON.stringify({ t: 'give', to, amount } satisfies GoldClientMessage))
  return true
}

/** Abre la conexión de la cuenta y la mantiene; devuelve cómo cerrarla */
export function connectGold(account: { id: string; name: string }, token: string | null): () => void {
  let stopped = false
  let tries = 0
  let retry = 0
  let report = 0
  let ping = 0
  let alive = true
  let reported = -1
  let ws: WebSocket | null = null
  const send = (msg: GoldClientMessage) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  }
  const tellCoins = () => {
    const { coins } = readProgress(account.id)
    if (coins === reported || current !== ws || !state.connected) return
    reported = coins
    send({ t: 'coins', coins })
  }

  const open = () => {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const socket = new WebSocket(`${scheme}://${location.host}/api/gold/ws`)
    ws = socket
    // La sesión va en un mensaje, no en la dirección (que puede quedar anotada en registros)
    socket.onopen = () => {
      alive = true
      send(token ? { t: 'hello', token } : { t: 'hello', guest: { id: account.id, name: account.name } })
      ping = window.setInterval(() => {
        if (!alive) return socket.close()
        alive = false
        socket.send('ping')
      }, PING_EVERY)
    }
    socket.onmessage = (event) => {
      if (stopped) return
      alive = true
      if (event.data === 'pong') return
      const msg = JSON.parse(String(event.data)) as GoldServerMessage
      if (msg.t === 'ready') {
        tries = 0
        reported = -1
        current = socket
        setState({ connected: true })
        tellCoins()
      } else if (msg.t === 'grant') {
        reported = applyGrant(account.id, msg.id, msg.amount)
        send({ t: 'ack', id: msg.id, coins: reported })
      } else if (msg.t === 'users') setState({ users: msg.users })
      else if (msg.t === 'denied') stopped = true
    }
    socket.onclose = () => {
      window.clearInterval(ping)
      if (current === socket) {
        current = null
        setState({ connected: false })
      }
      if (!stopped) retry = window.setTimeout(open, RETRY[Math.min(tries++, RETRY.length - 1)])
    }
  }
  open()
  const off = onProgress(() => {
    window.clearTimeout(report)
    report = window.setTimeout(tellCoins, REPORT_AFTER)
  })

  return () => {
    stopped = true
    off()
    window.clearTimeout(retry)
    window.clearTimeout(report)
    window.clearInterval(ping)
    ws?.close()
    if (current === ws) current = null
    setState({ connected: false, users: [] })
  }
}
