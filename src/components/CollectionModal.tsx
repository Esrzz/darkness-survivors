import { useEffect, useState, useSyncExternalStore } from 'react'
import { ENEMY_INFO, type EnemyKind } from '../game/engine'
import { CHARACTERS, defaultColorOf } from '../game/sprite'
import { COLORS } from '../lib/color'
import { COLOR_UNLOCK_LEVEL, onProgress, readProgress, unlockedColors } from '../lib/progress'

export type CollectionTab = 'bestiario' | 'logros'

interface Props {
  accountId: string
  tab: CollectionTab
  onClose: () => void
}

/** Dibujo de cada enemigo para su ficha: el primer cuadro de su hoja (todas son de 11 cuadros en fila). */
const ENEMY_ART: Record<EnemyKind, { src: string; frameWidth: number; frameHeight: number }> = {
  cuervo: { src: '/game/raven.png', frameWidth: 132, frameHeight: 182 },
  zombie: { src: '/game/zombie-cartoon.png', frameWidth: 256, frameHeight: 352 },
  ghost: { src: '/game/ghost.png', frameWidth: 132, frameHeight: 173 },
}
const ORDER: EnemyKind[] = ['cuervo', 'zombie', 'ghost']
const PORTRAIT_HEIGHT = 84

const number = (v: number) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 })

function EnemyPortrait({ kind, known }: { kind: EnemyKind; known: boolean }) {
  const art = ENEMY_ART[kind]
  const scale = PORTRAIT_HEIGHT / art.frameHeight
  return (
    <div
      className={`bestiary-portrait${known ? '' : ' unknown'}`}
      style={{
        width: art.frameWidth * scale,
        height: PORTRAIT_HEIGHT,
        backgroundImage: `url('${art.src}')`,
        backgroundSize: `${art.frameWidth * 11 * scale}px ${PORTRAIT_HEIGHT}px`,
      }}
      aria-hidden="true"
    />
  )
}

function Bestiary({ known }: { known: EnemyKind[] }) {
  return (
    <div className="bestiary">
      {ORDER.map((kind) => {
        const found = known.includes(kind)
        const info = ENEMY_INFO[kind]
        return (
          <article key={kind} className={`bestiary-entry${found ? '' : ' locked'}`}>
            <EnemyPortrait kind={kind} known={found} />
            <div className="bestiary-body">
              <h3>{found ? info.name : '???'}</h3>
              {found ? (
                <>
                  <dl>
                    <div><dt>Vida</dt><dd>{info.hp} <small>+{number(info.hpPerMinute)} por minuto</small></dd></div>
                    <div><dt>Daño</dt><dd>{info.damage}</dd></div>
                    <div><dt>Velocidad</dt><dd>{info.speed} <small>+{number(info.speedPerMinute)} por minuto</small></dd></div>
                  </dl>
                  {info.note && <p className="bestiary-note">{info.note}</p>}
                </>
              ) : (
                <p className="bestiary-note">Todavía no lo encontraste.</p>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function Unlocks({ accountId }: { accountId: string }) {
  return (
    <div className="unlocks">
      <p className="st-hint">Cada vez que un personaje llega al nivel {COLOR_UNLOCK_LEVEL} en una partida, desbloquea un color nuevo.</p>
      {CHARACTERS.map((character) => {
        const owned = unlockedColors(accountId, character.id)
        return (
          <section key={character.id} className="unlock-row">
            <h3>{character.name} <small>{owned.length} / {COLORS.length}</small></h3>
            <div className="unlock-swatches">
              {COLORS.map((color) => {
                const has = owned.includes(color.id)
                return (
                  <span
                    key={color.id}
                    className={`unlock-swatch${has ? '' : ' locked'}${color.id === defaultColorOf(character.id) ? ' base' : ''}`}
                    style={has ? { backgroundColor: color.swatch } : undefined}
                    title={has ? color.label : 'Bloqueado'}
                  >
                    {!has && '🔒'}
                  </span>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** Bestiario y Logros, en dos pestañas. Lo que todavía no se descubrió se ve tapado (como en Vampire Survivors). */
export default function CollectionModal({ accountId, tab: initialTab, onClose }: Props) {
  const [tab, setTab] = useState<CollectionTab>(initialTab)
  // Se vuelve a leer si el progreso cambia mientras está abierto
  const revision = useSyncExternalStore(onProgress, () => localStorage.getItem(`ds-progress:${accountId}`) ?? '')
  const progress = readProgress(accountId)
  void revision

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal collection-modal" role="dialog" aria-modal="true" aria-label={tab === 'bestiario' ? 'Bestiario' : 'Logros'}>
        <div className="st-header">
          <h2>{tab === 'bestiario' ? 'Bestiario' : 'Logros'}</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>×</button>
        </div>
        <div className="st-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'bestiario'} className={`st-tab${tab === 'bestiario' ? ' on' : ''}`} onClick={() => setTab('bestiario')}>Bestiario</button>
          <button type="button" role="tab" aria-selected={tab === 'logros'} className={`st-tab${tab === 'logros' ? ' on' : ''}`} onClick={() => setTab('logros')}>Logros</button>
        </div>
        {tab === 'bestiario' ? <Bestiary known={progress.bestiary} /> : <Unlocks accountId={accountId} />}
      </section>
    </div>
  )
}
