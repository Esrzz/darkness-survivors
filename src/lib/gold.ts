/**
 * Oro en vivo y control de usuarios: conexión con el Worker mientras el juego está abierto. Aplica en el momento lo que el
 * desarrollador da, quita o cambia, le informa cómo está la cuenta y la partida y, al desarrollador, le trae la lista de
 * usuarios y el estado del que mira (ver worker/gold.ts).
 */
import { useSyncExternalStore } from 'react'
import type { AdminOp, Friend, FriendNote, GoldClientMessage, GoldServerMessage, GoldUser, LogEntry, Role, MissionStats, RunOp, UserState } from '../../shared/gold'
import type { MissionDef } from '../../shared/missions'
import { dayOf } from '../../shared/daily'
import { storeMissions } from './missions'
import { applyAdminOp, applyRunOp, currentRun, onRunSource } from './admin'
import { cloudSettled } from './cloud'
import { readPass, storePass } from './full'
import { addNotice } from './notices'
import { playSound } from './audio'
import { applyGrant, onProgress, readProgress } from './progress'

const RETRY = [1000, 2000, 5000, 15000, 30000]
const PING_EVERY = 30_000
/** Las compras seguidas se informan juntas */
const REPORT_AFTER = 400
/** Mientras el desarrollador lo mira, cada cuánto se informa la partida */
const RUN_EVERY = 3000

/** Una invitación a jugar deja de ofrecerse pasado este tiempo */
const INVITE_LASTS = 5 * 60 * 1000

export interface Invite {
  ref: string
  name: string
  code: string
}
export interface Watched {
  id: string
  state: UserState | null
  online: boolean
  at: number | null
}
interface GoldState {
  connected: boolean
  users: GoldUser[]
  /** Su cuenta fue bloqueada */
  banned: boolean
  /** Su rango, según el Worker */
  role: Role | null
  /** Solo el desarrollador: el usuario que mira */
  watched: Watched | null
  /** Solo el desarrollador: el historial (null hasta que llega) */
  log: LogEntry[] | null
  /** Tiene el juego completo (si no, la demo) */
  full: boolean
  /** De qué cuenta es ese dato, cuando ya se sabe: lo dijo el Worker (ahora o la última vez) */
  fullOf: string | null
  /** Pase de la cuenta para las salas */
  pass: string
  /** La cuenta se abrió en otro navegador: este queda cortado */
  elsewhere: boolean
  /** Amigos y solicitudes; null hasta que llegan */
  friends: Friend[] | null
  /** Lo que pasó con la última solicitud que mandó */
  friendNote: { note: FriendNote; name: string } | null
  /** Amigos que lo invitan a su sala (la última de cada uno) */
  invites: Invite[]
  /** Solo el Owner: cuántos cumplieron cada misión (null hasta que llega) */
  missionStats: MissionStats | null
}
let state: GoldState = { connected: false, users: [], banned: false, role: null, watched: null, log: null, full: false, fullOf: null, pass: '', elsewhere: false, friends: null, friendNote: null, invites: [], missionStats: null }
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

function adminSend(msg: GoldClientMessage): boolean {
  if (!current || !state.connected) return false
  current.send(JSON.stringify(msg))
  return true
}
/** Pide una amistad, por nombre o por la referencia de su perfil (lo que pasa llega a `friendNote`) */
export function addFriend(who: { name: string } | { ref: string }): boolean {
  setState({ friendNote: null })
  return adminSend({ t: 'friend', op: 'add', ...who })
}
export const acceptFriend = (ref: string) => adminSend({ t: 'friend', op: 'accept', ref })
/** Rechaza la solicitud, la cancela o saca al amigo */
export const removeFriend = (ref: string) => adminSend({ t: 'friend', op: 'remove', ref })
export const inviteFriend = (ref: string, code: string) => adminSend({ t: 'invite', ref, code })
export const dropInvite = (invite: Invite) => setState({ invites: state.invites.filter((i) => i !== invite) })
export const clearFriendNote = () => setState({ friendNote: null })
/** Da (o quita, en negativo) oro a un usuario; false si no hay conexión */
export const giveGold = (to: string, amount: number, note = '') => adminSend({ t: 'give', to, amount, ...(note ? { note } : {}) })
/** Deshace un envío de `amount` */
export const undoGold = (to: string, amount: number) => adminSend({ t: 'undo', to, amount })
/** Con el panel de Usuarios abierto, el servidor manda la lista (llega a `users`) y sus cambios */
export const showUsers = (on: boolean) => adminSend({ t: 'list', on })
/** Pide el historial (llega a `log`) */
export const askLog = () => adminSend({ t: 'log' })
/** Cambia algo de la cuenta de un usuario */
export const sendAdminOp = (to: string, op: AdminOp) => adminSend({ t: 'op', to, op })
/** Cambia algo de la partida que está jugando */
export const sendRunOp = (to: string, op: RunOp) => adminSend({ t: 'run', to, op })
export const banUser = (to: string, on: boolean) => adminSend({ t: 'ban', to, on })
/** Ya se miró el aviso de que sumó muchas monedas */
export const markGainSeen = (to: string) => adminSend({ t: 'gainSeen', to })
/** Solo el Owner: guarda una misión (con id `nueva`, la crea) o la borra; la lista nueva les llega a todos */
export const saveMission = (def: MissionDef) => adminSend({ t: 'mission', def })
export const askMissionStats = () => adminSend({ t: 'missionStats' })
export const dropMission = (id: string) => adminSend({ t: 'missionDrop', id })
/** Solo el Owner: da o saca el rango Developer */
export const setDevRole = (to: string, dev: boolean) => adminSend({ t: 'role', to, dev })
/** Empieza a mirar a un usuario (null deja de mirar) */
export function watchUser(id: string | null): void {
  if (state.watched?.id !== id) setState({ watched: null })
  adminSend({ t: 'watch', id })
}

/** Cómo está la cuenta (y la partida) para el panel del desarrollador */
function userState(accountId: string): UserState {
  const p = readProgress(accountId)
  return {
    coins: p.coins,
    rerolls: p.rerolls,
    banishes: p.banishes,
    achievements: Object.keys(p.achievements),
    shop: Object.fromEntries(Object.entries(p.shop).filter(([, level]) => level)) as Record<string, number>,
    characters: p.characters,
    colors: p.colors,
    mastery: p.mastery,
    run: currentRun(),
  }
}

/** Le da el juego completo a una cuenta, o la deja en la demo */
export const setFull = (to: string, on: boolean) => adminSend({ t: 'full', to, on })

/** Este navegador (no quién lo usa): una cuenta se usa en uno solo a la vez */
function deviceId(): string {
  try {
    let id = localStorage.getItem('ds-device')
    if (!id) localStorage.setItem('ds-device', (id = crypto.randomUUID()))
    return id
  } catch {
    return ''
  }
}

/** Abre la conexión de la cuenta y la mantiene; devuelve cómo cerrarla */
export function connectGold(account: { id: string; name: string }, token: string | null): () => void {
  let stopped = false
  const known = token ? readPass(account.id) : null
  // Un invitado siempre está en la demo
  setState({ banned: false, elsewhere: false, full: !!known?.full, fullOf: !token || known ? account.id : null, pass: known?.pass ?? '', friends: null, friendNote: null, invites: [] })
  /** Ya entró una vez: lo que sigue son reconexiones */
  let entered = false
  let tries = 0
  let retry = 0
  let report = 0
  let ping = 0
  let alive = true
  let reported = -1
  let lastState = ''
  let lastDone = ''
  let runTimer = 0
  /** Lo está mirando el desarrollador: solo entonces se informa la partida seguido */
  let watched = false
  let ws: WebSocket | null = null
  const send = (msg: GoldClientMessage) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  }
  /** Las misiones cumplidas, para las cuentas del Owner */
  const tellMissions = () => {
    const { missions, monthly } = readProgress(account.id)
    const today = dayOf()
    if (missions.day !== today) return
    const msg: GoldClientMessage = { t: 'missionsDone', day: today, ids: missions.paid, month: monthly.day === today.slice(0, 7) ? monthly.paid : [] }
    const json = JSON.stringify(msg)
    if (json === lastDone) return
    lastDone = json
    send(msg)
  }
  const tellState = () => {
    if (current !== ws || !state.connected) return
    if (token) tellMissions()
    const now = userState(account.id)
    const json = JSON.stringify(now)
    if (json === lastState) return
    lastState = json
    reported = now.coins
    send({ t: 'state', state: now })
  }

  const open = () => {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const socket = new WebSocket(`${scheme}://${location.host}/api/gold/ws`)
    ws = socket
    // La sesión va en un mensaje, no en la dirección (que puede quedar anotada en registros)
    socket.onopen = () => {
      alive = true
      send(token ? { t: 'hello', token, device: deviceId(), back: entered } : { t: 'hello', guest: { id: account.id, name: account.name } })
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
        lastState = ''
        lastDone = ''
        current = socket
        entered = true
        setState({ connected: true, role: msg.role, full: msg.full, fullOf: account.id, pass: msg.pass })
        if (token) storePass({ id: account.id, full: msg.full, pass: msg.pass })
        tellState()
        if (currentRun()) send({ t: 'playing', on: true })
      } else if (msg.t === 'grant') {
        // Primero se baja lo guardado en el servidor: si no, lo pisaría
        void cloudSettled().then(() => {
          if (stopped) return
          reported = applyGrant(account.id, msg.id, msg.amount)
          if (msg.note) addNotice(account.id, { id: msg.id, amount: msg.amount, note: msg.note })
          send({ t: 'ack', id: msg.id, coins: reported })
        })
      } else if (msg.t === 'op') {
        void cloudSettled().then(() => {
          if (stopped) return
          const reload = applyAdminOp(account.id, msg.id, msg.op)
          send({ t: 'done', id: msg.id })
          if (reload) window.setTimeout(() => location.reload(), 300)
        })
      } else if (msg.t === 'run') {
        applyRunOp(msg.op)
        window.setTimeout(tellState, 300)
      } else if (msg.t === 'watching') {
        watched = msg.on
        if (watched) tellState()
      } else if (msg.t === 'role') setState(msg.role ? { role: msg.role } : { role: null, users: [], watched: null, log: null })
      else if (msg.t === 'missions') storeMissions(msg.list)
      else if (msg.t === 'missionStats') setState({ missionStats: msg.stats })
      else if (msg.t === 'friends') setState({ friends: msg.list })
      else if (msg.t === 'friendNote') setState({ friendNote: { note: msg.note, name: msg.name } })
      else if (msg.t === 'invited') {
        const invite: Invite = { ref: msg.ref, name: msg.name, code: msg.code }
        setState({ invites: [...state.invites.filter((i) => i.ref !== msg.ref), invite] })
        if (!currentRun()) playSound('logro')
        window.setTimeout(() => dropInvite(invite), INVITE_LASTS)
      } else if (msg.t === 'log') setState({ log: msg.rows })
      else if (msg.t === 'users') setState({ users: msg.users })
      else if (msg.t === 'watched') setState({ watched: { id: msg.id, state: msg.state, online: msg.online, at: msg.at } })
      else if (msg.t === 'full') {
        setState({ full: msg.full })
        storePass({ id: account.id, full: msg.full, pass: state.pass })
      } else if (msg.t === 'elsewhere') {
        stopped = true
        setState({ elsewhere: true })
      } else if (msg.t === 'banned') {
        stopped = true
        setState({ banned: true })
      } else if (msg.t === 'denied') stopped = true
    }
    socket.onclose = () => {
      window.clearInterval(ping)
      watched = false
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
    report = window.setTimeout(tellState, REPORT_AFTER)
  })
  const offRun = onRunSource((on) => {
    if (state.connected && current === ws) send({ t: 'playing', on })
  })
  // La partida cambia sola (nivel, armas, minuto): se informa seguido solo mientras el desarrollador mira
  runTimer = window.setInterval(() => {
    if (watched) tellState()
  }, RUN_EVERY)

  return () => {
    stopped = true
    off()
    offRun()
    window.clearTimeout(retry)
    window.clearTimeout(report)
    window.clearInterval(ping)
    window.clearInterval(runTimer)
    ws?.close()
    if (current === ws) current = null
    setState({ connected: false, users: [], watched: null, role: null, log: null })
  }
}
