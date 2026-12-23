// Conexiones directas entre navegadores (WebRTC), en estrella: el anfitrión se conecta con cada invitado y los invitados
// solo con el anfitrión. Para encontrarse usan la sala (RoomLink) y el STUN gratuito de Cloudflare. Cada conexión tiene
// dos canales: `ctrl` (todo llega y en orden: teclas, elecciones) y `fast` (puede perder alguno: el estado de la partida,
// que se manda muchas veces por segundo y solo importa el último).
import type { RoomLink } from './room'

const STUN: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]

/** Cada cuánto se piden de nuevo: las credenciales de TURN vencen a las tres horas */
const SERVERS_FOR = 2 * 60 * 60 * 1000

/**
 * Servidores para conectarse: el STUN y, si el Worker tiene la llave de TURN de Cloudflare, también TURN. El TURN es el
 * respaldo para quien no puede conectarse directo (CGNAT, redes que bloquean): el tráfico pasa por Cloudflare. El Worker
 * solo lo da a quien está en la sala; si no responde, se sigue solo con STUN.
 */
const askServers = (link: RoomLink): Promise<RTCIceServer[]> =>
  // Con tope de espera: si el Worker no contesta, no se queda "Conectando…" para siempre
  fetch('/api/ice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(link.proof), signal: AbortSignal.timeout(4000) })
    .then((res) => (res.ok ? (res.json() as Promise<{ iceServers?: RTCIceServer[] }>) : { iceServers: [] }))
    .then((data) => (data.iceServers?.length ? data.iceServers : STUN))
    .catch(() => STUN)

type Signal = { sdp: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit }

interface Peer {
  pc: RTCPeerConnection
  ctrl: RTCDataChannel | null
  fast: RTCDataChannel | null
  open: boolean
  /** Candidatos que llegaron antes que la descripción remota */
  pending: RTCIceCandidateInit[]
  /** Se cumple cuando `pc` ya existe (se crea después de tener los servidores ICE) */
  ready: Promise<void>
}

/** Reintentos del anfitrión cuando una conexión falla, y la espera entre ellos (crece con cada intento) */
const MAX_RETRIES = 4
const RETRY_DELAY = 1500
/** Bytes en espera en el canal rápido a partir de los cuales se saltea la foto (unas pocas fotos) */
const BUSY_BYTES = 64 * 1024

export interface MeshHandlers {
  onChange: () => void
  onMessage: (from: string, msg: unknown) => void
  onClose: (id: string) => void
}

export class Mesh {
  readonly myId: string
  readonly hostId: string
  private link: RoomLink
  private peers = new Map<string, Peer>()
  /** Jugadores de la sala (para reintentar con los que siguen) y reintentos hechos con cada uno */
  private roster: string[] = []
  private retries = new Map<string, number>()
  handlers: MeshHandlers

  constructor(link: RoomLink, myId: string, hostId: string, handlers: MeshHandlers) {
    this.link = link
    this.myId = myId
    this.hostId = hostId
    this.handlers = handlers
    // Los servidores ICE se piden ya (al entrar a la sala), así no demoran la primera conexión
    void this.servers()
  }

  private asked: { at: number; list: Promise<RTCIceServer[]> } | null = null
  private servers(): Promise<RTCIceServer[]> {
    if (!this.asked || Date.now() - this.asked.at > SERVERS_FOR) this.asked = { at: Date.now(), list: askServers(this.link) }
    return this.asked.list
  }

  get isHost(): boolean {
    return this.myId === this.hostId
  }

  /** ¿Ya está lista la conexión con este jugador? */
  isOpen(id: string): boolean {
    return this.peers.get(id)?.open ?? false
  }

  /** El anfitrión se conecta con los invitados nuevos y corta con los que se fueron. */
  sync(ids: string[]): void {
    if (!this.isHost) return
    this.roster = ids
    for (const id of ids) if (id !== this.myId && !this.peers.has(id)) void this.call(id)
    for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.drop(id)
  }

  /**
   * En plena partida: el anfitrión vuelve a llamar a los jugadores de la partida que están en la sala pero sin conexión
   * directa (se les cortó y volvieron). No corta a nadie.
   */
  reconnect(ids: string[]): void {
    if (!this.isHost) return
    for (const id of ids) {
      if (id === this.myId || this.peers.has(id)) continue
      if (!this.roster.includes(id)) this.roster = [...this.roster, id]
      this.retries.delete(id)
      void this.call(id)
    }
  }

  /** Mensaje de la sala con datos para armar la conexión */
  async signal(from: string, data: unknown): Promise<void> {
    const signal = data as Signal
    let peer = this.peers.get(from)
    if (!peer) {
      // Solo el anfitrión llama: un invitado acepta la llamada del anfitrión y nada más
      if (this.isHost || from !== this.hostId || !('sdp' in signal)) return
      peer = await this.create(from)
    } else if (!this.isHost && 'sdp' in signal && signal.sdp.type === 'offer' && peer.pc?.remoteDescription) {
      // El anfitrión volvió a llamar (reintento): se empieza de cero con una conexión nueva
      this.drop(from)
      peer = await this.create(from)
    }
    await peer.ready
    if (this.peers.get(from) !== peer) return
    try {
      if ('sdp' in signal) {
        await peer.pc.setRemoteDescription(signal.sdp)
        for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c)
        if (signal.sdp.type === 'offer') {
          await peer.pc.setLocalDescription(await peer.pc.createAnswer())
          this.link.send({ t: 'signal', to: from, data: { sdp: peer.pc.localDescription!.toJSON() } })
        }
      } else if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(signal.candidate)
      else peer.pending.push(signal.candidate)
    } catch {
      /* una señal vieja o repetida: se ignora */
    }
  }

  /** Manda un mensaje: un objeto viaja como JSON y un ArrayBuffer (las fotos), como bytes */
  send(to: string, msg: unknown, fast = false): void {
    const peer = this.peers.get(to)
    const channel = fast ? peer?.fast : peer?.ctrl
    if (channel?.readyState !== 'open') return
    try {
      if (msg instanceof ArrayBuffer) channel.send(msg)
      else channel.send(JSON.stringify(msg))
    } catch {
      /* el canal se está cerrando */
    }
  }

  /**
   * ¿El canal rápido con `to` tiene muchos bytes esperando salir? Entonces la red no da abasto y conviene saltear la
   * foto: si se siguen encolando, la demora crece y, al llenarse la cola, el navegador corta el canal.
   */
  busy(to: string): boolean {
    const channel = this.peers.get(to)?.fast
    return !!channel && channel.bufferedAmount > BUSY_BYTES
  }

  /** Lo manda a todos los conectados (el anfitrión: a cada invitado; un invitado: al anfitrión) */
  broadcast(msg: unknown, fast = false): void {
    for (const id of this.peers.keys()) this.send(id, msg, fast)
  }

  close(): void {
    for (const id of [...this.peers.keys()]) this.drop(id)
  }

  private async create(id: string): Promise<Peer> {
    // Se reserva el lugar antes de esperar los servidores, así una señal que llega mientras tanto no crea otra conexión
    // (espera a `ready` en vez de usar la conexión a medio armar)
    let done = () => {}
    const peer: Peer = { pc: null as unknown as RTCPeerConnection, ctrl: null, fast: null, open: false, pending: [], ready: new Promise<void>((r) => (done = r)) }
    this.peers.set(id, peer)
    const pc = new RTCPeerConnection({ iceServers: await this.servers() })
    peer.pc = pc
    done()
    pc.onicecandidate = (event) => {
      if (event.candidate) this.link.send({ t: 'signal', to: id, data: { candidate: event.candidate.toJSON() } })
    }
    pc.ondatachannel = (event) => this.attach(id, peer, event.channel)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed' && pc.connectionState !== 'closed') return
      if (this.peers.get(id)?.pc !== pc) return
      this.drop(id)
      // El anfitrión reintenta unas veces con los que siguen en la sala (una red que tarda o un corte corto)
      const tries = this.retries.get(id) ?? 0
      if (this.isHost && pc.connectionState === 'failed' && tries < MAX_RETRIES) {
        this.retries.set(id, tries + 1)
        window.setTimeout(() => {
          if (this.roster.includes(id) && !this.peers.has(id)) void this.call(id)
        }, RETRY_DELAY * (tries + 1))
      }
    }
    return peer
  }

  private async call(id: string): Promise<void> {
    const peer = await this.create(id)
    this.attach(id, peer, peer.pc.createDataChannel('ctrl'))
    this.attach(id, peer, peer.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }))
    await peer.pc.setLocalDescription(await peer.pc.createOffer())
    this.link.send({ t: 'signal', to: id, data: { sdp: peer.pc.localDescription!.toJSON() } })
  }

  private attach(id: string, peer: Peer, channel: RTCDataChannel): void {
    if (channel.label === 'fast') peer.fast = channel
    else peer.ctrl = channel
    const check = () => {
      const open = peer.ctrl?.readyState === 'open' && peer.fast?.readyState === 'open'
      if (open !== peer.open) {
        peer.open = open
        if (open) this.retries.delete(id)
        this.handlers.onChange()
      }
    }
    channel.onopen = check
    channel.onclose = () => {
      check()
      if (this.peers.get(id) === peer) this.drop(id)
    }
    channel.binaryType = 'arraybuffer'
    channel.onmessage = (event) => {
      try {
        this.handlers.onMessage(id, event.data instanceof ArrayBuffer ? event.data : JSON.parse(String(event.data)))
      } catch {
        /* mensaje roto: se ignora */
      }
    }
  }

  private drop(id: string): void {
    const peer = this.peers.get(id)
    if (!peer) return
    this.peers.delete(id)
    peer.pc?.close()
    this.handlers.onChange()
    this.handlers.onClose(id)
  }
}
