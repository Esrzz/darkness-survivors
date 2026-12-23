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
  type RoomMapId,
  type RoomPlayer,
  type RoomState,
  type ServerMessage,
} from '../shared/room'
import { Accounts } from './accounts'
import { Gold } from './gold'
import { dailyBoard, dayOf } from '../shared/daily'
import { isBoard, RANKING_MAX_TIME, RANKING_PAGE, RANKING_SIZE, type RankingBoard, type RankingEntry, type RankingMode, type RankingPlayer, type RankingResult, type RankingStanding, type RankingSubmit } from '../shared/ranking'

import { DEMO_MAP } from '../shared/full'
import { profileRef } from '../shared/profile'
import { itchOwner } from './itch'

export { Accounts, Gold }

interface Env {
  ASSETS: Fetcher
  ROOMS: DurableObjectNamespace<Room>
  /** Uno solo para todo el juego: los tiempos de cada mapa */
  RANKING: DurableObjectNamespace<Ranking>
  /** Uno solo: el oro que da o quita el desarrollador, en vivo */
  GOLD: DurableObjectNamespace<Gold>
  /** Uno solo: las cuentas propias y el guardado del progreso de todas */
  ACCOUNTS: DurableObjectNamespace<Accounts>
  GAMING_ZONE_API?: string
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
  /** Id del anfitrión (para dar la sala aunque esté reconectándose) */
  hostId?: string
  /** Partida en curso: quiénes la empezaron (pueden volver a entrar si se les corta), el mapa y la sala al empezar */
  roster?: string[]
  map?: string
  startState?: RoomState
  /** Cuándo se le cortó la conexión al anfitrión (se lo espera un rato antes de cerrar) */
  hostGoneAt?: number
  /** La partida terminó y todavía no volvieron a la sala ni empezaron otra */
  finished?: boolean
  /** A quiénes sacó el anfitrión: no pueden volver a entrar */
  banned?: string[]
}

/** Lo que cada conexión lleva pegado: el jugador */
interface Seat extends RoomPlayer {
  host: boolean
  joined: number
}

/** Una sala vacía o abandonada se borra pasado este tiempo */
const ROOM_IDLE_MS = 10 * 60 * 1000
/** Lo que se espera al anfitrión si se le corta la conexión, antes de cerrar la sala */
const HOST_GRACE_MS = 60 * 1000

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH))
  return Array.from(bytes, (b) => ROOM_CODE_LETTERS[b % ROOM_CODE_LETTERS.length]).join('')
}

/** Texto corto y limpio (nombres, ids) */
const clean = (value: string | null, max: number) => (value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)

/** Cuentas y guardado: la sesión va en `Authorization: Bearer …` */
async function account(request: Request, url: URL, env: Env): Promise<Response> {
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'))
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const body = request.method === 'POST' || request.method === 'PUT' ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {}
  const answer = (r: { ok: true; value: unknown } | { ok: false; error: string }) =>
    r.ok ? json(r.value) : json({ error: r.error }, r.error === 'session' ? 401 : r.error === 'locked' ? 429 : r.error === 'down' ? 503 : r.error === 'no-account' ? 404 : r.error === 'forbidden' || r.error === 'banned' ? 403 : 400)
  const path = url.pathname
  if (path === '/api/account/register' && request.method === 'POST') return answer(await accounts.register(body.name, body.password, body.email))
  if (path === '/api/account/login' && request.method === 'POST') return answer(await accounts.login(body.name, body.password))
  if (path === '/api/account/logout' && request.method === 'POST') return (await accounts.logout(token), new Response(null, { status: 204 }))
  if (path === '/api/account/me' && request.method === 'GET') return answer(await accounts.me(token))
  if (path === '/api/account/email' && request.method === 'POST') return answer(await accounts.setEmail(token, body.email))
  if (path === '/api/save' && request.method === 'GET') return answer(await accounts.getSave(token))
  if (path === '/api/save' && request.method === 'PUT') return answer(await accounts.putSave(token, body.data, body.version))
  if (path === '/api/support' && request.method === 'POST')
    return answer(await accounts.sendTicket(token, body.name, body.email, body.subject, body.message, body.kind, body.info, request.headers.get('CF-Connecting-IP') ?? ''))
  if (path === '/api/support/tickets' && request.method === 'GET') return answer(await accounts.listTickets(token))
  if (path === '/api/support/resolve' && request.method === 'POST') return answer(await accounts.resolveTicket(token, body.id, body.done))
  if (path === '/api/support/reply' && request.method === 'POST') return answer(await accounts.replyTicket(token, body.id, body.text, body.done))
  if (path === '/api/support/note' && request.method === 'POST') return answer(await accounts.noteTicket(token, body.id, body.note))
  if (path === '/api/support/mine' && request.method === 'GET') return answer(await accounts.myTickets(token))
  if (path === '/api/account/itch' && request.method === 'POST') {
    const who = await accounts.whoami(token)
    if (!who.ok) return answer(who)
    const gold = env.GOLD.get(env.GOLD.idFromName('global'))
    if (await gold.isBanned(who.value.id)) return answer({ ok: false, error: 'banned' })
    const bought = await itchOwner(body.code, body.verifier, url.origin)
    if (!bought.ok) return answer(bought)
    return (await gold.claimItch(who.value.id, who.value.name, bought.user)) === 'ok' ? json({ full: true }) : answer({ ok: false, error: 'used' })
  }
  if (path === '/api/support/seen' && request.method === 'POST') return answer(await accounts.seeTickets(token))
  return new Response('No existe', { status: 404 })
}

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
    const room = url.pathname.match(/^\/api\/rooms\/([A-Z]+)$/)
    if (room && request.method === 'GET') return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(`https://room/status?id=${encodeURIComponent(url.searchParams.get('id') ?? '')}`)
    if (url.pathname.startsWith('/api/account/') || url.pathname === '/api/save' || url.pathname.startsWith('/api/support')) return account(request, url, env)
    if (url.pathname === '/api/gold/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se espera un WebSocket', { status: 426 })
      return env.GOLD.get(env.GOLD.idFromName('global')).fetch(request)
    }
    const profile = url.pathname.match(/^\/api\/profile\/([0-9a-f]{24})$/)
    if (profile && request.method === 'GET') {
      const found = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global')).profile(profile[1])
      return found ? json(found) : json({ error: 'No existe.' }, 404)
    }
    const ranking = url.pathname.match(/^\/api\/ranking\/([a-z0-9-]+)$/)
    if (ranking) {
      const board = env.RANKING.get(env.RANKING.idFromName('global'))
      if (!isBoard(ranking[1])) return json({ error: 'Ese mapa no existe.' }, 404)
      if (request.method === 'GET') return json(await board.top(ranking[1]))
      if (request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as (Partial<RankingSubmit> & { mine?: unknown }) | null
        if (typeof body?.mine === 'string') return json(await board.standing(ranking[1], body.mine.slice(0, 64)))
        // En el ranking de lo que no está en la demo solo entran los que tienen el juego completo
        const daily = dailyBoard(ranking[1])
        if (body && ((ranking[1] !== DEMO_MAP && !daily?.free) || body.mode === 'grupo') && Array.isArray(body.players)) {
          const gold = env.GOLD.get(env.GOLD.idFromName('global'))
          const full = await Promise.all(body.players.slice(0, ROOM_MAX_PLAYERS).map((p) => gold.isFull(String(p?.id ?? ''))))
          if (full.includes(false)) return json({ error: 'No tiene el juego completo.' }, 403)
        }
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

    // ¿Puede volver a esta sala uno al que se le cerró la pestaña? (se pregunta antes de ofrecérselo)
    if (url.pathname === '/status') {
      const meta = await this.ctx.storage.get<Meta>('meta')
      const id = clean(url.searchParams.get('id'), 64)
      const seats = this.seats()
      const playing = !!meta?.started && !!meta.roster?.includes(id)
      const open = !!meta && !meta.banned?.includes(id) && (meta.started ? playing : meta.hostId === id || seats.some(({ seat }) => seat.host))
      return new Response(JSON.stringify({ open, playing: playing && !meta?.finished && meta?.hostId !== id, here: seats.some(({ seat }) => seat.id === id) }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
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
    if (!host && meta.banned?.includes(id)) return refuse('El anfitrión te sacó de esta sala.')
    // En plena partida solo vuelven a entrar los que la empezaron (se les cortó o recargaron la página)
    const rejoin = meta.started && !!meta.roster?.includes(id)
    if (!host && !rejoin && !others.some(({ seat }) => seat.host)) return refuse('La sala no existe.')
    if (meta.started && !rejoin) return refuse('La partida ya empezó.')
    // Jugar en red es del juego completo (los que ya estaban en la partida pueden volver)
    if (!rejoin) {
      const can = await this.env.GOLD.get(this.env.GOLD.idFromName('global')).canJoin(id, clean(url.searchParams.get('pass'), 64))
      if (can === 'demo') return refuse('Para jugar en red hace falta la versión completa.')
      if (can === 'pass') return refuse('Recargá la página para jugar en red.')
    }
    if (others.length >= ROOM_MAX_PLAYERS) return refuse('La sala está llena.')

    // Vuelve: se lleva lo que tenía (personaje y voto), así la sala lo sigue mostrando igual
    const before = this.seats().find(({ seat }) => seat.id === id)?.seat ?? meta.startState?.players.find((p) => p.id === id)
    // El mismo jugador desde otra pestaña (o una conexión vieja): se queda la conexión nueva
    for (const { ws, seat } of this.seats()) if (seat.id === id) ws.close(4000, 'reemplazada')
    this.ctx.acceptWebSocket(server)
    const seat: Seat = {
      id,
      name,
      color: clean(url.searchParams.get('color'), 24) || before?.color || 'rojo',
      character: rejoin ? (before?.character ?? null) : null,
      vote: rejoin ? (before?.vote ?? null) : null,
      host,
      ready: rejoin,
      joined: Date.now(),
    }
    // El anfitrión abrió el juego de nuevo: la partida la llevaba la pestaña que se cerró, así que todos vuelven a la sala
    if (host && meta.started && url.searchParams.get('back') !== '1') {
      meta.started = false
      delete meta.roster
      delete meta.startState
      delete meta.map
      await this.ctx.storage.put('meta', meta)
      seat.ready = false
      for (const { ws, seat: s } of this.seats()) if (s.id !== id) ws.serializeAttachment({ ...s, ready: false } satisfies Seat)
      server.serializeAttachment(seat)
      this.send({ t: 'lobby', state: await this.state() }, server)
    }
    server.serializeAttachment(seat)
    if (host && (meta.hostId !== id || meta.hostGoneAt)) {
      meta.hostId = id
      delete meta.hostGoneAt
      await this.ctx.storage.put('meta', meta)
    }
    await this.broadcast()
    // Entró de nuevo desde Multijugador (no es la reconexión automática de una partida abierta): se le da la partida
    if (rejoin && url.searchParams.get('back') !== '1' && meta.startState && meta.map && !meta.finished) {
      server.send(JSON.stringify({ t: 'start', map: meta.map as RoomMapId, state: meta.startState } satisfies ServerMessage))
    }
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
      case 'ready':
        if (meta.started) return
        seat.ready = !!msg.on && !!seat.character && !!seat.vote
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
        if (startProblem(state, true) || !map) return
        meta.started = true
        meta.finished = false
        Object.assign(meta, { roster: state.players.map((p) => p.id), map, startState: state })
        await this.ctx.storage.put('meta', meta)
        this.send({ t: 'start', map, state })
        return
      }
      case 'over':
        if (!seat.host || !meta.started) return
        meta.finished = true
        await this.ctx.storage.put('meta', meta)
        return
      case 'again': {
        if (!meta.started) return
        const state = await this.state()
        const map = winningMap(state.players)
        if (startProblem(state) || !map) return
        Object.assign(meta, { finished: false, roster: state.players.map((p) => p.id), map, startState: state })
        await this.ctx.storage.put('meta', meta)
        this.send({ t: 'start', map, state })
        return
      }
      case 'lobby':
        if (!meta.started) return
        meta.started = false
        delete meta.roster
        delete meta.startState
        await this.ctx.storage.put('meta', meta)
        // De vuelta en la sala, cada uno avisa de nuevo que está listo
        for (const { ws: other, seat: s } of this.seats()) other.serializeAttachment({ ...s, ready: false } satisfies Seat)
        this.send({ t: 'lobby', state: await this.state() })
        return
      case 'leave':
        if (seat.host) {
          await this.closeRoom('El anfitrión cerró la sala.', ws)
          return
        }
        if (meta.roster?.includes(seat.id)) {
          meta.roster = meta.roster.filter((x) => x !== seat.id)
          await this.ctx.storage.put('meta', meta)
        }
        this.send({ t: 'left', id: seat.id }, ws)
        return
      case 'kick': {
        if (!seat.host || typeof msg.id !== 'string' || msg.id === seat.id) return
        if (!meta.started) {
          meta.banned = [...(meta.banned ?? []), msg.id].slice(-50)
          await this.ctx.storage.put('meta', meta)
        }
        if (meta.roster?.includes(msg.id)) {
          meta.roster = meta.roster.filter((x) => x !== msg.id)
          await this.ctx.storage.put('meta', meta)
        }
        for (const { ws: other, seat: s } of this.seats()) {
          if (s.id !== msg.id) continue
          other.send(JSON.stringify({ t: 'closed', reason: meta.started ? 'La partida siguió sin vos.' : 'El anfitrión te sacó de la sala.' } satisfies ServerMessage))
          other.close(1000, 'afuera')
        }
        if (!meta.started) await this.broadcast()
        return
      }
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
    const meta = await this.ctx.storage.get<Meta>('meta')
    const seats = this.seats()
    if (meta?.hostGoneAt && !seats.some(({ seat }) => seat.host)) {
      const left = meta.hostGoneAt + HOST_GRACE_MS - Date.now()
      if (left <= 1000) await this.closeRoom('Se perdió la conexión con el anfitrión.')
      else await this.ctx.storage.setAlarm(Date.now() + left)
      return
    }
    if (seats.length) await this.ctx.storage.setAlarm(Date.now() + ROOM_IDLE_MS)
    else await this.ctx.storage.deleteAll()
  }

  /** Avisa a todos (menos a `except`) que la sala se cerró y la borra */
  private async closeRoom(reason: string, except?: WebSocket): Promise<void> {
    for (const { ws } of this.seats()) {
      if (ws === except) continue
      ws.send(JSON.stringify({ t: 'closed', reason } satisfies ServerMessage))
      ws.close(1000, 'cerrada')
    }
    await this.ctx.storage.deleteAll()
  }

  /**
   * Si a un invitado se le corta, los demás ven que se fue. Al anfitrión se lo espera un rato, en la sala o en plena
   * partida: puede reconectarse (si sale con Salir, la sala se cierra en el acto: ver `leave` en los mensajes).
   */
  private async leave(ws: WebSocket): Promise<void> {
    const seat = ws.deserializeAttachment() as Seat | null
    const rest = this.seats().filter((s) => s.ws !== ws)
    const meta = await this.ctx.storage.get<Meta>('meta')
    if (!meta) return
    if (seat?.host && !rest.some(({ seat: s }) => s.host)) {
      meta.hostGoneAt = Date.now()
      await this.ctx.storage.put('meta', meta)
      await this.ctx.storage.setAlarm(Date.now() + HOST_GRACE_MS)
    } else if (!rest.length && !meta.started && !meta.hostGoneAt) {
      await this.ctx.storage.deleteAll()
      return
    }
    if (rest.length) this.broadcast(ws)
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
      hostId: seats.find((s) => s.seat.host)?.seat.id ?? meta?.hostId ?? '',
      sharedPause: meta?.sharedPause ?? false,
      players: seats.map(({ seat }) => ({ id: seat.id, name: seat.name, character: seat.character, color: seat.color, vote: seat.vote, ready: seat.ready ?? false })),
    }
  }

  private send(msg: ServerMessage, except?: WebSocket): void {
    const text = JSON.stringify(msg)
    for (const { ws } of this.seats()) if (ws !== except) ws.send(text)
  }

  private async broadcast(except?: WebSocket): Promise<void> {
    const state = await this.state(except)
    this.send({ t: 'state', state }, except)
  }
}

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
    // Ids de los jugadores (para poder borrarle los tiempos a alguien); los tiempos de antes no los tienen
    if (!ctx.storage.sql.exec<{ name: string }>('PRAGMA table_info(runs)').toArray().some((c) => c.name === 'ids')) ctx.storage.sql.exec("ALTER TABLE runs ADD COLUMN ids TEXT NOT NULL DEFAULT '[]'")
  }

  /** Borra los tiempos donde jugó esa cuenta (los de antes, que no guardaban ids, por su nombre) */
  async removePlayer(id: string, name: string): Promise<void> {
    const rows = this.ctx.storage.sql.exec<{ id: number; players: string; ids: string }>('SELECT id, players, ids FROM runs').toArray()
    for (const row of rows) {
      const ids = JSON.parse(row.ids) as string[]
      const names = (JSON.parse(row.players) as { name: string }[]).map((p) => p.name)
      if (ids.includes(id) || (!ids.length && name && names.includes(name))) this.ctx.storage.sql.exec('DELETE FROM runs WHERE id = ?', row.id)
    }
  }

  /** Con la referencia al perfil de cada jugador (los tiempos de antes no la tienen); los ids no se muestran */
  private async list(map: string, mode: RankingMode, limit = RANKING_SIZE): Promise<RankingEntry[]> {
    const rows = this.ctx.storage.sql
      .exec<{ time: number; players: string; at: number; ids: string }>('SELECT time, players, at, ids FROM runs WHERE map = ? AND mode = ? ORDER BY time DESC, at ASC LIMIT ?', map, mode, limit)
      .toArray()
    return Promise.all(
      rows.map(async (row) => {
        const ids = JSON.parse(row.ids) as string[]
        const players = JSON.parse(row.players) as RankingPlayer[]
        return { time: row.time, at: row.at, players: await Promise.all(players.map(async (p, i) => (ids[i] ? { ...p, ref: await profileRef(ids[i]) } : p))) }
      }),
    )
  }

  async top(map: string): Promise<RankingBoard> {
    return { solo: await this.list(map, 'solo'), grupo: await this.list(map, 'grupo') }
  }

  /** El mejor tiempo de esa cuenta y su puesto (los tiempos viejos, que no guardaban ids, no se encuentran) */
  async standing(map: string, id: string): Promise<RankingStanding> {
    const find = (mode: RankingMode) => {
      const rows = this.ctx.storage.sql.exec<{ time: number; ids: string }>('SELECT time, ids FROM runs WHERE map = ? AND mode = ? ORDER BY time DESC, at ASC LIMIT ?', map, mode, RANKING_SIZE).toArray()
      const index = rows.findIndex((row) => (JSON.parse(row.ids) as string[]).includes(id))
      return index < 0 ? null : { position: index + 1, time: rows[index].time }
    }
    return { solo: find('solo'), grupo: find('grupo') }
  }

  async submit(run: RankingSubmit): Promise<RankingResult | null> {
    const mode = run.mode
    const time = Math.round(Number(run.time) * 10) / 10
    const players = Array.isArray(run.players) ? run.players : []
    const size = mode === 'solo' ? players.length === 1 : mode === 'grupo' ? players.length >= 2 && players.length <= ROOM_MAX_PLAYERS : false
    const daily = dailyBoard(run.map)
    // El desafío: solo, con el personaje que toca y el mismo día (o el anterior, si la partida cruzó la medianoche)
    if (daily && (mode !== 'solo' || players[0]?.character !== daily.character || ![dayOf(), dayOf(Date.now() - 24 * 60 * 60 * 1000)].includes(daily.day))) return null
    if (!isBoard(run.map) || !size || !Number.isFinite(time) || time <= 0 || time > RANKING_MAX_TIME) return null
    const cleanPlayers = players.map((p) => ({ name: clean(String(p?.name ?? ''), 32), character: clean(String(p?.character ?? ''), 24), color: clean(String(p?.color ?? ''), 24), id: clean(String(p?.id ?? ''), 64) }))
    if (cleanPlayers.some((p) => !p.name || !p.id || p.id.startsWith('guest-'))) return null
    const shown = cleanPlayers.map(({ name, character, color }) => ({ name, character, color }))
    const at = Date.now()
    this.ctx.storage.sql.exec('INSERT INTO runs (map, mode, time, players, at, ids) VALUES (?, ?, ?, ?, ?, ?)', run.map, mode, time, JSON.stringify(shown), at, JSON.stringify(cleanPlayers.map((p) => p.id)))
    if (daily) {
      // Cada uno figura una sola vez, con su mejor tiempo; los de hace más de dos semanas se borran
      this.ctx.storage.sql.exec('DELETE FROM runs WHERE map = ? AND ids = ? AND id NOT IN (SELECT id FROM runs WHERE map = ? AND ids = ? ORDER BY time DESC, at ASC LIMIT 1)', run.map, JSON.stringify([cleanPlayers[0].id]), run.map, JSON.stringify([cleanPlayers[0].id]))
      this.ctx.storage.sql.exec("DELETE FROM runs WHERE map LIKE 'dia-%' AND map < ?", `dia-${dayOf(at - 14 * 24 * 60 * 60 * 1000)}`)
    }
    const better = this.ctx.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM runs WHERE map = ? AND mode = ? AND (time > ? OR (time = ? AND at < ?))', run.map, mode, time, time, at).one().n
    this.ctx.storage.sql.exec(
      'DELETE FROM runs WHERE map = ? AND mode = ? AND id NOT IN (SELECT id FROM runs WHERE map = ? AND mode = ? ORDER BY time DESC, at ASC LIMIT ?)',
      run.map, mode, run.map, mode, RANKING_SIZE,
    )
    return { position: better < RANKING_SIZE ? better + 1 : null, top: await this.list(run.map, mode, RANKING_PAGE) }
  }
}
