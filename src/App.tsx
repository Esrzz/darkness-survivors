import { useEffect, useMemo, useRef, useState } from 'react'
import AuroraBackground from './components/AuroraBackground'
import CharacterSelectModal from './components/CharacterSelectModal'
import UpdateModal from './components/UpdateModal'
import UnlockCeremony from './components/UnlockCeremony'
import ConfirmModal from './components/ConfirmModal'
import CollectionModal, { type CollectionTab } from './components/CollectionModal'
import UsersModal from './components/UsersModal'
import ShopModal from './components/ShopModal'
import Header from './components/Header'
import GameScreen from './components/GameScreen'
import LoginScreen from './components/LoginScreen'
import PasswordModal from './components/PasswordModal'
import SettingsModal, { type SettingsTab } from './components/SettingsModal'
import RoomModal, { type NetSession } from './components/RoomModal'
import RankingModal from './components/RankingModal'
import PatchNotesModal from './components/PatchNotesModal'
import MapSelectModal, { readLastMap, storeLastMap } from './components/MapSelectModal'
import type { MapId } from './game/maps'
import StartScreen from './components/StartScreen'
import DailyModal from './components/DailyModal'
import MissionsModal from './components/MissionsModal'
import FriendsModal, { InviteNotice } from './components/FriendsModal'
import { dailyOf, dayOf, type Daily } from '../shared/daily'
import FullModal from './components/FullModal'
import ProfileHost from './components/ProfileModal'
import SupportModal from './components/SupportModal'
import ReviewsModal from './components/ReviewsModal'
import TicketsModal from './components/TicketsModal'
import { findUpdate, showPresence, type Update } from './lib/desktop'
import { PATCH, readSeenPatch, storeSeenPatch } from './lib/patchSeen'
import {
  checkSession,
  consumeLoginFragment,
  endGuest,
  LOGIN_ERRORS,
  readGuest,
  readToken,
  sessionFromToken,
  startGuest,
  storeToken,
  type Session,
} from './lib/auth'
import { DEFAULT_CHARACTER, readCharacter, storeCharacter } from './lib/character'
import { lookText, readLook, storeLook } from './lib/look'
import { useMembers } from './lib/members'
import { pwHasPassword } from './lib/password'
import { playMusic } from './lib/audio'
import { useSettings } from './lib/settingsStore'
import { ACCOUNT_ERRORS, accountMe, listReviews, listTickets, logoutAccount, moveLocalData, readAccount, storeAccount, type StoredAccount, myTickets } from './lib/account'
import { cloudSettled, startCloud } from './lib/cloud'
import { isCut, recoverRuns, runsAlive } from './lib/runSave'
import { clearLive, readLive, type LiveRun } from './lib/runLive'
import { findLastRoom } from './net/room'
import { newAchievements } from './lib/news'
import { connectGold, useGold } from './lib/gold'
import { GOLD_ADMIN, type Role } from '../shared/gold'
import { openProfile } from './lib/profileView'
import { openMaps, ownsCharacter, seeShop } from './lib/progress'
import { clearInvite, takeInvite } from './lib/invite'
import { ITCH_ERRORS, linkItch, takeItch } from './lib/full'
import { DEMO_MAP } from '../shared/full'

/** Si la página se abrió volviendo de itch.io (se lee una sola vez) */
let itchBack = takeItch()

export default function App() {
  const [token, setToken] = useState<string | null>(() => readToken())
  const [loginError, setLoginError] = useState<string | null>(null)
  // Invitado: sin token, para probar desde varios dispositivos sin Discord
  const [guest, setGuest] = useState<Session | null>(() => (readToken() ? null : readGuest()))
  // Cuenta del juego (nombre y contraseña)
  const [account, setAccount] = useState<StoredAccount | null>(() => (readToken() ? null : readAccount()))
  const session = sessionFromToken(token) ?? account ?? guest
  /** Sesión con la que se habla con el servidor (Discord, perfil de Gaming Zone o cuenta del juego); los invitados no tienen */
  const authToken = token ?? account?.token ?? null
  const { banned: goldBanned, role: goldRole, full, fullOf, elsewhere, friends } = useGold()
  // Rango: el Owner (Misunder) y los Developer que él nombra; solo con sesión de Discord o de Gaming Zone
  const role: Role | null = !token ? null : session?.id === GOLD_ADMIN ? 'owner' : goldRole === 'dev' ? 'dev' : null
  const isDev = role !== null
  const ticketDev = isDev
  /** Tiene el juego completo (si no, la demo) */
  const fullKnown = fullOf !== null && fullOf === session?.id
  const hasFull = isDev || (fullKnown && full)
  const { members } = useMembers()
  const [playing, setPlaying] = useState(false)
  const [characterSelectOpen, setCharacterSelectOpen] = useState(false)
  // Jugar solo: primero el mapa (se recuerda el último) y después el personaje
  const [mapSelectOpen, setMapSelectOpen] = useState(false)
  const [soloMap, setSoloMap] = useState<MapId>(readLastMap)
  // Contraseña del perfil: se crea tras el primer ingreso con Discord y se puede cambiar desde el encabezado
  const [pwModal, setPwModal] = useState<'create' | 'change' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** Pestaña con que se abre Configuración (si no, la primera) */
  const [settingsTab, setSettingsTab] = useState<SettingsTab | undefined>(undefined)
  /** Invitado que quiere cerrar sesión: se pregunta, porque se borra lo que jugó */
  const [leavingGuest, setLeavingGuest] = useState(false)
  // Personaje y color: se eligen al darle a Jugar y se guardan por cuenta en este navegador; el color también se
  // cambia desde Configuración → Cuenta
  const [chosenCharacter, setChosenCharacter] = useState<{ id: string; character: string } | null>(null)
  const [hudEditing, setHudEditing] = useState(false)
  const [collection, setCollection] = useState<CollectionTab | null>(null)
  const [shopOpen, setShopOpen] = useState(false)
  /** Panel de usuarios: true, o con quién abrirlo */
  const [goldOpen, setGoldOpen] = useState<boolean | { id: string; name: string }>(false)
  const [openTickets, setOpenTickets] = useState(0)
  const [supportOpen, setSupportOpen] = useState(false)
  const [ticketsOpen, setTicketsOpen] = useState(false)
  const [reviewsOpen, setReviewsOpen] = useState(false)
  const [openReviews, setOpenReviews] = useState(0)
  /** Ticket desde el que se abrió el panel de usuarios: al cerrarlo se vuelve ahí */
  const [backToTicket, setBackToTicket] = useState<number | null>(null)
  // Tickets sin resolver, para el número al lado de Tickets: al entrar, cada 2 minutos y al cerrar la ventana de tickets
  useEffect(() => {
    if (!ticketDev || !token || ticketsOpen || reviewsOpen) return
    const count = () => {
      void listReviews(token).then((r) => r.ok && setOpenReviews(r.value.length))
      void listTickets(token).then((r) => {
        if (r.ok) setOpenTickets(r.value.filter((t) => !t.done).length)
      })
    }
    count()
    const timer = window.setInterval(count, 120_000)
    return () => window.clearInterval(timer)
  }, [ticketDev, token, ticketsOpen, reviewsOpen])
  // Respuestas de soporte sin leer: al entrar, al volver de una partida y al cerrar Soporte
  useEffect(() => {
    setReplies(0)
    if (!authToken || playing || supportOpen) return
    let off = false
    void myTickets(authToken).then((r) => {
      if (!off && r.ok) setReplies(r.value.filter((t) => t.unread).length)
    })
    return () => {
      off = true
    }
  }, [authToken, playing, supportOpen])
  // Jugar con amigos: la sala abierta y, al comenzar, la partida en red
  const [roomOpen, setRoomOpen] = useState(false)
  /** Código de la sala a la que lo invitaron con un link: se abre apenas entra a su cuenta */
  const [invite, setInvite] = useState<string | null>(takeInvite)
  const [rankingOpen, setRankingOpen] = useState<boolean | string>(false)
  const [friendsOpen, setFriendsOpen] = useState(false)
  const [missionsOpen, setMissionsOpen] = useState(false)
  // Desafío del día: el de hoy (se mira cada minuto si cambió) y, si se está jugando uno, cuál
  const [today, setToday] = useState(() => dailyOf())
  useEffect(() => {
    const timer = window.setInterval(() => setToday((now) => (now.day === dayOf() ? now : dailyOf())), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const [dailyOpen, setDailyOpen] = useState(false)
  const [daily, setDaily] = useState<Daily | null>(null)
  /** Partida cortada que se está siguiendo */
  const [resume, setResume] = useState<LiveRun | null>(null)
  const [patchNotesOpen, setPatchNotesOpen] = useState(false)
  /** Última versión cuyas notas vio en este navegador (el que recién llega arranca en esta) */
  const [seenPatch, setSeenPatch] = useState(readSeenPatch)
  const [replies, setReplies] = useState(0)
  const [net, setNet] = useState<NetSession | null>(null)
  // Cada partida en red de la misma sala es una pantalla nueva; al volver a la sala, esta sigue abierta
  const [netRound, setNetRound] = useState(0)
  const [lobby, setLobby] = useState<NetSession | null>(null)
  // En plena partida no cambia, aunque le den el juego completo: la partida empezaría de nuevo
  const canAllRef = useRef(hasFull)
  const mapRef = useRef<MapId>(DEMO_MAP)
  if (!playing) {
    canAllRef.current = hasFull
    // El último que jugó puede estar cerrado en esta cuenta
    mapRef.current = hasFull && session && openMaps(session.id).includes(soloMap) ? soloMap : DEMO_MAP
  }
  const canAll = canAllRef.current
  const map = mapRef.current
  const character = !session || !canAll
    ? DEFAULT_CHARACTER
    : chosenCharacter?.id === session.id
      ? chosenCharacter.character
      : (readCharacter(session.id) ?? DEFAULT_CHARACTER)
  // Ropa y pelo guardados para ese personaje (se fija al empezar: en plena partida no cambia)
  const playedCharacter = resume?.character ?? daily?.character ?? character
  const look = useMemo(() => (resume ? resume.color : session ? lookText(readLook(session.id, playedCharacter)) : ''), [session?.id, playedCharacter, playing, resume])

  // Música del menú fuera de la partida (la de la partida la pone GameScreen)
  const { menuMusic } = useSettings().other
  useEffect(() => {
    if (!playing) playMusic(menuMusic)
  }, [playing, menuMusic])

  // Oro en vivo: también en plena partida
  const accountId = session?.id
  const accountName = session?.name ?? ''
  useEffect(() => (accountId ? connectGold({ id: accountId, name: accountName }, authToken) : undefined), [accountId, accountName, authToken])

  // Guardado en el servidor (los invitados no): en plena partida no se recarga la página
  // (tampoco mientras la cuenta se usa en otro navegador)
  const playingRef = useRef(playing)
  playingRef.current = playing || elsewhere
  useEffect(() => {
    if (!accountId || !authToken) return
    return startCloud(accountId, authToken, () => playingRef.current, () => {
      storeToken(null)
      setToken(null)
      storeAccount(null)
      setAccount(null)
      setLoginError(ACCOUNT_ERRORS.session)
    })
  }, [accountId, authToken])

  // Partidas que quedaron cortadas (se cerró la pestaña): lo ganado se suma a la cuenta, después de bajar lo del servidor
  /** Sala en la que estaba cuando se le cerró la pestaña (si todavía puede volver) */
  const [lastRoom, setLastRoom] = useState<Awaited<ReturnType<typeof findLastRoom>>>(null)
  const [rejoining, setRejoining] = useState(false)
  const [recovered, setRecovered] = useState<{ runs: number; coins: number } | null>(null)
  /** Partida de un solo jugador que se cortó y puede seguir */
  const [live, setLive] = useState<LiveRun | null>(null)
  /** Cobra las partidas cortadas; con `all`, también la que se podía seguir */
  const settleRuns = async (id: string, room?: string, all = false) => {
    const alive = await runsAlive()
    const saved = readLive(id)
    const open = saved && isCut(saved.key, alive) ? saved : null
    if (open && all) clearLive(open.key)
    setLive(all ? null : open)
    return recoverRuns(id, alive, room, all ? undefined : open?.key)
  }
  // Al empezar otra partida jugando solo, la que había quedado se cobra
  useEffect(() => {
    if (playing && accountId && live && !resume && !net) void settleRuns(accountId, undefined, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing])
  useEffect(() => {
    setLive(null)
    setRecovered(null)
    if (!accountId) return
    let off = false
    setLastRoom(null)
    void Promise.all([findLastRoom(accountId), cloudSettled()]).then(async ([room]) => {
      if (off) return
      setLastRoom(room)
      const found = await settleRuns(accountId, room?.playing ? room.code : undefined)
      if (off) return
      if (found.runs) setRecovered(found)
    })
    return () => {
      off = true
    }
  }, [accountId])

  // La sesión de una cuenta del juego puede haber vencido
  useEffect(() => {
    if (!account) return
    let off = false
    accountMe(account.token).then((r) => {
      if (off || r.ok || r.error !== 'session') return
      storeAccount(null)
      setAccount(null)
      setLoginError(ACCOUNT_ERRORS.session)
    })
    return () => {
      off = true
    }
  }, [account])

  // En la aplicación de Windows: al llegar al menú se mira si hay una versión nueva, y qué se muestra en Discord
  const [update, setUpdate] = useState<Update | null>(null)
  useEffect(() => {
    if (playing) return
    showPresence({ details: roomOpen ? 'En una sala' : 'En el menú' })
    if (roomOpen) return
    let off = false
    void findUpdate().then((found) => !off && found && setUpdate(found))
    return () => {
      off = true
    }
  }, [playing, roomOpen])

  // Al volver de Discord
  useEffect(() => {
    const r = consumeLoginFragment()
    if (!r) return
    if (r.token && sessionFromToken(r.token)) {
      storeToken(r.token)
      setToken(r.token)
    } else setLoginError(LOGIN_ERRORS[r.error ?? ''] ?? LOGIN_ERRORS.exchange)
  }, [])

  // Si el Worker de Gaming Zone dice que la sesión ya no vale, se cierra
  useEffect(() => {
    if (!token) return
    let off = false
    checkSession(token).then((ok) => {
      if (!ok && !off) {
        storeToken(null)
        setToken(null)
        setLoginError('Tu sesión venció. Iniciá sesión de nuevo.')
      }
    })
    return () => {
      off = true
    }
  }, [token])

  // Si la cuenta todavía no tiene contraseña, hay que crearla (igual que en Nonogram Zone)
  useEffect(() => {
    if (!token) return
    let off = false
    pwHasPassword(token).then((set) => {
      if (!off && set === false) setPwModal('create')
    })
    return () => {
      off = true
    }
  }, [token])

  const member = members.find((m) => m.id === session?.id)
  const name = member?.name ?? session?.name ?? ''

  useEffect(() => {
    if (!accountId || !invite || playing || !fullKnown) return
    if (hasFull) return setRoomOpen(true)
    // Lo invitaron, pero jugar en red es de la versión completa (la invitación queda por si la consigue ahora)
    setFullOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, invite, fullKnown, hasFull])

  // Versión completa: la ventana, y el aviso cuando la cuenta la consigue con el juego abierto
  const [fullOpen, setFullOpen] = useState(false)
  const [itchChecking, setItchChecking] = useState(false)
  const [itchProblem, setItchProblem] = useState<string | null>(null)
  const wasRef = useRef<{ id?: string; full: boolean }>({ full: true })
  useEffect(() => {
    if (!accountId || !fullKnown || playing) return
    const was = wasRef.current
    wasRef.current = { id: accountId, full: hasFull }
    if (was.id === accountId && !was.full && hasFull) setFullOpen(true)
  }, [accountId, fullKnown, hasFull, playing])
  // Al volver de itch.io: se comprueba la compra
  useEffect(() => {
    const back = itchBack
    if (!back || !authToken || accountId !== back.account) return
    itchBack = null
    setFullOpen(true)
    setItchChecking(true)
    void linkItch(authToken, back).then((error) => {
      setItchChecking(false)
      setItchProblem(error && ITCH_ERRORS[error])
    })
  }, [accountId, authToken])

  const logout = () => {
    storeToken(null)
    setToken(null)
    if (account) void logoutAccount(account.token)
    storeAccount(null)
    setAccount(null)
    if (guest) endGuest(guest)
    setGuest(null)
    setPwModal(null)
    setSettingsOpen(false)
    setLeavingGuest(false)
    setHudEditing(false)
    setCharacterSelectOpen(false)
    setMapSelectOpen(false)
    setCollection(null)
    setFriendsOpen(false)
    setMissionsOpen(false)
    setDailyOpen(false)
    setDaily(null)
    setResume(null)
    setRankingOpen(false)
    setFullOpen(false)
    openProfile(null)
    setGoldOpen(false)
    setPlaying(false)
  }

  const takeToken = (t: string) => {
    storeToken(t)
    setToken(t)
    setLoginError(null)
  }

  /** Entró con una cuenta del juego; si venía de invitado, se lleva lo que jugó */
  const takeAccount = (a: StoredAccount) => {
    if (guest) {
      moveLocalData(guest.id, a.id)
      try {
        localStorage.removeItem('ds-guest')
      } catch {
        /* sin almacenamiento */
      }
      setGuest(null)
    }
    storeAccount(a)
    setAccount(a)
    setLoginError(null)
  }

  const enterAsGuest = () => {
    setGuest(startGuest())
    setLoginError(null)
  }

  return (
    <>
      <AuroraBackground />
      {/* Al pasar del menú a la partida (y al revés), la pantalla nueva sale de la oscuridad */}
      <div key={playing ? `partida-${netRound}` : 'menu'} className="screen-fade" aria-hidden="true" />
      <UnlockCeremony />
      {update && !playing && <UpdateModal update={update} />}
      <ProfileHost me={session ? { id: session.id, name } : null} />
      {session && goldBanned ? (
        <main className="stage">
          <div className="card">
            <h2>Cuenta bloqueada</h2>
            <p className="muted">Esta cuenta está bloqueada. Si creés que es un error, escribinos desde Soporte.</p>
            <button className="btn" type="button" onClick={() => setSupportOpen(true)}>Soporte</button>
            <button className="btn ghost" type="button" onClick={logout}>Cerrar sesión</button>
          </div>
          {supportOpen && <SupportModal token={authToken} name={session.name} onClose={() => setSupportOpen(false)} />}
        </main>
      ) : session && elsewhere && !playing ? (
        <main className="stage">
          <div className="card">
            <h2>Tu cuenta está abierta en otro lado</h2>
            <p className="muted">Se usa en un solo navegador a la vez. Si seguís acá, se corta en el otro.</p>
            <button className="btn primary" type="button" autoFocus onClick={() => location.reload()}>Seguir acá</button>
            <button className="btn ghost" type="button" onClick={logout}>Cerrar sesión</button>
          </div>
        </main>
      ) : !session ? (
        <LoginScreen members={members} error={loginError} onToken={takeToken} onAccount={takeAccount} onGuest={enterAsGuest} />
      ) : (
        <>
          {!playing && <Header accountId={session.id} name={name} avatar={member?.avatar ?? null} onLogout={guest ? () => setLeavingGuest(true) : logout} onSettings={() => (setSettingsTab(undefined), setSettingsOpen(true))} onSave={guest ? () => (setSettingsTab('cuenta'), setSettingsOpen(true)) : undefined} onGold={isDev ? () => setGoldOpen(true) : undefined} role={role} />}
          {!playing ? (
            <StartScreen lastRoom={roomOpen ? null : lastRoom} onRejoin={() => (setRejoining(true), setRoomOpen(true))} onForgetRoom={() => setLastRoom(null)} live={live && (hasFull || (live.map === DEMO_MAP && live.character === DEFAULT_CHARACTER)) ? live : null} onResume={() => { setResume(live); setLive(null); setDaily(live?.day ? dailyOf(live.day) : null); setPlaying(true) }} onSettle={() => void settleRuns(session.id, undefined, true).then((found) => found.runs && setRecovered(found))} recovered={recovered} onRecovered={() => setRecovered(null)} accountId={session.id} character={character} map={map} onFull={fullKnown && !hasFull ? () => setFullOpen(true) : undefined} onRepeat={ownsCharacter(session.id, character) ? () => setPlaying(true) : undefined} news={collection ? 0 : newAchievements(session.id).length} onPlay={() => setMapSelectOpen(true)} onCollection={setCollection} daily={today} onDaily={() => setDailyOpen(true)} onMissions={role === 'owner' ? () => setMissionsOpen(true) : undefined} onFriends={() => setFriendsOpen(true)} friendsOnline={friends?.filter((f) => f.online).length ?? 0} friendsAsking={friends?.filter((f) => f.state === 'asked').length ?? 0} onInvite={() => (hasFull ? setRoomOpen(true) : setFullOpen(true))} onRanking={() => setRankingOpen(true)} onShop={() => setShopOpen(true)} onPatchNotes={() => setPatchNotesOpen(true)} newPatch={seenPatch !== PATCH} onSupport={() => setSupportOpen(true)} replies={replies} onTickets={ticketDev ? () => setTicketsOpen(true) : undefined} openTickets={openTickets} onReviews={ticketDev ? () => setReviewsOpen(true) : undefined} openReviews={openReviews} onDevMenu={isDev ? () => setGoldOpen(true) : undefined} />
          ) : (
            <GameScreen
              key={netRound}
              accountId={session.id}
              character={playedCharacter}
              color={look}
              name={name}
              net={net ?? undefined}
              soloMap={resume?.map ?? daily?.map ?? map}
              resume={resume ?? undefined}
              daily={daily ?? undefined}
              full={canAll}
              onFull={fullKnown && !hasFull ? () => setFullOpen(true) : undefined}
              dev={isDev}
              menuOpen={settingsOpen || hudEditing || pwModal !== null}
              editingHud={hudEditing}
              onEditHudDone={() => setHudEditing(false)}
              onSettings={() => (setSettingsTab(undefined), setSettingsOpen(true))}
              onRetry={(next) => {
                setResume(null)
                if (next) {
                  mapRef.current = next
                  setSoloMap(next)
                  storeLastMap(next)
                }
                setNetRound((n) => n + 1)
              }}
              onNetStart={(map, state) => {
                if (!net) return
                setNet({ ...net, map, state })
                setNetRound((n) => n + 1)
              }}
              onNetLobby={(state) => {
                if (!net) return
                setLobby({ ...net, state })
                setNet(null)
                setPlaying(false)
                setRoomOpen(true)
              }}
              onExit={() => {
                net?.mesh.close()
                net?.link.close()
                setNet(null)
                setDaily(null)
                setResume(null)
                setPlaying(false)
              }}
            />
          )}
          {settingsOpen && (
            <SettingsModal
              initialTab={settingsTab}
              onClose={() => setSettingsOpen(false)}
              onMoveAnything={
                playing
                  ? () => {
                      setSettingsOpen(false)
                      setHudEditing(true)
                    }
                  : undefined
              }
              authToken={authToken ?? undefined}
              onRegister={guest ? (a) => takeAccount(a) : undefined}
              onPassword={
                token
                  ? () => {
                      setSettingsOpen(false)
                      setPwModal('change')
                    }
                  : undefined
              }
            />
          )}
          {leavingGuest && !playing && (
            <ConfirmModal
              title="¿Cerrar sesión?"
              text="Estás como invitado: se borra todo lo que jugaste (monedas, personajes, logros y récords) y no se puede recuperar. Si creás una cuenta, queda guardado."
              other={{ label: 'Crear cuenta', onClick: () => (setLeavingGuest(false), setSettingsTab('cuenta'), setSettingsOpen(true)) }}
              confirm="Borrar y cerrar sesión"
              onConfirm={logout}
              onCancel={() => setLeavingGuest(false)}
            />
          )}
          {roomOpen && !playing && (
            <RoomModal
              accountId={session.id}
              name={name}
              resume={lobby ?? undefined}
              invite={invite ?? undefined}
              rejoin={rejoining ? (lastRoom ?? undefined) : undefined}
              onClose={() => {
                setRejoining(false)
                setLastRoom(null)
                clearInvite()
                setInvite(null)
                setRoomOpen(false)
                setLobby(null)
              }}
              onStart={(started) => {
                setRejoining(false)
                setLastRoom(null)
                clearInvite()
                setInvite(null)
                setLobby(null)
                setNetRound((n) => n + 1)
                setNet(started)
                setRoomOpen(false)
                setPlaying(true)
              }}
            />
          )}
          {friendsOpen && !playing && (
            <FriendsModal
              guest={!!guest}
              onRegister={() => (setFriendsOpen(false), setSettingsTab('cuenta'), setSettingsOpen(true))}
              onRoom={() => (setFriendsOpen(false), hasFull ? setRoomOpen(true) : setFullOpen(true))}
              onClose={() => setFriendsOpen(false)}
            />
          )}
          {missionsOpen && !playing && role === 'owner' && <MissionsModal onClose={() => setMissionsOpen(false)} />}
          {!playing && !roomOpen && <InviteNotice onAccept={(i) => (setFriendsOpen(false), setInvite(i.code))} />}
          {dailyOpen && !playing && (
            <DailyModal
              accountId={session.id}
              daily={today}
              onFull={hasFull || today.free ? undefined : () => setFullOpen(true)}
              onRanking={() => setRankingOpen(today.board)}
              onPlay={() => (setDailyOpen(false), setDaily(today), setPlaying(true))}
              onClose={() => setDailyOpen(false)}
            />
          )}
          {fullOpen && (
            <FullModal
              accountId={session.id}
              guest={!!guest}
              checking={itchChecking}
              problem={itchProblem}
              full={hasFull}
              onRegister={() => (setFullOpen(false), setSettingsTab('cuenta'), setSettingsOpen(true))}
              onClose={() => {
                setFullOpen(false)
                setItchProblem(null)
                if (!hasFull && invite) {
                  clearInvite()
                  setInvite(null)
                }
              }}
            />
          )}
          {rankingOpen && !playing && <RankingModal map={rankingOpen === true ? undefined : rankingOpen} accountId={session.id} onClose={() => setRankingOpen(false)} />}
          {patchNotesOpen && !playing && <PatchNotesModal seen={seenPatch} onClose={() => (setPatchNotesOpen(false), storeSeenPatch(), setSeenPatch(PATCH))} />}
          {goldOpen && !playing && <UsersModal members={members} viewer={role ?? 'dev'} initial={goldOpen === true ? undefined : goldOpen} onClose={() => {
                setGoldOpen(false)
                if (backToTicket !== null) setTicketsOpen(true)
              }} />}
          {supportOpen && !playing && <SupportModal token={authToken} name={session.name} onClose={() => setSupportOpen(false)} />}
          {reviewsOpen && !playing && token && <ReviewsModal token={token} onUser={isDev ? (u) => (setReviewsOpen(false), setGoldOpen(u)) : undefined} onClose={() => setReviewsOpen(false)} />}
          {ticketsOpen && !playing && token && <TicketsModal
              token={token}
              focus={backToTicket}
              onUser={isDev ? (u, ticket) => (setBackToTicket(ticket), setTicketsOpen(false), setGoldOpen(u)) : undefined}
              onClose={() => (setBackToTicket(null), setTicketsOpen(false))}
            />}
          {shopOpen && !playing && <ShopModal accountId={session.id} onClose={() => (seeShop(session.id), setShopOpen(false))} />}
          {collection && !playing && <CollectionModal accountId={session.id} tab={collection} onFull={fullKnown && !hasFull ? () => setFullOpen(true) : undefined} onClose={() => setCollection(null)} />}
          {mapSelectOpen && !playing && (
            <MapSelectModal
              accountId={session.id}
              current={map}
              full={hasFull}
              onFull={() => setFullOpen(true)}
              onCancel={() => setMapSelectOpen(false)}
              onChoose={(map) => {
                setSoloMap(map)
                storeLastMap(map)
                setMapSelectOpen(false)
                setCharacterSelectOpen(true)
              }}
            />
          )}
          {characterSelectOpen && (
            <CharacterSelectModal
              accountId={session.id}
              currentCharacter={character}
              full={hasFull}
              onFull={() => setFullOpen(true)}
              onCancel={() => {
                setCharacterSelectOpen(false)
                setMapSelectOpen(true)
              }}
              onConfirm={(characterId) => {
                // El color único de antes queda guardado en el personaje que se venía usando
                storeLook(session.id, character, readLook(session.id, character))
                storeCharacter(session.id, characterId)
                setChosenCharacter({ id: session.id, character: characterId })
                setCharacterSelectOpen(false)
                setPlaying(true)
              }}
            />
          )}
          {pwModal && token && (
            <PasswordModal
              mode={pwModal}
              token={token}
              onDone={() => setPwModal(null)}
              onCancel={() => (pwModal === 'create' ? logout() : setPwModal(null))}
              onSessionLost={() => {
                logout()
                setLoginError('Tu sesión venció. Iniciá sesión de nuevo.')
              }}
            />
          )}
        </>
      )}
    </>
  )
}
