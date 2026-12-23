import { useEffect, useMemo, useState } from 'react'
import { GOLD_ADMIN, GOLD_MAX, GOLD_NOTE_MAX, isDiscordId, ROLE_LABEL, type AdminOp, type GoldUser, type LogAction, type Role, type RunOp, type UserState } from '../../shared/gold'
import { ROOM_MAPS } from '../../shared/room'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { MASTERY_IDS, masteryText, type MasteryId, EVOLUTIONS, MAX_PASSIVES, MAX_WEAPONS, PASSIVES, WEAPONS, type PassiveId } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { ACHIEVEMENTS } from '../lib/achievements'
import { COLORS } from '../lib/color'
import { ago } from '../lib/ago'
import { askLog, banUser, giveGold, markGainSeen, sendAdminOp, sendRunOp, setDevRole, setFull, showUsers, undoGold, useGold, watchUser } from '../lib/gold'
import { normalizeName, type DiscordAvatar } from '../lib/profile'
import { shopMax } from '../lib/progress'
import Avatar from './Avatar'
import { openProfile } from '../lib/profileView'
import { useDialog } from '../lib/dialog'

interface Props {
  members: DiscordAvatar[]
  /** Rango de quien lo usa: un Developer no puede cambiar al Owner ni a otros Developer */
  viewer: Role
  /** Abre con este usuario elegido (por ejemplo, desde un ticket de soporte) */
  initial?: { id: string; name: string }
  onClose: () => void
}

type Tab = 'oro' | 'cuenta' | 'logros' | 'pasivas' | 'maestria' | 'partida' | 'moderacion' | 'historial'
const TABS: { id: Tab; label: string }[] = [
  { id: 'oro', label: 'Monedas' },
  { id: 'cuenta', label: 'Cuenta' },
  { id: 'logros', label: 'Logros' },
  { id: 'pasivas', label: 'Pasivas' },
  { id: 'maestria', label: 'Maestría' },
  { id: 'partida', label: 'Partida' },
  { id: 'moderacion', label: 'Moderación' },
  { id: 'historial', label: 'Historial' },
]

type Show = 'todos' | 'conectados' | 'jugando' | 'completo' | 'demo' | 'bloqueados' | 'devs' | 'raros'
const SHOWS: { id: Show; label: string; has: (u: GoldUser) => boolean }[] = [
  { id: 'todos', label: 'Todos', has: () => true },
  { id: 'conectados', label: 'Conectados', has: (u) => u.online },
  { id: 'jugando', label: 'Jugando', has: (u) => u.online && u.playing },
  { id: 'completo', label: 'Versión completa', has: (u) => u.full },
  { id: 'demo', label: 'Demo', has: (u) => !u.full },
  { id: 'bloqueados', label: 'Bloqueados', has: (u) => u.banned },
  { id: 'devs', label: 'Developers', has: (u) => u.role !== null },
  { id: 'raros', label: 'Monedas sospechosas', has: (u) => u.gain !== null },
]
type Order = 'nombre' | 'visita' | 'mas' | 'menos'
const ORDERS: { id: Order; label: string }[] = [
  { id: 'nombre', label: 'Por nombre' },
  { id: 'visita', label: 'Última visita' },
  { id: 'mas', label: 'Más monedas' },
  { id: 'menos', label: 'Menos monedas' },
]
const sorter: Record<Order, (a: GoldUser, b: GoldUser) => number> = {
  nombre: (a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'es'),
  visita: (a, b) => Number(b.online) - Number(a.online) || (b.seen ?? 0) - (a.seen ?? 0) || a.name.localeCompare(b.name, 'es'),
  mas: (a, b) => (b.coins ?? -Infinity) - (a.coins ?? -Infinity) || a.name.localeCompare(b.name, 'es'),
  // Los que no se sabe cuánto tienen, siempre al final
  menos: (a, b) => (a.coins ?? Infinity) - (b.coins ?? Infinity) || a.name.localeCompare(b.name, 'es'),
}
/** Cantidades para dar de un clic */
const AMOUNTS = [100, 500, 1000, 5000]

const number = (n: number) => n.toLocaleString('es-AR')
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const byName = <T extends string>(ids: T[], names: Record<T, { name: string }>) => [...ids].sort((a, b) => names[a].name.localeCompare(names[b].name, 'es'))
const BASE = byName((Object.keys(WEAPONS) as WeaponId[]).filter((id) => !EVOLUTIONS[id]), WEAPONS)
const EVOLVED = byName((Object.keys(WEAPONS) as WeaponId[]).filter((id) => EVOLUTIONS[id]), WEAPONS)
const ALL_PASSIVES = byName(Object.keys(PASSIVES) as PassiveId[], PASSIVES)
const mapName = (id: string) => ROOM_MAPS.find((m) => m.id === id)?.name ?? id

/** Botón de dos pasos para lo que no tiene vuelta atrás */
function Confirm({ label, sure, disabled, onConfirm }: { label: string; sure: string; disabled?: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  return asking ? (
    <span className="users-confirm">
      <button type="button" className="btn" onClick={() => (setAsking(false), onConfirm())}>{sure}</button>
      <button type="button" className="btn ghost" onClick={() => setAsking(false)}>Cancelar</button>
    </span>
  ) : (
    <button type="button" className="btn ghost" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>
  )
}

/** Dar / Sacar según lo que tenga (si no se sabe, los dos) */
function Toggle({ on, disabled, onSet }: { on: boolean | null; disabled?: boolean; onSet: (on: boolean) => void }) {
  return (
    <span className="users-toggle">
      {on !== true && <button type="button" className="dev-btn" disabled={disabled} onClick={() => onSet(true)}>Dar</button>}
      {on !== false && <button type="button" className="dev-btn" disabled={disabled} onClick={() => onSet(false)}>Sacar</button>}
    </span>
  )
}

/** Solo el desarrollador: control de cada usuario. Lo de la cuenta le llega en el momento (o al entrar); lo de la partida, si está jugando. */
export default function UsersModal({ members, viewer, initial, onClose }: Props) {
  const dialog = useDialog()
  const { connected, users, watched } = useGold()
  // También al reconectarse
  useEffect(() => {
    if (!connected) return
    showUsers(true)
    return () => void showUsers(false)
  }, [connected])
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState<string | null>(initial?.id ?? null)
  const [tab, setTab] = useState<Tab>('oro')
  const [note, setNote] = useState<string | null>(null)
  const [show, setShow] = useState<Show>('todos')
  const [order, setOrder] = useState<Order>('nombre')
  /** El historial de todos, en lugar de un usuario */
  const [history, setHistory] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopImmediatePropagation()
        onClose()
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Se mira al elegido (y se deja de mirar al cerrar)
  useEffect(() => {
    if (connected) watchUser(chosen)
  }, [chosen, connected])
  useEffect(() => () => watchUser(null), [])

  const list = useMemo(() => {
    const rows = new Map<string, GoldUser & { avatar: DiscordAvatar['avatar'] | null }>(
      members.map((m) => [m.id, { id: m.id, name: m.name, avatar: m.avatar, coins: null, online: false, playing: false, seen: null, pending: 0, banned: false, role: null, full: false, gain: null }]),
    )
    for (const u of users) {
      const member = rows.get(u.id)
      rows.set(u.id, { ...u, name: member?.name ?? (u.name || u.id), avatar: member?.avatar ?? null })
    }
    // El que se abrió desde afuera, aunque nunca se haya conectado
    if (initial && !rows.has(initial.id)) rows.set(initial.id, { id: initial.id, name: initial.name, avatar: null, coins: null, online: false, playing: false, seen: null, pending: 0, banned: false, role: null, full: false, gain: null })
    return [...rows.values()].sort(sorter[order])
  }, [members, users, initial, order])
  const wanted = normalizeName(search)
  const filter = SHOWS.find((s) => s.id === show)!
  const shown = list.filter((u) => filter.has(u) && (!wanted || normalizeName(u.name).includes(wanted)))
  const user = list.find((u) => u.id === chosen)
  const info = watched?.id === chosen ? watched : null
  const st: UserState | null = info?.state ?? null
  const later = user && !user.online ? ' Le llega cuando entre.' : ''

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal users-modal" role="dialog" aria-modal="true" aria-labelledby="users-title">
        <div className="st-header">
          <h2 id="users-title">Usuarios</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="users-body">
          <div className="users-side">
            <input className="input" type="search" placeholder="Buscar usuario" aria-label="Buscar usuario" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="users-filters">
              <select className="users-select" aria-label="Mostrar" value={show} onChange={(e) => setShow(e.target.value as Show)}>
                {SHOWS.map((s) => <option key={s.id} value={s.id}>{s.label} ({list.filter(s.has).length})</option>)}
              </select>
              <select className="users-select" aria-label="Orden" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
                {ORDERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
            <button type="button" className={`st-choice users-history${history ? ' on' : ''}`} aria-pressed={history} onClick={() => setHistory(!history)}>Historial de cambios</button>
            <div className="gold-list users-list" role="radiogroup" aria-label="Usuario">
              {shown.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  role="radio"
                  aria-checked={!history && u.id === chosen}
                  className={`st-choice gold-user${!history && u.id === chosen ? ' on' : ''}`}
                  onClick={() => {
                    setChosen(u.id)
                    setHistory(false)
                    setNote(null)
                  }}
                >
                  <span className={`users-face${u.online ? (u.playing ? ' playing' : ' online') : ''}`} title={u.online ? (u.playing ? 'Jugando' : 'Conectado') : u.seen ? `Entró ${ago(u.seen)}` : 'Desconectado'}>
                    <Avatar name={u.name} src={u.avatar} size={28} />
                  </span>
                  <span className="gold-name">
                    <span className="users-name">{u.name}</span>
                    {u.role && <span className={`role-badge ${u.role}`}>{ROLE_LABEL[u.role]}</span>}
                    {!u.full && <small className="users-demo">Demo</small>}
                    {u.gain !== null && <small className="users-banned" title="Sumó muchas monedas en un día">+{number(u.gain)} hoy</small>}
                    {u.banned && <small className="users-banned">Bloqueado</small>}
                  </span>
                  <span className={`shop-price${u.coins !== null && u.coins < 0 ? ' coins-debt' : ''}`}>
                    <img src="/game/icons/moneda.png" alt="" draggable={false} />
                    {u.coins === null ? '—' : number(u.coins)}
                  </span>
                </button>
              ))}
              {!shown.length && <p className="st-hint">{wanted ? 'Nadie con ese nombre.' : 'Nadie por ahora.'}</p>}
            </div>
          </div>

          <div className="users-detail">
            {!connected ? (
              <p className="st-hint">Conectando…</p>
            ) : history ? (
              <LogPane onUser={(id) => (setChosen(id), setHistory(false), setNote(null))} known={(id) => list.some((u) => u.id === id)} />
            ) : !user ? (
              <p className="st-hint">Elegí un usuario.</p>
            ) : (
              <>
                <div className="users-head">
                  <Avatar name={user.name} src={user.avatar} size={40} />
                  <div>
                    <strong>
                      {user.name}
                      {user.role && <span className={`role-badge ${user.role}`}>{ROLE_LABEL[user.role]}</span>}
                    </strong>
                    <small className="muted">
                      {user.banned ? 'Bloqueado' : user.online ? (st?.run ? `Jugando en ${mapName(st.run.map)} · ${clock(st.run.clock)}` : user.playing ? 'Jugando' : 'Conectado, en el menú') : user.seen ? `Desconectado · Última vez ${ago(user.seen)}` : 'Desconectado'}
                      {user.pending !== 0 && ` · Monedas pendientes ${user.pending > 0 ? '+' : '−'}${number(Math.abs(user.pending))}`}
                    </small>
                  </div>
                </div>
                {!user.id.startsWith('guest-') && <button type="button" className="link users-profile" onClick={() => openProfile({ id: user.id, name: user.name })}>Ver perfil</button>}
                {user.gain !== null && (
                  <p className="st-hint users-gain">
                    Sumó {number(user.gain)} monedas en un día: revisá su historial antes de decidir algo.
                    <button type="button" className="btn ghost small" onClick={() => markGainSeen(user.id)}>Ya lo revisé</button>
                  </p>
                )}
                {viewer === 'dev' && user.role ? (
                  <p className="st-hint">Es {user.role === 'owner' ? 'el Owner' : 'Developer'}: solo el Owner puede cambiarle algo.</p>
                ) : (
                <>
                <div className="users-tabs" role="tablist">
                  {TABS.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`st-tab${tab === t.id ? ' on' : ''}`} onClick={() => (setTab(t.id), setNote(null))}>
                      {t.label}
                    </button>
                  ))}
                </div>
                {!st && tab !== 'oro' && tab !== 'moderacion' && tab !== 'historial' && <p className="st-hint">Todavía no sabemos cómo está su cuenta (no entró desde que existe esto). Los cambios le llegan cuando entre.</p>}
                <div className="users-pane">
                  {tab === 'historial' && <LogPane user={user.id} />}
                  {tab === 'oro' && <GoldPane key={user.id} user={user} st={st} onNote={setNote} later={later} />}
                  {tab === 'cuenta' && <AccountPane id={user.id} full={user.id.startsWith('guest-') || user.role ? null : user.full} name={user.name} st={st} onNote={(n) => setNote(n + later)} />}
                  {tab === 'logros' && <AchievementsPane id={user.id} st={st} onNote={(n) => setNote(n + later)} />}
                  {tab === 'pasivas' && <PassivesPane id={user.id} st={st} onNote={(n) => setNote(n + later)} />}
                  {tab === 'maestria' && <MasteryPane id={user.id} st={st} onNote={(n) => setNote(n + later)} />}
                  {tab === 'partida' && <RunPane id={user.id} online={user.online} st={st} />}
                  {tab === 'moderacion' && <ModerationPane user={user} owner={viewer === 'owner'} onNote={setNote} />}
                </div>
                </>
                )}
              </>
            )}
            <p className="st-hint gold-note" role="status">{note ?? ''}</p>
          </div>
        </div>
      </section>
    </div>
  )
}

function GoldPane({ user, st, onNote, later }: { user: GoldUser; st: UserState | null; onNote: (n: string) => void; later: string }) {
  const [amountText, setAmountText] = useState('100')
  const [reason, setReason] = useState('')
  /** El último envío, por si fue un error */
  const [last, setLast] = useState<number | null>(null)
  const amount = Number(amountText)
  const valid = Number.isInteger(amount) && amount > 0 && amount <= GOLD_MAX
  const coins = st?.coins ?? user.coins
  const give = (sign: 1 | -1) => {
    if (!valid) return
    if (!giveGold(user.id, sign * amount, reason.trim())) return onNote('Sin conexión. Probá de nuevo en un momento.')
    onNote(`${sign > 0 ? 'Le diste' : 'Le quitaste'} ${number(amount)} a ${user.name}.${later}`)
    setLast(sign * amount)
    setReason('')
  }
  const undo = () => {
    if (last === null) return
    if (!undoGold(user.id, last)) return onNote('Sin conexión. Probá de nuevo en un momento.')
    onNote(`Deshecho: ${last > 0 ? '+' : '−'}${number(Math.abs(last))}.`)
    setLast(null)
  }
  return (
    <>
      <p>
        Tiene <b className={coins !== null && coins < 0 ? 'coins-debt' : undefined}>{coins === null ? '—' : number(coins)}</b> de oro.
      </p>
      <div className="dev-quick gold-amounts">
        {AMOUNTS.map((n) => (
          <button key={n} type="button" className={`dev-btn${amount === n ? ' on' : ''}`} onClick={() => setAmountText(String(n))}>{number(n)}</button>
        ))}
      </div>
      <input className="input" maxLength={GOLD_NOTE_MAX} placeholder="Motivo (opcional, le aparece en el menú)" aria-label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="gold-give">
        <input className="input" type="number" min={1} max={GOLD_MAX} step={1} aria-label="Cantidad de oro" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        <button type="button" className="btn" disabled={!valid} onClick={() => give(1)}>Dar</button>
        <button type="button" className="btn ghost" disabled={!valid} onClick={() => give(-1)}>Quitar</button>
      </div>
      {last !== null && <button type="button" className="btn small ghost" onClick={undo}>Deshacer {last > 0 ? '+' : '−'}{number(Math.abs(last))}</button>}
      <p className="st-hint">Se puede quitar más de lo que tiene: queda en negativo y no puede comprar hasta pagarlo jugando.</p>
    </>
  )
}

const nameOf = (names: Record<string, { name: string } | undefined>, id: string) => names[id]?.name ?? id
const characterName = (id: string) => CHARACTERS.find((c) => c.id === id)?.name ?? id

function opText(op: AdminOp): string {
  switch (op.k) {
    case 'achievement':
      return `${op.on ? 'Dio' : 'Sacó'} el logro «${ACHIEVEMENTS.find((a) => a.id === op.id)?.name ?? op.id}»`
    case 'passive':
      return `${nameOf(PASSIVES, op.id)} de la tienda a nivel ${op.level}`
    case 'character':
      return `${op.on ? 'Dio' : 'Sacó'} el personaje ${characterName(op.id)}`
    case 'color':
      return `${op.on ? 'Dio' : 'Sacó'} el color ${COLORS.find((c) => c.id === op.color)?.label ?? op.color} de ${characterName(op.character)}`
    case 'rerolls':
      return `Nuevos sorteos: ${number(op.value)}`
    case 'mastery':
      return `Maestría de ${CHARACTERS.find((c) => c.id === op.character)?.name ?? op.character}: ${PASSIVES[op.id as PassiveId]?.name ?? op.id}, ${number(op.value)}`
    case 'banishes':
      return `Descartes: ${number(op.value)}`
    case 'records':
      return 'Borró sus récords'
    case 'reset':
      return 'Reinició la cuenta'
  }
}
const coinsText = (n: number) => `${n > 0 ? '+' : '−'}${number(Math.abs(n))} monedas`
function logText(what: LogAction): string {
  switch (what.k) {
    case 'give':
      return coinsText(what.amount) + (what.note ? `: ${what.note}` : '')
    case 'undo':
      return `Deshizo ${coinsText(what.amount)}`
    case 'op':
      return opText(what.op)
    case 'run':
      return 'Tocó su partida'
    case 'ban':
      return what.on ? 'Bloqueó la cuenta' : 'Desbloqueó la cuenta'
    case 'full':
      return what.on ? 'Le dio la versión completa' : 'Lo dejó en la demo'
    case 'role':
      return what.dev ? 'Le dio el rango Developer' : 'Le sacó el rango Developer'
  }
}

/** Quién hizo qué desde este panel, de lo más nuevo a lo más viejo: de todos, o solo lo de `user` */
function LogPane({ user, known, onUser }: { user?: string; known?: (id: string) => boolean; onUser?: (id: string) => void }) {
  const { log } = useGold()
  useEffect(() => void askLog(), [])
  const rows = (log ?? []).filter((r) => !user || r.to === user)
  return (
    <>
      {!user && <h3 className="dev-section users-log-title">Historial de cambios</h3>}
      <div className={`users-rows${user ? '' : ' users-log'}`}>
        {log === null && <p className="st-hint">Cargando…</p>}
        {log !== null && !rows.length && <p className="st-hint">Todavía no hay cambios anotados.</p>}
        {rows.map((r) => (
          <div key={r.id} className="users-item">
            <span>
              {logText(r.what)}
              <small className="muted">
                {!user && <>A {onUser && known?.(r.to) ? <button type="button" className="link ticket-user" onClick={() => onUser(r.to)}>{r.toName || r.to}</button> : r.toName || r.to} · </>}
                Por {r.byName}
              </small>
            </span>
            <small className="muted" title={new Date(r.at).toLocaleString('es-AR')}>{ago(r.at)}</small>
          </div>
        ))}
      </div>
    </>
  )
}

/** Cuántos tiene de algo que se gasta (nuevos sorteos, descartes) y ponerle otra cantidad */
function Stock({ label, has, onSet }: { label: string; has: number | undefined; onSet: (value: number) => void }) {
  const [text, setText] = useState(String(has ?? 0))
  const value = Number(text)
  return (
    <>
      <h3 className="dev-section">{label}</h3>
      <div className="dev-row">
        <span>Tiene {has === undefined ? '—' : number(has)}</span>
        <input className="input users-small" type="number" min={0} max={100000} aria-label={label} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="dev-btn" disabled={!Number.isInteger(value) || value < 0} onClick={() => onSet(value)}>Poner</button>
      </div>
    </>
  )
}

function AccountPane({ id, full, name, st, onNote }: { id: string; /** null: no se puede cambiar */ full: boolean | null; name: string; st: UserState | null; onNote: (n: string) => void }) {
  const [character, setCharacter] = useState<string>(CHARACTERS[0].id)
  const owned = (c: string) => (st ? c === CHARACTERS[0].id || st.characters.includes(c) : null)
  const colors = st?.colors[character] ?? null
  return (
    <>
      <div className="users-item users-full">
        <span>
          Versión completa
          <small className="muted">{full === null ? (id.startsWith('guest-') ? 'Los invitados juegan la demo: primero tiene que crear su cuenta.' : 'Viene con su rango.') : full ? 'Tiene todo el juego.' : 'Está jugando la demo.'}</small>
        </span>
        {full === true && <Confirm label="Sacar" sure="Sí, sacar" onConfirm={() => setFull(id, false) && onNote(`${name} quedó en la demo.`)} />}
        {full === false && <button type="button" className="btn" onClick={() => setFull(id, true) && onNote(`${name} ahora tiene la versión completa.`)}>Dar</button>}
      </div>
      <Stock label="Nuevos sorteos" has={st?.rerolls} onSet={(value) => sendAdminOp(id, { k: 'rerolls', value }) && onNote(`Nuevos sorteos: ${number(value)}.`)} />
      <Stock label="Descartes" has={st ? (st.banishes ?? 0) : undefined} onSet={(value) => sendAdminOp(id, { k: 'banishes', value }) && onNote(`Descartes: ${number(value)}.`)} />
      <h3 className="dev-section">Personajes</h3>
      <div className="users-grid">
        {CHARACTERS.map((c) => (
          <div key={c.id} className="users-item">
            <span>{c.name}</span>
            {c.id === CHARACTERS[0].id ? <small className="muted">Viene con la cuenta</small> : <Toggle on={owned(c.id)} onSet={(on) => sendAdminOp(id, { k: 'character', id: c.id, on }) && onNote(`${c.name}: ${on ? 'desbloqueado' : 'quitado'}.`)} />}
          </div>
        ))}
      </div>
      <h3 className="dev-section">Colores</h3>
      <div className="dev-row">
        <select className="users-select" aria-label="Personaje" value={character} onChange={(e) => setCharacter(e.target.value)}>
          {CHARACTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="users-grid">
        {COLORS.map((col) => (
          <div key={col.id} className="users-item">
            <span>
              <i className="users-swatch" style={{ background: col.swatch }} />
              {col.label}
            </span>
            {col.id === defaultColorOf(character) ? (
              <small className="muted">El de siempre</small>
            ) : (
              <Toggle on={colors ? colors.includes(col.id) : null} onSet={(on) => sendAdminOp(id, { k: 'color', character, color: col.id, on }) && onNote(`${col.label}: ${on ? 'desbloqueado' : 'quitado'}.`)} />
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function AchievementsPane({ id, st, onNote }: { id: string; st: UserState | null; onNote: (n: string) => void }) {
  const [search, setSearch] = useState('')
  const wanted = normalizeName(search)
  const shown = wanted ? ACHIEVEMENTS.filter((a) => normalizeName(a.name + ' ' + a.description).includes(wanted)) : ACHIEVEMENTS
  const has = (a: string) => (st ? st.achievements.includes(a) : null)
  return (
    <>
      <div className="dev-row">
        <input className="input" type="search" placeholder="Buscar logro" aria-label="Buscar logro" value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="muted">{st ? `${st.achievements.length} de ${ACHIEVEMENTS.length}` : ''}</span>
      </div>
      <div className="users-rows">
        {shown.map((a) => (
          <div key={a.id} className={`users-item${has(a.id) ? ' got' : ''}`}>
            <span>
              {a.name}
              <small className="muted">{a.description}</small>
            </span>
            <Toggle on={has(a.id)} onSet={(on) => sendAdminOp(id, { k: 'achievement', id: a.id, on }) && onNote(`${a.name}: ${on ? 'dado' : 'sacado'}.`)} />
          </div>
        ))}
      </div>
      <p className="st-hint">Solo el logro, sin aviso ni recompensa (salvo «Socio de la Criatura», que también da el personaje). Si le sacás uno que ya cumple, lo vuelve a ganar al terminar una partida.</p>
    </>
  )
}

function PassivesPane({ id, st, onNote }: { id: string; st: UserState | null; onNote: (n: string) => void }) {
  const set = (pid: PassiveId, level: number) => sendAdminOp(id, { k: 'passive', id: pid, level }) && onNote(`${PASSIVES[pid].name}: nivel ${level}.`)
  return (
    <>
      <div className="users-rows">
        {(Object.keys(PASSIVES) as PassiveId[]).map((pid) => {
          const level = st ? (st.shop[pid] ?? 0) : null
          const max = shopMax(pid)
          return (
            <div key={pid} className="users-item">
              <span className="users-passive">
                <img src={PASSIVES[pid].icon} alt="" draggable={false} />
                {PASSIVES[pid].name}
              </span>
              <span className="dev-stepper" aria-label={`Nivel de ${PASSIVES[pid].name}`}>
                <button type="button" className="dev-btn" disabled={level === null || level <= 0} onClick={() => level !== null && set(pid, level - 1)} aria-label="Bajar">−</button>
                <b>{level === null ? '—' : `${level}/${max}`}</b>
                <button type="button" className="dev-btn" disabled={level === null || level >= max} onClick={() => level !== null && set(pid, level + 1)} aria-label="Subir">+</button>
                <button type="button" className="dev-btn" onClick={() => set(pid, 0)}>0</button>
                <button type="button" className="dev-btn" onClick={() => set(pid, max)}>Máx</button>
              </span>
            </div>
          )
        })}
      </div>
      <p className="st-hint">Las pasivas de la tienda, sin cobrarle. Lo regalado, si lo devuelve, no le da oro.</p>
    </>
  )
}

/** Maestría de cada personaje: sacarle, agregarle o ponerle una cantidad */
function MasteryPane({ id, st, onNote }: { id: string; st: UserState | null; onNote: (n: string) => void }) {
  const [character, setCharacter] = useState<string>(CHARACTERS[0].id)
  const [text, setText] = useState('50')
  const amount = Number(text)
  const valid = Number.isInteger(amount) && amount >= 0 && amount <= 1_000_000
  const name = CHARACTERS.find((c) => c.id === character)!.name
  const own = st ? (st.mastery?.[character] ?? {}) : null
  const set = (pid: MasteryId, value: number) => {
    const next = Math.max(0, Math.min(1_000_000, value))
    if (sendAdminOp(id, { k: 'mastery', character, id: pid, value: next })) onNote(`${PASSIVES[pid].name} de ${name}: ${number(next)} de Maestría.`)
  }
  return (
    <>
      <div className="dev-row">
        <select className="users-select" aria-label="Personaje" value={character} onChange={(e) => setCharacter(e.target.value)}>
          {CHARACTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span className="dev-label" style={{ width: 'auto' }}>Cantidad</span>
        <input className="input users-small" type="number" min={0} max={1000000} aria-label="Cantidad" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="users-rows">
        {MASTERY_IDS.map((pid) => {
          const has = own ? (own[pid] ?? 0) : null
          return (
            <div key={pid} className="users-item">
              <span className="users-passive">
                <img src={PASSIVES[pid].icon} alt="" draggable={false} />
                {PASSIVES[pid].name}
              </span>
              <span className="dev-stepper wide" aria-label={`Maestría de ${PASSIVES[pid].name}`}>
                <button type="button" className="dev-btn" disabled={!valid || !has} onClick={() => has !== null && set(pid, has - amount)}>Sacar</button>
                <b>{has === null ? '—' : number(has)}</b>
                <button type="button" className="dev-btn" disabled={!valid || has === null} onClick={() => has !== null && set(pid, has + amount)}>Agregar</button>
                <button type="button" className="dev-btn" disabled={!valid} onClick={() => set(pid, amount)}>Poner</button>
                <button type="button" className="dev-btn" onClick={() => set(pid, 0)}>0</button>
              </span>
            </div>
          )
        })}
      </div>
      <p className="st-hint">Cuenta desde su próxima partida. Cada una suma: {MASTERY_IDS.map((id) => masteryText(id, 1)).join(', ')}.</p>
    </>
  )
}

function RunPane({ id, online, st }: { id: string; online: boolean; st: UserState | null }) {
  const run = online ? (st?.run ?? null) : null
  const [level, setLevel] = useState('50')
  const [minute, setMinute] = useState('10')
  if (!run) return <p className="st-hint">{online ? 'No está jugando una partida.' : 'No está conectado.'}</p>
  const act = (op: RunOp) => sendRunOp(id, op)
  return (
    <>
      <p className="muted">
        {mapName(run.map)} · {clock(run.clock)} · Nivel {run.level}
        {run.net ? ' · En red' : ''}
      </p>
      <div className="dev-row">
        <span className="dev-label">Nivel</span>
        <input className="input users-small" type="number" min={1} max={999} aria-label="Nivel" value={level} onChange={(e) => setLevel(e.target.value)} />
        <button type="button" className="dev-btn" onClick={() => act({ k: 'level', level: Math.max(1, Math.min(999, Math.floor(Number(level)) || 1)) })}>Poner</button>
        <span className="dev-label">Minuto</span>
        <input className="input users-small" type="number" min={0} max={600} aria-label="Minuto" value={minute} onChange={(e) => setMinute(e.target.value)} />
        <button type="button" className="dev-btn" onClick={() => act({ k: 'clock', seconds: Math.max(0, Math.min(600, Math.floor(Number(minute)) || 0)) * 60 })}>Ir</button>
      </div>
      <h3 className="dev-section">Armas</h3>
      <div className="dev-slots">
        {Array.from({ length: MAX_WEAPONS }, (_, slot) => {
          const w = run.weapons[slot]
          if (!w && slot > run.weapons.length) return null
          const def = w ? WEAPONS[w.id as WeaponId] : null
          const taken = new Set(run.weapons.filter((_, i) => i !== slot).map((x) => x?.id))
          return (
            <div key={slot} className="dev-slot">
              {def ? <img src={def.icon} alt="" draggable={false} /> : <span className="dev-empty" />}
              <select value={w?.id ?? ''} aria-label={`Arma del casillero ${slot + 1}`} onChange={(e) => act({ k: 'weapon', slot, id: e.target.value || null, level: e.target.value ? WEAPONS[e.target.value as WeaponId].maxLevel : 1 })}>
                <option value="">— Vacío —</option>
                <optgroup label="Armas">{BASE.map((x) => <option key={x} value={x} disabled={taken.has(x)}>{WEAPONS[x].name}</option>)}</optgroup>
                <optgroup label="Evoluciones">{EVOLVED.map((x) => <option key={x} value={x} disabled={taken.has(x)}>{WEAPONS[x].name}</option>)}</optgroup>
              </select>
              {w && def && def.maxLevel > 1 ? (
                <span className="dev-stepper">
                  <button type="button" className="dev-btn" disabled={w.level <= 1} onClick={() => act({ k: 'weapon', slot, id: w.id, level: w.level - 1 })} aria-label="Bajar nivel">−</button>
                  <b>{w.level}</b>
                  <button type="button" className="dev-btn" disabled={w.level >= def.maxLevel} onClick={() => act({ k: 'weapon', slot, id: w.id, level: w.level + 1 })} aria-label="Subir nivel">+</button>
                </span>
              ) : <span />}
              {w ? <button type="button" className="dev-btn dev-remove" aria-label="Sacar" onClick={() => act({ k: 'weapon', slot, id: null, level: 1 })}>×</button> : <span />}
            </div>
          )
        })}
      </div>
      <h3 className="dev-section">Pasivas de la partida</h3>
      <div className="dev-slots">
        {Array.from({ length: MAX_PASSIVES }, (_, slot) => {
          const x = run.passives[slot]
          if (!x && slot > run.passives.length) return null
          const def = x ? PASSIVES[x.id as PassiveId] : null
          const taken = new Set(run.passives.filter((_, i) => i !== slot).map((y) => y?.id))
          return (
            <div key={slot} className="dev-slot">
              {def ? <img src={def.icon} alt="" draggable={false} /> : <span className="dev-empty" />}
              <select value={x?.id ?? ''} aria-label={`Pasiva del casillero ${slot + 1}`} onChange={(e) => act({ k: 'passive', slot, id: e.target.value || null, level: e.target.value ? PASSIVES[e.target.value as PassiveId].maxLevel : 1 })}>
                <option value="">— Vacío —</option>
                {ALL_PASSIVES.map((p) => <option key={p} value={p} disabled={taken.has(p)}>{PASSIVES[p].name}</option>)}
              </select>
              {x && def && def.maxLevel > 1 ? (
                <span className="dev-stepper">
                  <button type="button" className="dev-btn" disabled={x.level <= 1} onClick={() => act({ k: 'passive', slot, id: x.id, level: x.level - 1 })} aria-label="Bajar nivel">−</button>
                  <b>{x.level}</b>
                  <button type="button" className="dev-btn" disabled={x.level >= def.maxLevel} onClick={() => act({ k: 'passive', slot, id: x.id, level: x.level + 1 })} aria-label="Subir nivel">+</button>
                </span>
              ) : <span />}
              {x ? <button type="button" className="dev-btn dev-remove" aria-label="Sacar" onClick={() => act({ k: 'passive', slot, id: null, level: 1 })}>×</button> : <span />}
            </div>
          )
        })}
      </div>
      <p className="st-hint">Su partida pasa a ser de prueba: no cuenta para el récord.</p>
    </>
  )
}

function ModerationPane({ user, owner, onNote }: { user: GoldUser; owner: boolean; onNote: (n: string) => void }) {
  const self = user.id === GOLD_ADMIN
  return (
    <div className="users-rows">
      {owner && !self && (
        <div className="users-item">
          <span>
            Rango Developer
            <small className="muted">{isDiscordId(user.id) ? 'Teclas 0 y 9, tickets y este panel (no puede cambiar al Owner ni a otros Developer).' : 'Solo las cuentas de Discord pueden ser Developer.'}</small>
          </span>
          {isDiscordId(user.id) &&
            (user.role === 'dev' ? (
              <Confirm label="Sacar" sure="Sí, sacar" onConfirm={() => setDevRole(user.id, false) && onNote(`${user.name} ya no es Developer.`)} />
            ) : (
              <Confirm label="Dar" sure="Sí, dar" onConfirm={() => setDevRole(user.id, true) && onNote(`${user.name} ahora es Developer.`)} />
            ))}
        </div>
      )}
      <div className="users-item">
        <span>
          Borrar récords
          <small className="muted">Saca sus tiempos del ranking y sus mejores marcas.</small>
        </span>
        <Confirm label="Borrar" sure="Sí, borrar" onConfirm={() => sendAdminOp(user.id, { k: 'records' }) && onNote(`Récords de ${user.name} borrados.`)} />
      </div>
      <div className="users-item">
        <span>
          Reiniciar cuenta
          <small className="muted">Monedas, tienda, personajes, colores, logros y récords vuelven a cero. Si está jugando, sale de la partida.</small>
        </span>
        <Confirm label="Reiniciar" sure="Sí, reiniciar" onConfirm={() => sendAdminOp(user.id, { k: 'reset' }) && onNote(`Cuenta de ${user.name} reiniciada.`)} />
      </div>
      <div className="users-item">
        <span>
          {user.banned ? 'Cuenta bloqueada' : 'Bloquear cuenta'}
          <small className="muted">{user.banned ? 'No puede entrar al juego.' : 'No puede entrar al juego hasta que la desbloquees.'}</small>
        </span>
        {user.banned ? (
          <button type="button" className="btn" onClick={() => banUser(user.id, false) && onNote(`${user.name} desbloqueado.`)}>Desbloquear</button>
        ) : (
          <Confirm label="Bloquear" sure="Sí, bloquear" disabled={self} onConfirm={() => banUser(user.id, true) && onNote(`${user.name} bloqueado.`)} />
        )}
      </div>
    </div>
  )
}
