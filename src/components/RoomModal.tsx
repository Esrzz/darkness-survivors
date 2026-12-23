import { useEffect, useRef, useState } from 'react'
import { openMaps } from '../lib/progress'
import { MAP_LOCKS, missingMap, ROOM_CODE_LENGTH, ROOM_CODE_LETTERS, ROOM_MAPS, ROOM_MAX_PLAYERS, startProblem, type RoomMapId, type RoomState } from '../../shared/room'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { lookText, readLook } from '../lib/look'
import { createRoom, RoomLink, type LastRoom, type RoomHandlers } from '../net/room'
import { Mesh } from '../net/peers'
import { Portrait } from './CharacterSelectModal'
import UnlockCharacter, { CharacterPrice, useOwned } from './UnlockCharacter'
import { playSound, preloadSounds } from '../lib/audio'
import { inviteFriend, useGold } from '../lib/gold'
import { byPresence, presence } from './FriendsModal'
import { profileRef } from '../../shared/profile'
import { difficultyText, sceneOf } from '../game/maps'
import { PlayerLink } from './ProfileModal'
import { inviteLink } from '../lib/invite'
import { useDialog } from '../lib/dialog'
import ConfirmModal from './ConfirmModal'

/** Lo que queda armado al comenzar: la sala y las conexiones directas, que pasan a la partida */
export interface NetSession {
  link: RoomLink
  mesh: Mesh
  state: RoomState
  map: string
  myId: string
}

interface Props {
  accountId: string
  name: string
  /** Al volver de una partida: la misma sala, con la conexión abierta */
  resume?: NetSession
  /** Lo invitaron con un link: entra a esa sala apenas se abre */
  invite?: string
  /** Se le había cerrado la pestaña: vuelve a la sala donde estaba, con lo que había elegido */
  rejoin?: LastRoom
  onClose: () => void
  onStart: (session: NetSession) => void
}

/** Aspecto («ropa/pelo») con que entra un personaje: el que tiene guardado esta cuenta */
const colorFor = (accountId: string, character: string): string => lookText(readLook(accountId, character))

/** Los amigos conectados que no están en la sala: se los invita con un clic */
function InviteFriends({ state }: { state: RoomState }) {
  const { friends } = useGold()
  const [invited, setInvited] = useState<string[]>([])
  const [here, setHere] = useState<string[]>([])
  const ids = state.players.map((p) => p.id).join()
  useEffect(() => {
    let off = false
    void Promise.all(ids.split(',').map(profileRef)).then((refs) => !off && setHere(refs))
    return () => {
      off = true
    }
  }, [ids])
  const list = (friends ?? []).filter((f) => f.state === 'friend' && f.online && !here.includes(f.ref)).sort(byPresence)
  if (!list.length || state.players.length >= ROOM_MAX_PLAYERS) return null
  return (
    <div className="room-friends">
      <h3>Amigos conectados</h3>
      <ul className="friends-list">
        {list.map((f) => (
          <li key={f.ref} className="online">
            <i className="friend-dot" aria-hidden="true" />
            <span>{f.name}</span>
            {f.playing && <small>{presence(f)}</small>}
            <button
              type="button"
              className="btn small"
              disabled={invited.includes(f.ref)}
              onClick={() => {
                if (!inviteFriend(f.ref, state.code)) return
                setInvited((l) => [...l, f.ref])
                // Se puede volver a insistir en un rato
                window.setTimeout(() => setInvited((l) => l.filter((r) => r !== f.ref)), 10_000)
              }}
            >
              {invited.includes(f.ref) ? 'Invitado' : 'Invitar'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Sala para jugar con amigos: al abrirla se crea una (y se ve su código para pasarlo); también se puede entrar a otra con
 * su código. Cada uno elige personaje y vota el mapa; el anfitrión decide la pausa compartida y comienza cuando todos
 * eligieron, el mapa no está empatado y las conexiones directas están listas.
 */
export default function RoomModal({ accountId, name, resume, invite, rejoin, onClose, onStart }: Props) {
  const dialog = useDialog()
  const { pass } = useGold()
  const [state, setState] = useState<RoomState | null>(resume?.state ?? null)
  const [error, setError] = useState<string | null>(null)
  /** Primero se elige: crear una sala o entrar a la de otro (al volver de una partida, ya hay sala) */
  const [step, setStep] = useState<'choose' | 'create' | 'join'>(resume ? 'create' : invite || rejoin ? 'join' : 'choose')
  const [joinCode, setJoinCode] = useState(invite ?? rejoin?.code ?? '')
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const [, setTick] = useState(0)
  const linkRef = useRef<RoomLink | null>(resume?.link ?? null)
  const meshRef = useRef<Mesh | null>(resume?.mesh ?? null)
  /** Al comenzar, la sala y las conexiones pasan a la partida: no se cierran al desmontar */
  const handedRef = useRef(false)
  const mountedRef = useRef(false)
  const onStartRef = useRef(onStart)
  onStartRef.current = onStart

  /** Lo que había elegido antes de que se le cerrara la pestaña (se manda una sola vez) */
  const restoreRef = useRef(rejoin)
  /** Anfitrión: a quién está por sacar de la sala */
  const [kicking, setKicking] = useState<{ id: string; name: string } | null>(null)

  /** Quiénes estaban y si estaban listos, para avisar con un sonido lo que hacen los demás (vacío hasta entrar) */
  const seatsRef = useRef<Map<string, boolean> | null>(null)
  const hearSeats = (players: RoomState['players']) => {
    const before = seatsRef.current
    const others = players.filter((p) => p.id !== accountId)
    seatsRef.current = new Map(others.map((p) => [p.id, !!p.ready]))
    if (!before) return
    if (others.some((p) => !before.has(p.id))) playSound('sala-entra')
    else if ([...before.keys()].some((id) => !others.some((p) => p.id === id))) playSound('sala-sale')
    else if (others.some((p) => p.ready && !before.get(p.id))) playSound('sala-listo')
  }
  useEffect(() => preloadSounds(['sala-entra', 'sala-sale', 'sala-listo']), [])

  const leave = () => {
    seatsRef.current = null
    meshRef.current?.close()
    meshRef.current = null
    linkRef.current?.close()
    linkRef.current = null
    setState(null)
  }

  /** Lo que hace la sala con cada mensaje del servidor (también al volver de una partida, con la misma conexión) */
  const handlersFor = (link: RoomLink): RoomHandlers => ({
        onState: (next) => {
          if (linkRef.current !== link) return
          if (!meshRef.current) {
            meshRef.current = new Mesh(link, accountId, next.hostId, meshHandlers())
          }
          meshRef.current.sync(next.players.map((p) => p.id))
          setState(next)
          hearSeats(next.players)
          const before = restoreRef.current
          const seat = next.players.find((p) => p.id === accountId)
          if (before && seat) {
            restoreRef.current = undefined
            if (before.character && !seat.character) link.send({ t: 'pick', character: before.character, color: before.color })
            if (before.vote && !seat.vote) link.send({ t: 'vote', map: before.vote })
          }
        },
        // Entró cuando la partida ya había terminado, y los demás vuelven a la sala
        onLobby: (next) => link.handlers.onState(next),
        onSignal: (from, data) => {
          if (linkRef.current === link) void meshRef.current?.signal(from, data)
        },
        onStart: (map, started) => {
          if (linkRef.current !== link) return
          // Volvió a una partida en curso: puede llegar antes que el estado de la sala
          meshRef.current ??= new Mesh(link, accountId, started.hostId, meshHandlers())
          handedRef.current = true
          onStartRef.current({ link, mesh: meshRef.current, state: started, map, myId: accountId })
        },
        onClosed: (reason) => {
          if (linkRef.current !== link) return
          meshRef.current?.close()
          meshRef.current = null
          linkRef.current = null
          setState(null)
          setError(reason)
        },
  })

  const meshHandlers = () => ({
    onChange: () => setTick((t) => t + 1),
    onMessage: () => undefined,
    onClose: () => undefined,
  })

  const connect = (code: string, key?: string) => {
    leave()
    setError(null)
    const me = { id: accountId, name, color: '', pass, maps: openMaps(accountId) }
    const link: RoomLink = new RoomLink(code, me, { onState: () => undefined, onSignal: () => undefined, onStart: () => undefined, onClosed: () => undefined }, key)
    link.handlers = handlersFor(link)
    linkRef.current = link
  }

  // Al abrir se crea una sala nueva y se entra como anfitrión; al volver de una partida, sigue la misma sala
  useEffect(() => {
    if (resume) {
      linkRef.current = resume.link
      meshRef.current = resume.mesh
      resume.link.keepAlive = false
      resume.mesh.handlers = meshHandlers()
      resume.link.handlers = handlersFor(resume.link)
      // En la partida pudo haber abierto otro mapa
      resume.link.setMaps(openMaps(accountId))
      resume.mesh.sync(resume.state.players.map((p) => p.id))
      mountedRef.current = true
      // Se sale de la sala al cerrar el modal, no en el desmontaje de prueba de React (en desarrollo monta dos veces)
      return () => {
        mountedRef.current = false
        window.setTimeout(() => {
          if (!mountedRef.current && !handedRef.current) leave()
        }, 0)
      }
    }
    if (rejoin) connect(rejoin.code, rejoin.key)
    else if (invite) connect(invite)
    return () => {
      if (!handedRef.current) leave()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // «Crear sala»: recién ahí se le pide una al servidor
  useEffect(() => {
    if (step !== 'create' || resume) return
    let cancelled = false
    createRoom()
      .then(({ code, key }) => {
        if (!cancelled) connect(code, key)
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // Esc cierra (y sale de la sala)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const owns = useOwned(accountId)
  /** Personaje sin comprar que tocó: se ofrece desbloquearlo */
  const [wanted, setWanted] = useState<string | null>(null)
  const me = state?.players.find((p) => p.id === accountId)
  const isHost = !!state && state.hostId === accountId
  const mesh = meshRef.current
  const waiting = state?.players.filter((p) => p.id !== accountId && isHost && !mesh?.isOpen(p.id)) ?? []
  const problem = state ? startProblem(state, true) ?? (waiting.length ? `Conectando con ${waiting.map((p) => p.name).join(', ')}…` : null) : null

  const pick = (character: string) => linkRef.current?.send({ t: 'pick', character, color: colorFor(accountId, character) })
  const vote = (map: RoomMapId) => linkRef.current?.send({ t: 'vote', map })
  // Al armarse la sala, el botón que se apretó ya no está: queda elegido el de invitar
  const inviteRef = useRef<HTMLButtonElement>(null)
  const inRoom = !!state
  useEffect(() => {
    if (inRoom && !dialog.current?.querySelector('.modal')?.contains(document.activeElement)) inviteRef.current?.focus({ preventScroll: true })
  }, [inRoom])

  const copy = (what: 'code' | 'link') => {
    if (!state) return
    navigator.clipboard?.writeText(what === 'code' ? state.code : inviteLink(state.code)).then(() => {
      setCopied(what)
      window.setTimeout(() => setCopied(null), 1500)
    }, () => undefined)
  }
  const cleanCode = (value: string) =>
    value
      .toUpperCase()
      .split('')
      .filter((c) => ROOM_CODE_LETTERS.includes(c))
      .join('')
      .slice(0, ROOM_CODE_LENGTH)

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation">
      <section className="modal room-modal" role="dialog" aria-modal="true" aria-labelledby="room-title">
        <header className="room-head">
          <h2 id="room-title">Multijugador</h2>
          {state && (
            <div className="room-code">
              <span aria-label="Código de la sala">{state.code}</span>
              <button type="button" className="btn small" onClick={() => copy('code')}>{copied === 'code' ? 'Copiado' : 'Copiar código'}</button>
              <button type="button" className="btn small" ref={inviteRef} onClick={() => copy('link')}>{copied === 'link' ? 'Copiado' : 'Copiar link'}</button>
            </div>
          )}
        </header>

        {state && !state.players.some((p) => p.id === state.hostId) && <p className="room-note" role="status">Al anfitrión se le cortó la conexión. Lo esperamos un minuto.</p>}
        {error && <p className="room-error" role="alert">{error}</p>}
        {!state && !error && step === 'create' && <p className="room-note">Creando sala…</p>}

        {!state && step === 'choose' && (
          <div className="room-choose">
            <button type="button" className="btn primary big" autoFocus onClick={() => (setError(null), setStep('create'))}>Crear sala</button>
            <button type="button" className="btn big" onClick={() => (setError(null), setStep('join'))}>Unirme con código</button>
          </div>
        )}

        {state && me && (
          <>
            <div className="room-columns">
            <div className="room-side">
            <h3>Jugadores ({state.players.length}/{ROOM_MAX_PLAYERS})</h3>
            <ul className="room-players">
              {state.players.map((p) => {
                const character = CHARACTERS.find((c) => c.id === p.character)
                const linked = p.id === accountId || (isHost ? mesh?.isOpen(p.id) : p.id === state.hostId ? mesh?.isOpen(p.id) : true)
                return (
                  <li key={p.id} className={`${p.id === accountId ? 'me' : ''}${character ? '' : ' picking'}`}>
                    <div className="room-player-portrait">
                      {character ? <Portrait character={character.id} color={p.color || defaultColorOf(character.id)} size="mini" /> : <span aria-hidden="true">?</span>}
                    </div>
                    <div className="room-player-info">
                      <PlayerLink target={{ id: p.id, name: p.name }}><strong>{p.name}</strong></PlayerLink>
                      <span className="room-player-character">{character?.name ?? 'Eligiendo personaje…'}</span>
                    </div>
                    <div className="room-player-tags">
                      {p.id === state.hostId && <small className="room-tag">Anfitrión</small>}
                      {p.id !== state.hostId && p.ready && <small className="room-tag ready">Listo</small>}
                      {!linked && <small className="room-tag pending">Conectando…</small>}
                      {isHost && p.id !== accountId && <button type="button" className="link room-kick" aria-label={`Expulsar a ${p.name} de la sala`} onClick={() => setKicking({ id: p.id, name: p.name })}>Expulsar</button>}
                    </div>
                  </li>
                )
              })}
              {Array.from({ length: ROOM_MAX_PLAYERS - state.players.length }, (_, i) => (
                <li key={`free-${i}`} className="free" aria-hidden="true">
                  <div className="room-player-portrait" />
                  <span>Lugar libre</span>
                </li>
              ))}
            </ul>

            <InviteFriends state={state} />

            <div className="room-pause">
              <span>Pausa compartida</span>
              <button
                type="button"
                role="switch"
                aria-checked={state.sharedPause}
                aria-label="Pausa compartida"
                className="st-toggle"
                disabled={!isHost}
                onClick={() => linkRef.current?.send({ t: 'sharedPause', on: !state.sharedPause })}
              />
            </div>

            {isHost ? (
              <div className="room-start">
                <button type="button" className="btn primary" disabled={!!problem} onClick={() => linkRef.current?.send({ t: 'start' })}>
                  Comenzar
                </button>
                {problem && <small className="room-note">{problem}</small>}
              </div>
            ) : (
              <div className="room-start">
                <button type="button" className={`btn${me.ready ? '' : ' primary'}`} aria-pressed={me.ready} disabled={!me.character || !me.vote} onClick={() => linkRef.current?.send({ t: 'ready', on: !me.ready })}>
                  {me.ready ? 'No estoy listo' : 'Estoy listo'}
                </button>
                <small className="room-note">{!me.character ? 'Elegí tu personaje.' : !me.vote ? 'Votá el mapa.' : me.ready ? 'Esperando a que el anfitrión comience.' : 'Avisá cuando estés listo.'}</small>
              </div>
            )}
            </div>
            <div className="room-picks">
            <h3>Tu personaje</h3>
            <div className="room-characters">
              {CHARACTERS.map((c) => (
                <button key={c.id} type="button" className={`room-character${(wanted ?? me.character) === c.id ? ' selected' : ''}${owns(c.id) ? '' : ' locked'}`} aria-pressed={me.character === c.id} onClick={() => {
                  setWanted(owns(c.id) ? null : c.id)
                  if (owns(c.id)) pick(c.id)
                }}>
                  <Portrait character={c.id} color={colorFor(accountId, c.id)} size="card" locked={!owns(c.id)} />
                  <span>{c.name}</span>
                  {!owns(c.id) && <CharacterPrice characterId={c.id} />}
                </button>
              ))}
            </div>

            {wanted && (
              <UnlockCharacter
                accountId={accountId}
                characterId={wanted}
                onUnlock={() => {
                  pick(wanted)
                  setWanted(null)
                }}
              />
            )}

            <h3>Mapa</h3>
            <div className="room-maps">
              {ROOM_MAPS.map((m) => {
                const voters = state.players.filter((p) => p.vote === m.id)
                const missing = missingMap(state.players, m.id)
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`room-map${me.vote === m.id ? ' selected' : ''}`}
                    aria-pressed={me.vote === m.id}
                    disabled={missing.length > 0}
                    style={{ backgroundImage: `linear-gradient(180deg, rgba(11,9,10,0.1) 20%, rgba(11,9,10,0.92) 85%), url('${sceneOf(m.id)}')` }}
                    onClick={() => vote(m.id)}
                  >
                    <strong>{m.name}</strong>
                    <em className="map-difficulty">{difficultyText(m.id)}</em>
                    {missing.length > 0 ? (
                      <small className="map-lock">{missing.some((p) => p.id === accountId) ? `Para abrirlo: ${MAP_LOCKS[m.id]?.how}` : `Bloqueado: le falta a ${missing.map((p) => p.name).join(' y ')}`}</small>
                    ) : (
                      <small>{voters.length === 1 ? '1 voto' : `${voters.length} votos`}</small>
                    )}
                    {/* Quién lo votó: el retrato de cada uno (con su nombre al pasar el mouse) */}
                    <span className="room-voters" aria-label={voters.length ? `Votado por ${voters.map((p) => p.name).join(', ')}` : undefined}>
                      {voters.map((p) => (
                        <span key={p.id} className="room-voter" title={p.name}>
                          {p.character ? <Portrait character={p.character} color={p.color || defaultColorOf(p.character)} size="mini" /> : p.name.slice(0, 1)}
                        </span>
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>

            </div>
            </div>
          </>
        )}

        {step === 'join' && !state && <form
          className="room-join"
          onSubmit={(e) => {
            e.preventDefault()
            if (joinCode.length === ROOM_CODE_LENGTH) connect(joinCode)
          }}
        >
          <label htmlFor="room-join-code">Código de la sala</label>
          <input id="room-join-code" autoFocus value={joinCode} maxLength={ROOM_CODE_LENGTH} autoComplete="off" spellCheck={false} onChange={(e) => setJoinCode(cleanCode(e.target.value))} />
          <button type="submit" className="btn" disabled={joinCode.length !== ROOM_CODE_LENGTH}>Unirse</button>
        </form>}

        <div className="room-foot">
          {!state && step !== 'choose' && <button type="button" className="btn ghost" onClick={() => (leave(), setError(null), setStep('choose'))}>Volver</button>}
          <button type="button" className="btn room-close" onClick={onClose}>Salir</button>
        </div>
      </section>
      {kicking && (
        <ConfirmModal
          title={`¿Expulsar a ${kicking.name}?`}
          text="Sale de la sala y no puede volver a entrar."
          confirm="Expulsar"
          onConfirm={() => {
            linkRef.current?.send({ t: 'kick', id: kicking.id })
            setKicking(null)
          }}
          onCancel={() => setKicking(null)}
        />
      )}
    </div>
  )
}
