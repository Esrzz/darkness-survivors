// Conexiones directas entre navegadores (WebRTC), en estrella: el anfitrión se conecta con cada invitado y los invitados
// solo con el anfitrión. Para encontrarse usan la sala (RoomLink) y el STUN gratuito de Cloudflare. Cada conexión tiene
// dos canales: `ctrl` (todo llega y en orden: teclas, elecciones) y `fast` (puede perder alguno: el estado de la partida,
// que se manda muchas veces por segundo y solo importa el último).
import type { RoomLink } from './room'

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]

type Signal = { sdp: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit }

interface Peer {
  pc: RTCPeerConnection
  ctrl: RTCDataChannel | null
  fast: RTCDataChannel | null
  open: boolean
  /** Candidatos que llegaron antes que la descripción remota */
  pending: RTCIceCandidateInit[]
}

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
  handlers: MeshHandlers

  constructor(link: RoomLink, myId: string, hostId: string, handlers: MeshHandlers) {
    this.link = link
    this.myId = myId
    this.hostId = hostId
    this.handlers = handlers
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
    for (const id of ids) if (id !== this.myId && !this.peers.has(id)) void this.call(id)
    for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.drop(id)
  }

  /** Mensaje de la sala con datos para armar la conexión */
  async signal(from: string, data: unknown): Promise<void> {
    const signal = data as Signal
    let peer = this.peers.get(from)
    if (!peer) {
      // Solo el anfitrión llama: un invitado acepta la llamada del anfitrión y nada más
      if (this.isHost || from !== this.hostId || !('sdp' in signal)) return
      peer = this.create(from)
    }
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

  send(to: string, msg: unknown, fast = false): void {
    const peer = this.peers.get(to)
    const channel = fast ? peer?.fast : peer?.ctrl
    if (channel?.readyState !== 'open') return
    try {
      channel.send(JSON.stringify(msg))
    } catch {
      /* el canal se está cerrando */
    }
  }

  /** Lo manda a todos los conectados (el anfitrión: a cada invitado; un invitado: al anfitrión) */
  broadcast(msg: unknown, fast = false): void {
    for (const id of this.peers.keys()) this.send(id, msg, fast)
  }

  close(): void {
    for (const id of [...this.peers.keys()]) this.drop(id)
  }

  private create(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
    const peer: Peer = { pc, ctrl: null, fast: null, open: false, pending: [] }
    this.peers.set(id, peer)
    pc.onicecandidate = (event) => {
      if (event.candidate) this.link.send({ t: 'signal', to: id, data: { candidate: event.candidate.toJSON() } })
    }
    pc.ondatachannel = (event) => this.attach(id, peer, event.channel)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.drop(id)
    }
    return peer
  }

  private async call(id: string): Promise<void> {
    const peer = this.create(id)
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
        this.handlers.onChange()
      }
    }
    channel.onopen = check
    channel.onclose = () => {
      check()
      if (this.peers.get(id) === peer) this.drop(id)
    }
    channel.onmessage = (event) => {
      try {
        this.handlers.onMessage(id, JSON.parse(String(event.data)))
      } catch {
        /* mensaje roto: se ignora */
      }
    }
  }

  private drop(id: string): void {
    const peer = this.peers.get(id)
    if (!peer) return
    this.peers.delete(id)
    peer.pc.close()
    this.handlers.onChange()
    this.handlers.onClose(id)
  }
}
