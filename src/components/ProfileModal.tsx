import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { profileRef, type PublicProfile, type RunRecord } from '../../shared/profile'
import { ROOM_MAPS } from '../../shared/room'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { EVOLUTIONS, WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { ACHIEVEMENTS, achievementIcon } from '../lib/achievements'
import { useDialog } from '../lib/dialog'
import { acceptFriend, addFriend, useGold } from '../lib/gold'
import { useMembers } from '../lib/members'
import { findAvatar } from '../lib/profile'
import { fetchProfile, onProfile, openProfile, ownProfile, shownProfile, type ProfileTarget } from '../lib/profileView'
import { formatTime } from '../lib/ranking'
import Avatar from './Avatar'
import { Portrait } from './CharacterSelectModal'

const number = (n: number) => Math.round(n).toLocaleString('es-AR')
/** Cifras muy largas: 12,4 M */
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : number(n))
const day = (at: number) => new Date(at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })
const played = (seconds: number) => (seconds < 3600 ? `${Math.floor(seconds / 60)} min` : `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`)
const characterName = (id: string) => CHARACTERS.find((c) => c.id === id)?.name ?? '—'
const mapName = (id: string) => ROOM_MAPS.find((m) => m.id === id)?.name ?? id

/** Nombre de un jugador que abre su perfil. Los invitados no tienen: queda como texto. */
export function PlayerLink({ target, children, className = '' }: { target: ProfileTarget; children: ReactNode; className?: string }) {
  if ((!target.id && !target.ref) || target.id?.startsWith('guest-')) return <span className={className}>{children}</span>
  return (
    <button type="button" className={`player-link ${className}`} title={`Ver el perfil de ${target.name}`} onClick={() => openProfile(target)}>
      {children}
    </button>
  )
}

function RunRow({ run }: { run: RunRecord }) {
  const known = CHARACTERS.some((c) => c.id === run.character)
  return (
    <li>
      <span className="ranking-portrait">{known && <Portrait character={run.character} color={defaultColorOf(run.character)} size="mini" />}</span>
      <span className="profile-run-where">
        <b>{mapName(run.map)}</b>
        <small>{characterName(run.character)} · {run.mode === 'grupo' ? 'En grupo' : 'Solo'}{run.quit ? ' · Salió antes' : ''}</small>
      </span>
      <span>Nv. {run.level}</span>
      <span>{number(run.kills)} enemigos</span>
      <strong>{formatTime(run.time)}</strong>
      <small className="profile-run-day">{day(run.at)}</small>
    </li>
  )
}

/** El de otro jugador al lado del propio: en cada fila se marca el que va ganando */
function Compare({ p, mine }: { p: PublicProfile; mine: PublicProfile }) {
  const won = (x: PublicProfile) => ACHIEVEMENTS.filter((a) => a.id in x.achievements).length
  const evolutions = (x: PublicProfile) => x.evolutions.filter((id) => id in EVOLUTIONS).length
  const time = (v: number) => (v ? formatTime(v) : '—')
  const rows: [string, number, number, (v: number) => string][] = [
    ...ROOM_MAPS.flatMap((m) => [
      [`${m.name} · solo`, p.bests[m.id]?.solo ?? 0, mine.bests[m.id]?.solo ?? 0, time] as [string, number, number, (v: number) => string],
      [`${m.name} · grupo`, p.bests[m.id]?.grupo ?? 0, mine.bests[m.id]?.grupo ?? 0, time] as [string, number, number, (v: number) => string],
    ]),
    ['Logros', won(p), won(mine), number],
    ['Evoluciones', evolutions(p), evolutions(mine), number],
    ['Tiempo jugado', p.time, mine.time, played],
    ['Enemigos eliminados', p.kills, mine.kills, short],
    ['Jefes derrotados', p.bosses, mine.bosses, number],
    ['Nivel más alto', p.bestLevel, mine.bestLevel, number],
    ['Más enemigos en una partida', p.bestKills, mine.bestKills, number],
    ['Más daño en una partida', p.bestDamage, mine.bestDamage, short],
    ['Monedas juntadas', p.coins, mine.coins, short],
  ]
  const wins = rows.filter(([, a, b]) => b > a).length
  const losses = rows.filter(([, a, b]) => a > b).length
  return (
    <>
      <p className="st-hint">Ganás en {wins} y perdés en {losses}.</p>
      <table className="profile-compare">
        <thead><tr><th /><th scope="col">{p.name ?? 'Este jugador'}</th><th scope="col">Vos</th></tr></thead>
        <tbody>
          {rows.map(([label, a, b, show]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className={a > b ? 'best' : ''}>{show(a)}</td>
              <td className={b > a ? 'best' : ''}>{show(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Body({ p }: { p: PublicProfile }) {
  const won = ACHIEVEMENTS.filter((a) => a.id in p.achievements)
  const latest = [...won].sort((a, b) => p.achievements[b.id] - p.achievements[a.id]).slice(0, 6)
  const evolutions = p.evolutions.filter((id) => id in EVOLUTIONS) as WeaponId[]
  const favorite = p.characters.find((c) => CHARACTERS.some((x) => x.id === c.id))
  const weapon = p.weapon && p.weapon in WEAPONS ? WEAPONS[p.weapon as WeaponId] : null
  const facts: [string, string][] = [
    ['Tiempo jugado', played(p.time)],
    ['Partidas', p.runs ? number(p.runs) : '—'],
    ['Enemigos eliminados', short(p.kills)],
    ['Jefes derrotados', number(p.bosses)],
    ['Nivel más alto', number(p.bestLevel)],
    ['Más enemigos en una partida', number(p.bestKills)],
    ['Más daño en una partida', short(p.bestDamage)],
    ['Monedas juntadas', short(p.coins)],
    ['Partidas en grupo', number(p.groupRuns)],
    ['Compañeros revividos', number(p.revives)],
  ]
  return (
    <>
      <div className="profile-favorites">
        <div className="profile-favorite">
          {favorite ? <Portrait character={favorite.id} color={defaultColorOf(favorite.id)} size="card" walking /> : <span className="profile-none">?</span>}
          <small>Personaje favorito</small>
          <b>{favorite ? characterName(favorite.id) : 'Todavía no jugó'}</b>
          {favorite && <em>{played(favorite.time)}</em>}
        </div>
        <div className="profile-favorite">
          {weapon ? <img src={weapon.icon} alt="" draggable={false} /> : <span className="profile-none">?</span>}
          <small>Arma favorita</small>
          <b>{weapon?.name ?? '—'}</b>
        </div>
        <dl className="profile-facts">
          {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>

      <h3 className="over-section">Mejores tiempos</h3>
      <div className="profile-bests">
        {ROOM_MAPS.map((m) => (
          <div key={m.id}>
            <b>{m.name}</b>
            <span>Solo <strong>{p.bests[m.id]?.solo ? formatTime(p.bests[m.id].solo!) : '—'}</strong></span>
            <span>Grupo <strong>{p.bests[m.id]?.grupo ? formatTime(p.bests[m.id].grupo!) : '—'}</strong></span>
          </div>
        ))}
      </div>

      <h3 className="over-section">Logros · {won.length} de {ACHIEVEMENTS.length}</h3>
      <span className="achievement-progress"><i style={{ width: `${(won.length / ACHIEVEMENTS.length) * 100}%` }} /><em>{Math.round((won.length / ACHIEVEMENTS.length) * 100)}{'\u00a0'}%</em></span>
      {latest.length > 0 && (
        <ul className="profile-achievements">
          {latest.map((a) => (
            <li key={a.id} title={a.description}><img src={achievementIcon(a)} alt="" draggable={false} /><span><b>{a.name}</b><small>{day(p.achievements[a.id])}</small></span></li>
          ))}
        </ul>
      )}

      <h3 className="over-section">Evoluciones · {evolutions.length} de {Object.keys(EVOLUTIONS).length}</h3>
      {evolutions.length > 0
        ? <div className="profile-evolutions">{evolutions.map((id) => <img key={id} src={WEAPONS[id].icon} alt={WEAPONS[id].name} title={WEAPONS[id].name} draggable={false} />)}</div>
        : <p className="st-hint">Todavía no consiguió ninguna.</p>}

      <h3 className="over-section">Últimas partidas</h3>
      {p.history.length > 0
        ? <ul className="profile-runs">{p.history.map((run) => <RunRow key={run.at} run={run} />)}</ul>
        : <p className="st-hint">Las partidas aparecen acá a partir de la próxima que termine.</p>}
    </>
  )
}

/** Pedirle amistad desde su perfil (los invitados no tienen amigos: la lista nunca les llega) */
function FriendButton({ refId }: { refId: string }) {
  const { friends } = useGold()
  if (!friends) return null
  const now = friends.find((f) => f.ref === refId)
  if (now?.state === 'friend') return <small className="friend-tag">Amigo</small>
  if (now?.state === 'sent') return <small className="friend-tag">Solicitud enviada</small>
  if (now?.state === 'asked') return <button type="button" className="btn small" onClick={() => acceptFriend(refId)}>Aceptar solicitud</button>
  return <button type="button" className="btn small" onClick={() => addFriend({ ref: refId })}>Agregar amigo</button>
}

function ProfileModal({ target, me }: { target: ProfileTarget; me: { id: string; name: string } | null }) {
  const dialog = useDialog()
  const { members } = useMembers()
  const [profile, setProfile] = useState<PublicProfile | 'none' | null | undefined>(undefined)
  /** El propio, para comparar (en el propio no hay contra quién) */
  const [mine, setMine] = useState<PublicProfile | null>(null)
  const [comparing, setComparing] = useState(false)
  const [ref, setRef] = useState('')
  useEffect(() => {
    let off = false
    setProfile(undefined)
    setMine(null)
    setComparing(false)
    void (async () => {
      // El propio sale de este navegador: está al día aunque todavía no se haya guardado
      const own = !!me && (target.id === me.id || (!!target.ref && target.ref === (await profileRef(me.id))))
      const next = own ? ownProfile(me.id, me.name) : await fetchProfile(target)
      if (off) return
      setProfile(next)
      if (me && !own) setMine(ownProfile(me.id, me.name))
      const id = target.ref ?? (target.id ? await profileRef(target.id) : '')
      if (!off) setRef(id)
    })()
    return () => {
      off = true
    }
  }, [target, me?.id, me?.name])
  const avatar = members.find((m) => m.id === target.id) ?? findAvatar(target.name, members)
  return (
    <div ref={dialog} className="modal-backdrop profile-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && openProfile(null)}>
      <section className="modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <div className="st-header">
          <Avatar name={target.name} src={avatar?.avatar} size={44} />
          <div>
            <h2 id="profile-title">{target.name}</h2>
            {profile && profile !== 'none' && profile.seen && <small className="muted">Jugó por última vez el {day(profile.seen)}</small>}
          </div>
          {mine && ref && <FriendButton refId={ref} />}
          <button type="button" className="st-close" aria-label="Cerrar" onClick={() => openProfile(null)}>✕</button>
        </div>
        {profile === undefined && <p className="st-hint ranking-empty">Cargando…</p>}
        {profile === null && <p className="err ranking-empty">No se pudo cargar el perfil. Probá de nuevo en un rato.</p>}
        {profile === 'none' && <p className="st-hint ranking-empty">Este jugador todavía no tiene perfil guardado.</p>}
        {profile && profile !== 'none' && mine && (
          <div className="st-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!comparing} className={`st-tab${comparing ? '' : ' on'}`} onClick={() => setComparing(false)}>Perfil</button>
            <button type="button" role="tab" aria-selected={comparing} className={`st-tab${comparing ? ' on' : ''}`} onClick={() => setComparing(true)}>Comparar con el mío</button>
          </div>
        )}
        {profile && profile !== 'none' && (comparing && mine ? <Compare p={{ ...profile, name: target.name }} mine={mine} /> : <Body p={profile} />)}
      </section>
    </div>
  )
}

/** Va siempre montado (en App): así su Esc se atiende antes que el de la ventana desde la que se abrió */
export default function ProfileHost({ me }: { me: { id: string; name: string } | null }) {
  const target = useSyncExternalStore(onProfile, shownProfile)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || !shownProfile()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      openProfile(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return target ? <ProfileModal target={target} me={me} /> : null
}
