// Worker de Darkness Survivors: sirve el juego (dist/) y las salas de juego en red.
// Cada sala es un Durable Object (plan gratuito: con SQLite) que solo presenta a los jugadores: lleva quién está, qué
// personaje eligió cada uno y los votos, y les pasa los mensajes para conectarse directo entre ellos (WebRTC). La
// partida en sí va de navegador a navegador: el del anfitrión la corre y los demás le mandan sus teclas.
import { DurableObject } from 'cloudflare:workers'
import {
  ROOM_CODE_LENGTH,
  ROOM_CODE_LETTERS,
  ROOM_MAPS,
  ROOM_MAX_PLAYERS,
  startProblem,
  winningMap,
  type ClientMessage,
  type RoomPlayer,
  type RoomState,
  type ServerMessage,
} from '../shared/room'
import { isRankingMap, RANKING_MAX_TIME, RANKING_SIZE, type RankingBoard, type RankingEntry, type RankingMode, type RankingResult, type RankingSubmit } from '../shared/ranking'

interface Env {
  ASSETS: Fetcher
  ROOMS: DurableObjectNamespace<Room>
  /** Uno solo para todo el juego: los tiempos de cada mapa */
  RANKING: DurableObjectNamespace<Ranking>
  /** TURN de Cloudflare (opcional, como secretos del Worker): sin ellos, /api/ice devuelve solo el STUN */
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
}

const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }]
/** Lo que duran las credenciales de TURN que se reparten (una partida larga entra de sobra) */
const TURN_TTL = 6 * 60 * 60

/**
 * Servidores ICE para conectarse entre navegadores: STUN y, si hay llave de TURN, credenciales temporales de TURN de
 * Cloudflare (el respaldo para quien no puede conectarse directo). La llave nunca sale del Worker.
 */
async function iceServers(env: Env): Promise<unknown[]> {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return STUN
  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TURN_TTL }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return STUN
    const data = (await res.json()) as { iceServers?: { urls: string | string[]; username?: string; credential?: string } | { urls: string | string[]; username?: string; credential?: string }[] }
    const list = Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : []
    // El puerto 53 lo bloquean los navegadores: se saca para no esperar a que venza
    const servers = list
      .map((s) => ({ ...s, urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53(\?|$)/.test(u)) }))
      .filter((s) => s.urls.length)
    return servers.length ? [...STUN, ...servers] : STUN
  } catch {
    return STUN
  }
}

/** Lo que la sala guarda (sobrevive a que el objeto se duerma entre mensajes) */
interface Meta {
  code: string
  /** Solo quien creó la sala lo tiene: con él entra como anfitrión */
  hostKey: string
  sharedPause: boolean
  started: boolean
}

/** Lo que cada conexión lleva pegado: el jugador */
interface Seat extends RoomPlayer {
  host: boolean
  joined: number
}

/** Una sala vacía o abandonada se borra pasado este tiempo */
const ROOM_IDLE_MS = 10 * 60 * 1000

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH))
  return Array.from(bytes, (b) => ROOM_CODE_LETTERS[b % ROOM_CODE_LETTERS.length]).join('')
}

/** Texto corto y limpio (nombres, ids) */
const clean = (value: string | null, max: number) => (value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      // Se prueba con códigos al azar hasta dar con uno libre
      for (let i = 0; i < 5; i++) {
        const code = randomCode()
        const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://room/init', { method: 'POST', body: code })
        if (res.ok) return json({ code, key: await res.text() })
      }
      return json({ error: 'No se pudo crear la sala.' }, 503)
    }
    if (url.pathname === '/api/ice') return new Response(JSON.stringify({ iceServers: await iceServers(env) }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
    const match = url.pathname.match(/^\/api\/rooms\/([A-Z]+)\/ws$/)
    if (match) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se espera un WebSocket', { status: 426 })
      return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request)
    }
    const ranking = url.pathname.match(/^\/api\/ranking\/([a-z0-9-]+)$/)
    if (ranking) {
      const board = env.RANKING.get(env.RANKING.idFromName('global'))
      if (!isRankingMap(ranking[1])) return json({ error: 'Ese mapa no existe.' }, 404)
      if (request.method === 'GET') return json(await board.top(ranking[1]))
      if (request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as Partial<RankingSubmit> | null
        const result = body ? await board.submit({ ...body, map: ranking[1] } as RankingSubmit) : null
        return result ? json(result) : json({ error: 'Tiempo inválido.' }, 400)
      }
    }
    if (url.pathname.startsWith('/api/')) return new Response('No existe', { status: 404 })
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>

export class Room extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/init') {
      if (await this.ctx.storage.get<Meta>('meta')) return new Response('Ocupado', { status: 409 })
      const hostKey = crypto.randomUUID()
      await this.ctx.storage.put<Meta>('meta', { code: await request.text(), hostKey, sharedPause: false, started: false })
      await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_MS)
      return new Response(hostKey)
    }

    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]
    const meta = await this.ctx.storage.get<Meta>('meta')
    const id = clean(url.searchParams.get('id'), 64)
    const name = clean(url.searchParams.get('name'), 32)
    const host = !!meta && url.searchParams.get('key') === meta.hostKey
    const others = this.seats().filter(({ seat }) => seat.id !== id)
    const refuse = (reason: string) => {
      server.accept()
      server.send(JSON.stringify({ t: 'closed', reason } satisfies ServerMessage))
      server.close(1000, 'cerrada')
      return new Response(null, { status: 101, webSocket: client })
    }
    if (!meta || !id || !name) return refuse('La sala no existe.')
    if (!host && !others.some(({ seat }) => seat.host)) return refuse('La sala no existe.')
    if (meta.started) return refuse('La partida ya empezó.')
    if (others.length >= ROOM_MAX_PLAYERS) return refuse('La sala está llena.')

    // El mismo jugador desde otra pestaña: se queda la conexión nueva
    for (const { ws, seat } of this.seats()) if (seat.id === id) ws.close(4000, 'reemplazada')
    this.ctx.acceptWebSocket(server)
    const seat: Seat = { id, name, color: clean(url.searchParams.get('color'), 24) || 'rojo', character: null, vote: null, host, joined: Date.now() }
    server.serializeAttachment(seat)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 16_000) return
    let msg: ClientMessage
    try {
      msg = JSON.parse(raw) as ClientMessage
    } catch {
      return
    }
    const seat = ws.deserializeAttachment() as Seat
    const meta = await this.ctx.storage.get<Meta>('meta')
    if (!meta) return
    switch (msg.t) {
      case 'pick':
        if (meta.started || typeof msg.character !== 'string') return
        seat.character = clean(msg.character, 24)
        seat.color = clean(msg.color, 24) || seat.color
        ws.serializeAttachment(seat)
        this.broadcast()
        return
      case 'vote':
        if (meta.started || !ROOM_MAPS.some((m) => m.id === msg.map)) return
        seat.vote = msg.map
        ws.serializeAttachment(seat)
        this.broadcast()
        return
      case 'sharedPause':
        if (!seat.host || meta.started) return
        meta.sharedPause = !!msg.on
        await this.ctx.storage.put('meta', meta)
        this.broadcast()
        return
      case 'start': {
        if (!seat.host || meta.started) return
        const state = await this.state()
        const map = winningMap(state.players)
        if (startProblem(state) || !map) return
        meta.started = true
        await this.ctx.storage.put('meta', meta)
        this.send({ t: 'start', map, state })
        return
      }
      case 'again': {
        if (!meta.started) return
        const state = await this.state()
        const map = winningMap(state.players)
        if (startProblem(state) || !map) return
        this.send({ t: 'start', map, state })
        return
      }
      case 'lobby':
        if (!meta.started) return
        meta.started = false
        await this.ctx.storage.put('meta', meta)
        this.send({ t: 'lobby', state: await this.state() })
        return
      case 'signal': {
        const to = this.seats().find(({ seat: s }) => s.id === msg.to)
        to?.ws.send(JSON.stringify({ t: 'signal', from: seat.id, data: msg.data } satisfies ServerMessage))
        return
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.leave(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.leave(ws)
  }

  async alarm(): Promise<void> {
    if (this.seats().length) await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_MS)
    else await this.ctx.storage.deleteAll()
  }

  /** Si se va el anfitrión, la sala se cierra para todos; si no, los demás ven que se fue. */
  private async leave(ws: WebSocket): Promise<void> {
    const seat = ws.deserializeAttachment() as Seat | null
    const rest = this.seats().filter((s) => s.ws !== ws)
    if (seat?.host && !rest.some(({ seat: s }) => s.host)) {
      for (const { ws: other } of rest) {
        other.send(JSON.stringify({ t: 'closed', reason: 'El anfitrión cerró la sala.' } satisfies ServerMessage))
        other.close(1000, 'cerrada')
      }
      await this.ctx.storage.deleteAll()
      return
    }
    if (!rest.length) {
      await this.ctx.storage.deleteAll()
      return
    }
    this.broadcast(ws)
  }

  /** Conexiones abiertas con su jugador, en el orden en que entraron */
  private seats(): { ws: WebSocket; seat: Seat }[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
      .map((ws) => ({ ws, seat: ws.deserializeAttachment() as Seat }))
      .filter((s) => s.seat)
      .sort((a, b) => Number(b.seat.host) - Number(a.seat.host) || a.seat.joined - b.seat.joined)
  }

  private async state(except?: WebSocket): Promise<RoomState> {
    const meta = await this.ctx.storage.get<Meta>('meta')
    const seats = this.seats().filter((s) => s.ws !== except)
    return {
      code: meta?.code ?? '',
      hostId: seats.find((s) => s.seat.host)?.seat.id ?? '',
      sharedPause: meta?.sharedPause ?? false,
      players: seats.map(({ seat }) => ({ id: seat.id, name: seat.name, character: seat.character, color: seat.color, vote: seat.vote })),
    }
  }

  private send(msg: ServerMessage, except?: WebSocket): void {
    const text = JSON.stringify(msg)
    for (const { ws } of this.seats()) if (ws !== except) ws.send(text)
  }

  private broadcast(except?: WebSocket): void {
    this.state(except).then((state) => this.send({ t: 'state', state }, except))
  }
}

/** Se guardan hasta tantos tiempos por mapa y modo (el resto se borra) */
const RANKING_KEEP = 100

/**
 * Ranking de tiempos de todo el juego (un solo Durable Object, con SQLite). El juego manda el tiempo al terminar una
 * partida que cuenta (sin teclas de desarrollo y sin invitados); acá solo se revisa que tenga sentido.
 */
export class Ranking extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY AUTOINCREMENT, map TEXT NOT NULL, mode TEXT NOT NULL, time REAL NOT NULL, players TEXT NOT NULL, at INTEGER NOT NULL)',
    )
    ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS runs_board ON runs (map, mode, time DESC)')
  }

  private list(map: string, mode: RankingMode): RankingEntry[] {
    return this.ctx.storage.sql
      .exec<{ time: number; players: string; at: number }>('SELECT time, players, at FROM runs WHERE map = ? AND mode = ? ORDER BY time DESC, at ASC LIMIT ?', map, mode, RANKING_SIZE)
      .toArray()
      .map((row) => ({ time: row.time, players: JSON.parse(row.players), at: row.at }))
  }

  async top(map: string): Promise<RankingBoard> {
    return { solo: this.list(map, 'solo'), grupo: this.list(map, 'grupo') }
  }

  async submit(run: RankingSubmit): Promise<RankingResult | null> {
    const mode = run.mode
    const time = Math.round(Number(run.time) * 10) / 10
    const players = Array.isArray(run.players) ? run.players : []
    const size = mode === 'solo' ? players.length === 1 : mode === 'grupo' ? players.length >= 2 && players.length <= ROOM_MAX_PLAYERS : false
    if (!isRankingMap(run.map) || !size || !Number.isFinite(time) || time <= 0 || time > RANKING_MAX_TIME) return null
    const cleanPlayers = players.map((p) => ({ name: clean(String(p?.name ?? ''), 32), character: clean(String(p?.character ?? ''), 24), color: clean(String(p?.color ?? ''), 24), id: clean(String(p?.id ?? ''), 64) }))
    if (cleanPlayers.some((p) => !p.name || !p.id || p.id.startsWith('guest-'))) return null
    const shown = cleanPlayers.map(({ name, character, color }) => ({ name, character, color }))
    const at = Date.now()
    this.ctx.storage.sql.exec('INSERT INTO runs (map, mode, time, players, at) VALUES (?, ?, ?, ?, ?)', run.map, mode, time, JSON.stringify(shown), at)
    const better = this.ctx.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM runs WHERE map = ? AND mode = ? AND (time > ? OR (time = ? AND at < ?))', run.map, mode, time, time, at).one().n
    this.ctx.storage.sql.exec(
      'DELETE FROM runs WHERE map = ? AND mode = ? AND id NOT IN (SELECT id FROM runs WHERE map = ? AND mode = ? ORDER BY time DESC, at ASC LIMIT ?)',
      run.map, mode, run.map, mode, RANKING_KEEP,
    )
    return { position: better < RANKING_SIZE ? better + 1 : null, top: this.list(run.map, mode) }
  }
}
