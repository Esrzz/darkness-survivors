import { useEffect, useState, useSyncExternalStore } from 'react'
import { ENEMY_DAMAGE, ENEMY_INFO, enemyDamage, type EnemyKind } from '../game/engine'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { COLORS } from '../lib/color'
import { mapOpenedBy } from '../../shared/room'
import { COLOR_TASKS, emptyCharacterStats, onProgress, readProgress, unlockedColors } from '../lib/progress'
import { Portrait } from './CharacterSelectModal'
import LookEditor, { useLook } from './LookEditor'
import UnlockCharacter, { useOwned } from './UnlockCharacter'
import { isCalm } from '../lib/settingsStore'
import { ACHIEVEMENT_GROUPS, achievementIcon, inDemo, rewardOf, rewardSum, ACHIEVEMENTS, claimAchievements, isTimeMetric, metricValue, nearest, unclaimed, type Achievement } from '../lib/achievements'
import { statsOf } from '../game/characters'
import { playSound } from '../lib/audio'
import { purchaseFx } from '../lib/fx'
import { markAchievementsSeen, newAchievements } from '../lib/news'
import { formatTime } from '../lib/ranking'
import type { Progress } from '../lib/progress'
import { BASE_WEAPONS, EVOLUTIONS, introOf, PASSIVES, WEAPONS } from '../game/upgrades'
import type { WeaponId } from '../game/weapons'
import { useDialog } from '../lib/dialog'

export type CollectionTab = 'bestiario' | 'logros' | 'desbloqueados' | 'personalizar'

const TABS: { id: CollectionTab; label: string }[] = [
  { id: 'bestiario', label: 'Bestiario' },
  { id: 'logros', label: 'Logros' },
  { id: 'desbloqueados', label: 'Desbloqueados' },
  { id: 'personalizar', label: 'Personalizar' },
]

interface Props {
  accountId: string
  tab: CollectionTab
  /** Está en la demo: abre la ventana de la versión completa */
  onFull?: () => void
  onClose: () => void
}

/** Dibujo de cada enemigo para su ficha: su hoja, con 11 cuadros en fila salvo que diga otra cosa. */
type Listed = Exclude<EnemyKind, 'cerco'>
const ENEMY_ART: Record<Listed, { src: string; frameWidth: number; frameHeight: number; frames?: number; walk?: number; fps?: number }> = {
  cuervo: { src: '/game/raven.webp', frameWidth: 132, frameHeight: 182 },
  zombie: { src: '/game/zombie-cartoon.webp', frameWidth: 256, frameHeight: 352 },
  ghost: { src: '/game/ghost.webp', frameWidth: 132, frameHeight: 173 },
  esqueleto: { src: '/game/esqueleto.webp', frameWidth: 153, frameHeight: 240, frames: 12 },
  sepulturero: { src: '/game/sepulturero.webp', frameWidth: 270, frameHeight: 300, frames: 12 },
  rey: { src: '/game/rey-esqueleto.webp', frameWidth: 254, frameHeight: 300, frames: 12 },
  arbol: { src: '/game/arbol-maldito.webp', frameWidth: 227, frameHeight: 300, frames: 12 },
  cazador: { src: '/game/cazador-maldito.webp', frameWidth: 208, frameHeight: 240, frames: 12, walk: 8 },
  // (la hoja sigue con otros cuadros: en la ficha solo camina)
  ahogado: { src: '/game/ahogado.webp', frameWidth: 226, frameHeight: 292, frames: 20, walk: 12, fps: 15 },
  llorona: { src: '/game/llorona.webp', frameWidth: 278, frameHeight: 300, frames: 17, walk: 10 },
}
const ORDER: Listed[] = ['cuervo', 'zombie', 'ghost', 'esqueleto', 'cazador', 'ahogado', 'sepulturero', 'rey', 'arbol', 'llorona']
/** Dónde buscar a cada enemigo que todavía no se encontró */
const WHERE: Record<Listed, string> = {
  cuervo: 'Llega volando, en bandadas, en cualquier mapa.',
  zombie: 'Camina por todos los mapas desde el primer minuto.',
  ghost: 'Ronda Teodelina fúnebre, el Salón del Castillo, el Bosque maldito y el Pantano de las Ánimas.',
  esqueleto: 'Sale en todos los mapas; cuanto más aguantes, más hay.',
  sepulturero: 'Es un jefe: aparece si aguantás lo suficiente, en cualquier mapa.',
  cazador: 'Acecha entre los árboles del Bosque maldito y ataca de lejos.',
  rey: 'Es un jefe: vive en el Salón del Castillo y también cruza el Bosque maldito y el Pantano de las Ánimas.',
  arbol: 'Es un jefe muy duro: despierta en lo profundo del Bosque maldito.',
  ahogado: 'Sale del agua en las lagunas del Pantano de las Ánimas.',
  llorona: 'Es el jefe más duro: se la oye llorar en el Pantano de las Ánimas.',
}
const PORTRAIT_HEIGHT = 84

const number = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 })

function EnemyPortrait({ kind, known }: { kind: Listed; known: boolean }) {
  const art = ENEMY_ART[kind]
  const scale = PORTRAIT_HEIGHT / art.frameHeight
  const frames = art.frames ?? 11
  const walk = art.walk ?? frames
  // Los descubiertos se mueven: el fondo salta de cuadro en cuadro
  const moving = known && !isCalm()
  return (
    <div
      className={`bestiary-portrait${known ? '' : ' unknown'}${moving ? ' moving' : ''}`}
      style={{
        width: art.frameWidth * scale,
        height: PORTRAIT_HEIGHT,
        backgroundImage: `url('${art.src}')`,
        backgroundSize: `${art.frameWidth * frames * scale}px ${PORTRAIT_HEIGHT}px`,
        ...(moving ? { '--sheet': `${-art.frameWidth * walk * scale}px`, animationDuration: `${walk / (art.fps ?? 10)}s`, animationTimingFunction: `steps(${walk})` } : {}),
      } as React.CSSProperties}
      aria-hidden="true"
    />
  )
}

/** Lo que falta de una lista larga: se ven los primeros, y el resto con un toque */
function useRest<T>(list: T[], first: number): { shown: T[]; more: React.ReactNode } {
  const [open, setOpen] = useState(false)
  const hidden = open || list.length <= first + 1 ? 0 : list.length - first
  return { shown: hidden ? list.slice(0, first) : list, more: hidden ? <button type="button" className="btn ghost unlocked-more" onClick={() => setOpen(true)}>Ver las {hidden} que faltan</button> : null }
}

function Bestiary({ known }: { known: EnemyKind[] }) {
  // Primero los que ya encontró
  const order = [...ORDER.filter((kind) => known.includes(kind)), ...ORDER.filter((kind) => !known.includes(kind))]
  return (
    <div className="bestiary">
      <p className="st-hint">{ORDER.filter((kind) => known.includes(kind)).length} de {ORDER.length} enemigos descubiertos.</p>
      {order.map((kind) => {
        const found = known.includes(kind)
        const info = ENEMY_INFO[kind]
        return (
          <article key={kind} className={`bestiary-entry${found ? '' : ' locked'}`}>
            <EnemyPortrait kind={kind} known={found} />
            <div className="bestiary-body">
              <h3>{found ? info.name : 'Sin descubrir'}</h3>
              {found ? (
                <>
                  <dl>
                    <div><dt>Vida</dt><dd>{number(info.hp)}{info.hpPerMinute > 0 && <small> +{number(info.hpPerMinute)} por minuto</small>}</dd></div>
                    <div><dt>Daño</dt><dd>{info.damage} <small>{number((enemyDamage(30 * 60) * info.damage) / ENEMY_DAMAGE)} al minuto 30</small></dd></div>
                    <div><dt>Velocidad</dt><dd>{info.speed} <small>+{number(info.speedPerMinute)} por minuto</small></dd></div>
                  </dl>
                  {info.note && <p className="bestiary-note">{info.note}</p>}
                </>
              ) : (
                <p className="bestiary-note">{WHERE[kind]}</p>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

type AchievementFilter = 'todos' | 'cerca' | 'pendientes' | 'ganados'
const FILTERS: { id: AchievementFilter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'cerca', label: 'Los más cercanos' },
  { id: 'pendientes', label: 'Por ganar' },
  { id: 'ganados', label: 'Ganados' },
]

/** Logros por grupo: los ganados con su fecha; los demás en gris, con cuánto falta */
function Achievements({ accountId, progress, onFull }: { accountId: string; progress: Progress; onFull?: () => void }) {
  const [filter, setFilter] = useState<AchievementFilter>('todos')
  // Los nuevos se marcan mientras está abierta; al abrirla quedan vistos
  const [fresh] = useState(() => newAchievements(accountId))
  useEffect(() => markAchievementsSeen(accountId), [accountId])
  const prizes = unclaimed(progress)
  const claim = (button: HTMLElement, list: Achievement[]) => {
    if (!claimAchievements(accountId, list.map((a) => a.id))) return
    playSound('compra')
    purchaseFx(button)
  }
  /** Orden dentro de cada grupo: los que tienen premio para cobrar, los ganados y después los que están más cerca */
  const rank = (a: Achievement) => (prizes.includes(a) ? 3 : progress.achievements[a.id] ? 2 : Math.min(1, metricValue(progress.stats, a) / a.goal))
  const near = nearest(progress, !!onFull)
  const groups =
    filter === 'cerca'
      ? [{ id: 'cerca', label: 'Los más cercanos', list: near.slice(0, 12) }]
      : [...(filter === 'todos' && near.length ? [{ id: 'cerca', label: 'Los más cercanos', list: near.slice(0, 3) }] : []), ...ACHIEVEMENT_GROUPS.map((g) => ({
          id: g.id as string,
          label: g.label,
          list: ACHIEVEMENTS.filter((a) => a.group === g.id && (filter === 'todos' || (filter === 'ganados') === !!progress.achievements[a.id]))
            // En la demo, los que no se pueden ganar van al final de su grupo
            .sort((a, b) => (onFull ? Number(inDemo(b)) - Number(inDemo(a)) : 0) || rank(b) - rank(a)),
        })).filter((g) => g.list.length)]
  const won = ACHIEVEMENTS.filter((a) => progress.achievements[a.id]).length
  return (
    <div className="achievements">
      <p className="st-hint">{won} de {ACHIEVEMENTS.length} logros.</p>
      {onFull && <p className="st-hint">En la demo se pueden ganar {ACHIEVEMENTS.filter(inDemo).length}. Los demás piden la versión completa: <button type="button" className="link" onClick={onFull}>Ver la versión completa</button></p>}
      {prizes.length > 0 && (
        <div className="achievement-claim">
          <span><img src="/game/icons/moneda.png" alt="" draggable={false} />{prizes.length === 1 ? 'Tenés 1 premio sin cobrar' : `Tenés ${prizes.length} premios sin cobrar`}</span>
          <button type="button" className="btn primary" onClick={(e) => claim(e.currentTarget, prizes)}>Reclamar todo (+{number(rewardSum(prizes))})</button>
        </div>
      )}
      <div className="st-choices achievement-filters" role="radiogroup" aria-label="Qué logros ver">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className={`st-choice${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {(!groups.length || !groups[0].list.length) && <p className="st-hint">{filter === 'ganados' ? 'Todavía no ganaste ninguno.' : filter === 'cerca' ? 'Todavía no empezaste ninguno.' : 'Ya los ganaste todos.'}</p>}
      {groups.map((group) => (
        <section key={group.id} className="achievement-group">
          <h3>{group.label}</h3>
          <ul>
            {group.list.map((a) => {
              const at = progress.achievements[a.id]
              const value = Math.floor(Math.min(a.goal, metricValue(progress.stats, a)))
              const isTime = isTimeMetric(a)
              const prize = prizes.includes(a)
              const show = (v: number) => (isTime ? formatTime(v) : number(v))
              const locked = !!onFull && !at && !inDemo(a)
              return (
                <li key={a.id} className={`achievement${at ? ' won' : ''}${locked ? ' full-only' : ''}`}>
                  <img src={achievementIcon(a)} alt="" draggable={false} />
                  <div className="achievement-body">
                    <strong>{a.name}{fresh.includes(a.id) && <span className="achievement-new">Nuevo</span>}</strong>
                    <small>{a.description}{mapOpenedBy(a.id) && <> <b className="opens-map">Abre el mapa {mapOpenedBy(a.id)!.name}.</b></>}</small>
                    {locked && <span className="full-tag">Versión completa</span>}
                    {!at && !locked && a.goal > 1 && (
                      <span className="achievement-progress">
                        <i style={{ width: `${(value / a.goal) * 100}%` }} />
                        <em>{show(value)} / {show(a.goal)}</em>
                      </span>
                    )}
                  </div>
                  <span className="achievement-state">
                    {prize && <button type="button" className="btn small achievement-prize" aria-label={`Reclamar el premio de ${a.name}`} onClick={(e) => claim(e.currentTarget, [a])}>Reclamar +{rewardOf(a)}</button>}
                    {at ? new Date(at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : <small>+{rewardOf(a)} monedas</small>}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Cómo conseguir un arma que todavía no se usó */
function weaponHint(id: WeaponId): string {
  const owner = CHARACTERS.find((c) => statsOf(c.id).weapon === id)
  return owner ? `Es el arma inicial de ${owner.name}. También sale al subir de nivel.` : 'Sale al subir de nivel, en cualquier partida.'
}

/**
 * Armas que ya se usaron (las demás, en sombra) y evoluciones descubiertas con lo que hace falta para conseguirlas (las que
 * no se descubrieron no aparecen). Más adelante algunas armas se desbloquearán con logros.
 */
/** Íconos redondos: en silueta serían todos el mismo círculo, así que sin descubrir se ven en gris oscuro */
const DISCS: WeaponId[] = ['sigilo', 'pentagrama', 'sol', 'lunar']
function Arsenal({ known }: { known: WeaponId[] }) {
  const evolutions = (Object.keys(EVOLUTIONS) as WeaponId[]).filter((id) => known.includes(id))
  const used = BASE_WEAPONS.filter((id) => known.includes(id)).length
  const missing = useRest(BASE_WEAPONS.filter((id) => !known.includes(id)), 3)
  // Las evoluciones que faltan: primero las de armas que ya usó
  const seenFrom = (id: WeaponId) => EVOLUTIONS[id]!.from.every((w) => known.includes(w))
  const pending = useRest((Object.keys(EVOLUTIONS) as WeaponId[]).filter((id) => !known.includes(id)).sort((a, b) => Number(seenFrom(b)) - Number(seenFrom(a))), 3)
  return (
    <>
      <section className="unlocked-section">
        <h3>Armas <small>{used} / {BASE_WEAPONS.length}</small></h3>
        <div className="unlocked-grid">
          {[...BASE_WEAPONS.filter((id) => known.includes(id)), ...missing.shown].map((id) => {
            const has = known.includes(id)
            return (
              <article key={id} className={`unlocked-card${has ? '' : ' locked'}`}>
                <img className={DISCS.includes(id) ? 'disc' : undefined} src={WEAPONS[id].icon} alt="" draggable={false} />
                <div>
                  <strong>{has ? WEAPONS[id].name : 'Sin descubrir'}</strong>
                  <small>{has ? introOf(id) : weaponHint(id)}</small>
                  {/* Con qué evoluciona: solo si esa evolución ya se descubrió */}
                  {has &&
                    (Object.entries(EVOLUTIONS) as [WeaponId, { from: WeaponId[]; passive: keyof typeof PASSIVES }][])
                      .filter(([evo, rule]) => rule.from.includes(id) && known.includes(evo))
                      .map(([evo, rule]) => (
                        <span key={evo} className="unlocked-recipe">
                          <em>Evoluciona con</em>
                          {rule.from
                            .filter((from) => from !== id)
                            .map((from) => (
                              <img key={from} src={WEAPONS[from].icon} alt={WEAPONS[from].name} title={`${WEAPONS[from].name} al máximo`} draggable={false} />
                            ))}
                          <img className="passive" src={PASSIVES[rule.passive].icon} alt={PASSIVES[rule.passive].name} title={PASSIVES[rule.passive].name} draggable={false} />
                          <b>→</b>
                          <img className="evolved" src={WEAPONS[evo].icon} alt={WEAPONS[evo].name} title={WEAPONS[evo].name} draggable={false} />
                        </span>
                      ))}
                </div>
              </article>
            )
          })}
        </div>
        {missing.more}
      </section>
      <section className="unlocked-section">
        <h3>Evoluciones <small>{evolutions.length} / {Object.keys(EVOLUTIONS).length}</small></h3>
        <div className="unlocked-grid">
          {evolutions.map((id) => {
            const rule = EVOLUTIONS[id]!
            return (
              <article key={id} className="unlocked-card evolution">
                <img src={WEAPONS[id].icon} alt="" draggable={false} />
                <div>
                  <strong>{WEAPONS[id].name}</strong>
                  <small>{introOf(id)}</small>
                  <span className="unlocked-recipe">
                    {rule.from.map((from) => (
                      <img key={from} src={WEAPONS[from].icon} alt={WEAPONS[from].name} title={`${WEAPONS[from].name} al máximo`} draggable={false} />
                    ))}
                    <b>+</b>
                    <img className="passive" src={PASSIVES[rule.passive].icon} alt={PASSIVES[rule.passive].name} title={PASSIVES[rule.passive].name} draggable={false} />
                  </span>
                </div>
              </article>
            )
          })}
          {/* Las que faltan: de qué arma salen (solo si ya se usó), sin decir con qué pasiva */}
          {pending.shown.map((id) => {
            const from = EVOLUTIONS[id]!.from
            const seen = seenFrom(id)
            return (
              <article key={id} className="unlocked-card locked">
                <img src={WEAPONS[id].icon} alt="" draggable={false} />
                <div>
                  <strong>Sin descubrir</strong>
                  <small>{seen ? `Llevá ${from.map((w) => WEAPONS[w].name).join(' y ')} al máximo y probá con distintas pasivas.` : 'Sale de un arma que todavía no usaste.'}</small>
                </div>
              </article>
            )
          })}
        </div>
        {pending.more}
      </section>
    </>
  )
}

/** Los personajes que tiene, primero */
const ownedFirst = (owns: (id: string) => boolean) => [...CHARACTERS.filter((c) => owns(c.id)), ...CHARACTERS.filter((c) => !owns(c.id))]

/**
 * Colores: cada personaje una sola vez (con sus colores en chiquito); al pasar el mouse o hacer clic se despliega con cada
 * color, su tarea y cuánto falta.
 */
function Cosmetics({ accountId, progress }: { accountId: string; progress: Progress }) {
  const [open, setOpen] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const shown = hover ?? open
  const owns = useOwned(accountId)
  return (
    <div className="cosmetics">
      <h3 className="unlocked-title">Colores</h3>
      <p className="st-hint">Cada color se gana cumpliendo su tarea con ese personaje, sumando sus partidas. Sirve para la ropa y para el pelo: se eligen en Personalizar.</p>
      {ownedFirst(owns).map((character) => {
        const owned = unlockedColors(accountId, character.id)
        const base = defaultColorOf(character.id)
        const stats = progress.characterStats[character.id] ?? emptyCharacterStats()
        const has = owns(character.id)
        const expanded = has && shown === character.id
        return (
          <section
            key={character.id}
            className={`color-character${expanded ? ' open' : ''}${has ? '' : ' locked'}`}
            onMouseEnter={() => setHover(character.id)}
            onMouseLeave={() => setHover(null)}
          >
            <button type="button" className="color-character-head" disabled={!has} aria-expanded={expanded} onClick={() => setOpen((current) => (current === character.id ? null : character.id))}>
              <Portrait character={character.id} color={base} size="mini" locked={!has} />
              <strong>{character.name}</strong>
              <small>{owned.length} / {COLORS.length}</small>
              <span className="color-swatches" aria-hidden="true">
                {COLORS.map((color) => (
                  <i key={color.id} className={owned.includes(color.id) ? '' : 'locked'} style={{ backgroundColor: color.swatch }} />
                ))}
              </span>
              <span className="color-character-arrow" aria-hidden="true">▾</span>
            </button>
            {expanded && (
              <div className="color-tasks">
                {COLORS.map((color) => {
                  const has = owned.includes(color.id)
                  const task = COLOR_TASKS[color.id]
                  const value = Math.min(task.goal, stats[task.stat])
                  const show = (v: number) => (task.unit === 'time' ? `${Math.floor(v / 60)} min` : number(Math.floor(v)))
                  return (
                    <figure key={color.id} className={`color-task${has ? '' : ' locked'}`}>
                      <Portrait character={character.id} color={color.id} size="mini" />
                      <figcaption>
                        <b><i style={{ backgroundColor: color.swatch }} aria-hidden="true" />{color.label}</b>
                        {color.id === base ? (
                          <small>Color inicial</small>
                        ) : (
                          <>
                            <small>{task.text}</small>
                            {has ? (
                              <em className="color-done">Desbloqueado</em>
                            ) : (
                              <span className="achievement-progress">
                                <i style={{ width: `${(value / task.goal) * 100}%` }} />
                                <em>{show(value)} / {show(task.goal)}</em>
                              </span>
                            )}
                          </>
                        )}
                      </figcaption>
                    </figure>
                  )
                })}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
/** Un personaje con su aspecto y los colores de cada parte */
function CustomizeCard({ accountId, character, onFull }: { accountId: string; character: (typeof CHARACTERS)[number]; onFull?: () => void }) {
  const has = useOwned(accountId)(character.id)
  return (
    <article className="customize-card">
      <Portrait character={character.id} color={useLook(accountId, character.id)} size="focus" locked={!has} />
      <div>
        <strong>{character.name}</strong>
        {/* En la demo no se vende: no lo podría usar */}
        {has ? (
          <LookEditor accountId={accountId} characterId={character.id} />
        ) : onFull ? (
          <button type="button" className="btn customize-full" onClick={onFull}>Versión completa</button>
        ) : (
          <UnlockCharacter accountId={accountId} characterId={character.id} />
        )}
      </div>
    </article>
  )
}

/** Personalizar: la ropa y el pelo (o capucha, o casco) de cada personaje, por separado */
function Customize({ accountId, onFull }: { accountId: string; onFull?: () => void }) {
  const owns = useOwned(accountId)
  return (
    <div className="customize">
      <p className="st-hint">Cada personaje guarda su aspecto. Los demás colores se ganan con las tareas de Desbloqueados.</p>
      {ownedFirst(owns).map((character) => <CustomizeCard key={character.id} accountId={accountId} character={character} onFull={onFull} />)}
    </div>
  )
}

/** Bestiario, Logros, Personalizar y Desbloqueados (armas, evoluciones y colores), en cuatro pestañas. Lo que todavía no se descubrió se ve tapado (como en Vampire Survivors). */
export default function CollectionModal({ accountId, tab: initialTab, onFull, onClose }: Props) {
  const dialog = useDialog()
  const [tab, setTab] = useState<CollectionTab>(initialTab)
  // Se vuelve a leer si el progreso cambia mientras está abierto
  const revision = useSyncExternalStore(onProgress, () => localStorage.getItem(`ds-progress:${accountId}`) ?? '')
  const progress = readProgress(accountId)
  const label = TABS.find((t) => t.id === tab)?.label ?? ''
  void revision

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal collection-modal" role="dialog" aria-modal="true" aria-label={label}>
        <div className="st-header">
          <h2>{label}</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="st-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`st-tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'bestiario' && <Bestiary known={progress.bestiary} />}
        {tab === 'logros' && <Achievements accountId={accountId} progress={progress} onFull={onFull} />}
        {tab === 'personalizar' && <Customize accountId={accountId} onFull={onFull} />}
        {tab === 'desbloqueados' && (
          <div className="unlocked">
            <Arsenal known={progress.weapons} />
            <Cosmetics accountId={accountId} progress={progress} />
          </div>
        )}
      </section>
    </div>
  )
}
