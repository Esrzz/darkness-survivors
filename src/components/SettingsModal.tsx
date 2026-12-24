import { useEffect, useState } from 'react'
import { SONG_IDS, SONGS } from '../lib/songs'
import type { StoredAccount } from '../lib/account'
import EmailPanel from './EmailPanel'
import SettingProfiles from './SettingProfiles'
import RegisterForm from './RegisterForm'
import { buzz, canBuzz } from '../lib/buzz'
import { hasTouch, useDesk, usePhoneView } from '../lib/touch'
import { hudOf, setHud, ACTIONS, ATTACK_ALPHAS, NUMBER_SIZES, QUALITIES, bindKey, CURSORS, DEFAULT_SETTINGS, FIXED_KEYS, bindPad, PAD_ACTIONS, PAD_STYLES, padLabel, TEXT_SIZES, TOUCH_MOVES, WINDOWS, VOLUME_STEP, FPS_CAPS, keyLabel, MOUSE_BUTTONS, mouseCode, RESERVED_KEYS } from '../lib/settings'
import type { ActionId, ActionInfo, PadActionId, Settings } from '../lib/settings'
import { askDualSense, canReadDualSense, useDualSense } from '../lib/dualsense'
import { capturePad, rumble } from '../lib/gamepad'
import { isCalm, resetSettings, updateSettings, useSettings } from '../lib/settingsStore'
import { useFullscreen } from '../lib/useFullscreen'
import { useDialog } from '../lib/dialog'
import { playSound } from '../lib/audio'

export type SettingsTab = 'video' | 'sonido' | 'jugabilidad' | 'accesibilidad' | 'atajos' | 'cuenta'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'video', label: 'Video' },
  { id: 'sonido', label: 'Sonido' },
  { id: 'jugabilidad', label: 'Jugabilidad' },
  { id: 'accesibilidad', label: 'Accesibilidad' },
  { id: 'atajos', label: 'Atajos' },
  { id: 'cuenta', label: 'Cuenta' },
]

/** Lo que se cambia en cada pestaña, para volver solo eso a como viene de fábrica (el acomodo de la interfaz tiene su propio botón) */
const PARTS: Partial<Record<SettingsTab, { whole?: ('video' | 'audio' | 'keys' | 'pad')[]; other: (keyof Settings['other'])[] }>> = {
  video: { whole: ['video'], other: ['cursor'] },
  sonido: { whole: ['audio'], other: ['menuMusic'] },
  jugabilidad: { other: ['touchMove', 'vibrate', 'damageNumbers', 'numberSize', 'lowHealth', 'heartbeat', 'autoPause', 'partyCharacters'] },
  accesibilidad: { other: ['textSize', 'outline', 'attackAlpha', 'shake', 'calm', 'colorblind'] },
  atajos: { whole: ['keys', 'pad'], other: ['padStyle', 'rumble'] },
}

/** «Volver a los de fábrica» de una pestaña */
function ResetTab({ tab, onReset }: { tab: SettingsTab; onReset: () => void }) {
  const settings = useSettings()
  const parts = PARTS[tab]
  if (!parts) return null
  const same = (part: 'video' | 'audio' | 'keys' | 'pad') => {
    const base = DEFAULT_SETTINGS[part] as unknown as Record<string, unknown>
    const now = settings[part] as unknown as Record<string, unknown>
    return Object.keys(base).every((k) => now[k] === base[k])
  }
  const untouched = (parts.whole ?? []).every(same) && parts.other.every((k) => settings.other[k] === DEFAULT_SETTINGS.other[k])
  return (
    <div className="st-reset">
      <button
        type="button"
        className="btn ghost"
        disabled={untouched}
        onClick={() => {
          onReset()
          parts.whole?.forEach(resetSettings)
          updateSettings((s) => parts.other.forEach((k) => void ((s.other as unknown as Record<string, unknown>)[k] = DEFAULT_SETTINGS.other[k])))
        }}
      >
        Volver a los de fábrica
      </button>
    </div>
  )
}

interface Props {
  /** Pestaña con que se abre */
  initialTab?: SettingsTab
  onClose: () => void
  /** Si se pasa, la pestaña Cuenta ofrece cambiar la contraseña del perfil. */
  onPassword?: () => void
  /** Move anything: cierra Configuración y deja mover y agrandar el HUD. Solo durante la partida (si no, no se pasa). */
  onMoveAnything?: () => void
  /** Sesión de una cuenta (no invitado): la pestaña Cuenta deja cargar el correo */
  authToken?: string
  /** Invitado: la pestaña Cuenta deja crear la cuenta sin perder lo jugado */
  onRegister?: (account: StoredAccount) => void
}

function Toggle({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="st-toggle" disabled={disabled} onClick={onChange} />
  )
}

/** Opciones en botones (una sola elegida) */
function Choices<T extends string | number>({ label, list, value, onPick }: { label: string; list: { id: T; label: string }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="st-choices" role="radiogroup" aria-label={label}>
      {list.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={`st-choice${value === o.id ? ' on' : ''}`} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

let sampleTimer = 0
/** Un sonido de muestra al mover el volumen: suena cuando se deja quieto un instante */
function playSample() {
  window.clearTimeout(sampleTimer)
  sampleTimer = window.setTimeout(() => playSound('boton-clic'), 120)
}

/** Configuración: video, sonido, jugabilidad, atajos y cuenta. Todo se guarda solo al cambiarlo. */
export default function SettingsModal({ initialTab = 'video', onClose, onPassword, onMoveAnything, authToken, onRegister }: Props) {
  const dialog = useDialog()
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const settings = useSettings()
  const phoneView = usePhoneView()
  const desk = useDesk()
  const hud = hudOf(settings, phoneView)
  const fs = useFullscreen()
  const [capturing, setCapturing] = useState<ActionId | null>(null)
  const [padCapturing, setPadCapturing] = useState<PadActionId | null>(null)
  const [note, setNote] = useState<string | null>(null)

  // Esc cierra (o cancela la tecla que se está eligiendo). Se escucha antes que el juego para que no le llegue nada.
  useEffect(() => {
    /** Asigna `code` a la acción que se está eligiendo */
    const take = (code: string) => {
      const target = capturing!
      const prevOwner = ACTIONS.find((a) => a.id !== target && settings.keys[a.id] === code)
      updateSettings((s) => {
        s.keys = bindKey(s.keys, target, code) ?? s.keys
      })
      setNote(prevOwner ? `«${prevOwner.label}» pasó a ${keyLabel(settings.keys[target])}.` : null)
      setCapturing(null)
    }
    // Eligiendo: la rueda y los botones laterales del mouse también se pueden asignar
    const onMouse = (e: MouseEvent) => {
      if (!capturing || !MOUSE_BUTTONS.includes(e.button)) return
      e.preventDefault()
      e.stopPropagation()
      take(mouseCode(e.button))
    }
    const onKey = (e: KeyboardEvent) => {
      // Con una pregunta abierta encima (perfiles), el Esc es de ella
      if (dialog.current?.querySelector('.confirm-backdrop')) return
      e.stopPropagation()
      if (padCapturing && e.code === 'Escape') {
        e.preventDefault()
        setPadCapturing(null)
        return
      }
      if (capturing) {
        e.preventDefault()
        if (e.code === 'Escape') {
          setCapturing(null)
          setNote(null)
          return
        }
        if (RESERVED_KEYS.has(e.code)) {
          setNote(`${keyLabel(e.code)} no se puede usar (es del navegador o de los menús). Probá con otra.`)
          return
        }
        take(e.code)
        return
      }
      if (e.code === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => e.stopPropagation()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('mousedown', onMouse, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('mousedown', onMouse, true)
    }
  }, [capturing, padCapturing, onClose, settings.keys])

  // Eligiendo un botón del joystick: el próximo que se apriete
  useEffect(() => {
    if (!padCapturing) return
    return capturePad((button) => {
      const before = settings.pad
      const next = bindPad(before, padCapturing, button)
      const moved = PAD_ACTIONS.filter((a) => a.id !== padCapturing && next[a.id] !== before[a.id])
      updateSettings((s) => void (s.pad = next))
      setNote(moved.length ? moved.map((a) => `«${a.label}» pasó a ${padLabel(settings.other.padStyle, next[a.id])}.`).join(' ') : null)
      setPadCapturing(null)
    })
  }, [padCapturing, settings.pad, settings.other.padStyle])

  const dualSense = useDualSense()
  const [dualSenseNote, setDualSenseNote] = useState<string | null>(null)
  const groups = ACTIONS.reduce<Record<string, ActionInfo[]>>((acc, a) => {
    ;(acc[a.group] ??= []).push(a)
    return acc
  }, {})

  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="st-header">
          <h2 id="settings-title">Configuración</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>

        <div className="st-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`st-tab${tab === t.id ? ' on' : ''}`}
              onClick={() => {
                setTab(t.id)
                setPadCapturing(null)
                setCapturing(null)
                setNote(null)
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="st-body">
          {tab === 'video' && (
            <>
              <div className="st-row">
                <div className="st-label">
                  <span>Pantalla completa</span>
                  <Toggle on={fs.on} label="Pantalla completa" disabled={!fs.supported} onChange={() => void fs.toggle()} />
                </div>
                {!fs.supported && <p className="st-hint">Tu navegador no permite la pantalla completa.</p>}
              </div>

              <div className="st-row">
                <div className="st-label">
                  <span>Límite de cuadros por segundo</span>
                  <span className="st-value">{settings.video.fpsCap ? `${settings.video.fpsCap} FPS` : 'Sin límite'}</span>
                </div>
                <div className="st-choices" role="radiogroup" aria-label="Límite de FPS">
                  {FPS_CAPS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={settings.video.fpsCap === f}
                      className={`st-choice${settings.video.fpsCap === f ? ' on' : ''}`}
                      onClick={() => updateSettings((s) => void (s.video.fpsCap = f))}
                    >
                      {f || 'Sin límite'}
                    </button>
                  ))}
                </div>
                <p className="st-hint">{desk.mouse ? 'Con un límite, la placa de video calienta menos.' : 'Con un límite, el celular calienta menos y gasta menos batería.'}</p>
              </div>

              <div className="st-row">
                <div className="st-label">
                  <span>Calidad visual</span>
                  <span className="st-value">{QUALITIES.find((q) => q.id === settings.video.quality)?.label}</span>
                </div>
                <div className="st-choices" role="radiogroup" aria-label="Calidad visual">
                  {QUALITIES.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      role="radio"
                      aria-checked={settings.video.quality === q.id}
                      className={`st-choice${settings.video.quality === q.id ? ' on' : ''}`}
                      onClick={() => updateSettings((s) => void (s.video.quality = q.id))}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <p className="st-hint">Media saca los adornos del mapa. Baja saca también los brillos, y muestra menos partículas y números de daño.</p>
                <div className="st-label">
                  <span>Bajar sola si va lento</span>
                  <Toggle on={settings.video.autoQuality} label="Bajar sola si va lento" onChange={() => updateSettings((s) => void (s.video.autoQuality = !s.video.autoQuality))} />
                </div>
                <p className="st-hint">Pasa a la calidad siguiente si no llega a 45 cuadros por segundo.</p>
              </div>

              <div className="st-row">
                <div className="st-label">
                  <span>Métricas en partida</span>
                  <Toggle on={settings.video.showFps} label="Métricas en partida" onChange={() => updateSettings((s) => void (s.video.showFps = !s.video.showFps))} />
                </div>
                <p className="st-hint">Cuadros por segundo y, en red, la demora (ping).</p>
              </div>
              <div className="st-row">
                <div className="st-label">
                  <span>Cambio de ventanas</span>
                  <span className="st-value">{WINDOWS.find((w) => w.id === settings.other.windows)?.label}</span>
                </div>
                <Choices label="Cambio de ventanas" list={WINDOWS} value={settings.other.windows} onPick={(v) => updateSettings((s) => void (s.other.windows = v))} />
                <p className="st-hint">{isCalm() ? 'Con «Menos destellos y movimiento» no hay animaciones.' : 'Cómo se abren y se cierran los menús. Al elegir una, la ves en esta ventana.'}</p>
              </div>
              {desk.mouse && (
              <div className="st-row">
              <div className="st-label">
                <span>Mouse</span>
              </div>
              <div className="cursor-choices">
                {CURSORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    data-cursor={c.id}
                    className={`st-choice cursor-choice${settings.other.cursor === c.id ? ' on' : ''}`}
                    onClick={() => updateSettings((s) => void (s.other.cursor = c.id))}
                  >
                    <span className="cursor-preview" aria-hidden="true">
                      {c.id === 'system' ? (
                        <small>El de tu computadora</small>
                      ) : (
                        <>
                          <img src={`/ui/cursor/${c.id}@2x.png`} alt="" />
                          <img src={`/ui/cursor/${c.id}-click@2x.png`} alt="" />
                          <img src="/ui/cursor/cross@2x.png" alt="" />
                        </>
                      )}
                    </span>
                    {c.label}
                  </button>
                ))}
              </div>
              <p className="st-hint">Pasá por cada uno para probarlo. La cruz es para marcar el mapa en red (Alt + clic).</p>
              </div>
              )}
            </>
          )}

          {tab === 'sonido' && (
            <div className="st-row">
              <div className="st-label">
                <span>Sonido</span>
              </div>
              {([
                ['master', 'General'],
                ['music', 'Música'],
                ['effects', 'Efectos'],
              ] as const).map(([k, label]) => (
                <div key={k} className="st-ui-row">
                  <span>{label}</span>
                  <input
                    type="range"
                    className="st-slider"
                    aria-label={`Volumen: ${label}`}
                    min={0}
                    max={100}
                    step={VOLUME_STEP}
                    value={settings.audio[k]}
                    onChange={(e) => {
                      updateSettings((s) => void (s.audio[k] = Number(e.target.value)))
                      // Muestra de cómo queda (la música ya se escucha sola)
                      if (k !== 'music') playSample()
                    }}
                  />
                  <span className="st-value">{settings.audio[k] === 0 ? 'Mudo' : `${settings.audio[k]} %`}</span>
                </div>
              ))}
              <div className="st-label">
                <span>Silenciar todo</span>
                <Toggle on={settings.audio.mute} label="Silenciar todo" onChange={() => updateSettings((s) => void (s.audio.mute = !s.audio.mute))} />
              </div>
            </div>
          )}

          {tab === 'sonido' && (
            <div className="st-row">
              <div className="st-label">
                <span>Música del menú</span>
              </div>
              <div className="st-choices song-choices" role="radiogroup" aria-label="Música del menú">
                {SONG_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={settings.other.menuMusic === id}
                    className={`st-choice${settings.other.menuMusic === id ? ' on' : ''}`}
                    onClick={() => updateSettings((s) => void (s.other.menuMusic = id))}
                  >
                    {SONGS[id].name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'jugabilidad' && hasTouch() && (
            <div className="st-row">
              <div className="st-label"><span>Moverse con el dedo</span></div>
              <Choices label="Moverse con el dedo" list={TOUCH_MOVES} value={settings.other.touchMove} onPick={(v) => updateSettings((s) => void (s.other.touchMove = v))} />
              <p className="st-hint">La palanca aparece donde apoyás el dedo. Con «Seguir el dedo», vas hacia donde tocás.</p>
            </div>
          )}
          {tab === 'jugabilidad' && canBuzz() && (
            <div className="st-row">
              <div className="st-label">
                <span>Vibración del celular</span>
                <Toggle
                  on={settings.other.vibrate}
                  label="Vibración del celular"
                  onChange={() => {
                    if (!settings.other.vibrate) buzz(60, true)
                    updateSettings((s) => void (s.other.vibrate = !s.other.vibrate))
                  }}
                />
              </div>
              <p className="st-hint">Cuando te pegan y cuando subís de nivel.</p>
            </div>
          )}
          {tab === 'jugabilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Números de daño</span>
                <Toggle on={settings.other.damageNumbers} label="Números de daño" onChange={() => updateSettings((s) => void (s.other.damageNumbers = !s.other.damageNumbers))} />
              </div>
              <p className="st-hint">Los críticos, más grandes y dorados.</p>
              {settings.other.damageNumbers && (
                <Choices label="Tamaño de los números" list={NUMBER_SIZES} value={settings.other.numberSize} onPick={(v) => updateSettings((s) => void (s.other.numberSize = v))} />
              )}
              <div className="st-label">
                <span>Aviso de poca vida</span>
                <Toggle on={settings.other.lowHealth} label="Aviso de poca vida" onChange={() => updateSettings((s) => void (s.other.lowHealth = !s.other.lowHealth))} />
              </div>
              <p className="st-hint">Borde rojo con menos del 30 % de la vida.</p>
              <div className="st-label">
                <span>Latido con poca vida</span>
                <Toggle on={settings.other.heartbeat} label="Latido con poca vida" onChange={() => updateSettings((s) => void (s.other.heartbeat = !s.other.heartbeat))} />
              </div>
              <p className="st-hint">Se escucha con menos del 30 % de la vida.</p>
              <div className="st-label">
                <span>Pausa automática</span>
                <Toggle on={settings.other.autoPause} label="Pausa automática" onChange={() => updateSettings((s) => void (s.other.autoPause = !s.other.autoPause))} />
              </div>
              <p className="st-hint">Jugando solo, al pasar a otra ventana o pestaña.</p>
            </div>
          )}

          {tab === 'jugabilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Personajes en el grupo</span>
                <Toggle on={settings.other.partyCharacters} label="Personajes en el grupo" onChange={() => updateSettings((s) => void (s.other.partyCharacters = !s.other.partyCharacters))} />
              </div>
              <p className="st-hint">En red, el retrato del personaje de cada uno en lugar de su foto.</p>
            </div>
          )}

          {tab === 'accesibilidad' && (<>
              <div className="st-row">
                <div className="st-label">
                  <span>Tamaño de los textos</span>
                </div>
                <div className="st-choices" role="radiogroup" aria-label="Tamaño de los textos">
                  {TEXT_SIZES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={settings.other.textSize === t.id}
                      className={`st-choice${settings.other.textSize === t.id ? ' on' : ''}`}
                      onClick={() => updateSettings((s) => void (s.other.textSize = t.id))}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
          </>)}
          {tab === 'accesibilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Contorno de tu personaje</span>
                <Toggle on={settings.other.outline} label="Contorno de tu personaje" onChange={() => updateSettings((s) => void (s.other.outline = !s.other.outline))} />
              </div>
              <p className="st-hint">Un borde claro, para no perderlo de vista.</p>
              <div className="st-label">
                <span>Tus ataques</span>
              </div>
              <Choices label="Opacidad de tus ataques" list={ATTACK_ALPHAS.map((id) => ({ id, label: `${id} %` }))} value={settings.other.attackAlpha} onPick={(v) => updateSettings((s) => void (s.other.attackAlpha = v))} />
              <p className="st-hint">Más bajo, más transparentes.</p>
              <div className="st-label">
                <span>Temblor de cámara</span>
                <Toggle on={settings.other.shake} label="Temblor de cámara" onChange={() => updateSettings((s) => void (s.other.shake = !s.other.shake))} />
              </div>
              <p className="st-hint">Con los golpes fuertes.</p>
              <div className="st-label">
                <span>Menos destellos y movimiento</span>
                <Toggle on={settings.other.calm} label="Menos destellos y movimiento" onChange={() => updateSettings((s) => void (s.other.calm = !s.other.calm))} />
              </div>
              <p className="st-hint">También saca las animaciones de los menús.</p>
              <div className="st-label">
                <span>Colores para daltonismo</span>
                <Toggle on={settings.other.colorblind} label="Colores para daltonismo" onChange={() => updateSettings((s) => void (s.other.colorblind = !s.other.colorblind))} />
              </div>
              <p className="st-hint">Azul, naranja y blanco en lugar de rojo y verde.</p>
            </div>
          )}

          {tab === 'jugabilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Interfaz</span>
                <button type="button" className="link" disabled={!Object.keys(hud.hud).length && !Object.keys(hud.look).length} onClick={() => updateSettings((s) => setHud(s, phoneView, {}, {}))}>
                  Volver a la de fábrica
                </button>
              </div>
              <div>
                <button type="button" className="btn ghost" disabled={!onMoveAnything} onClick={onMoveAnything}>Mover la interfaz</button>
              </div>
              <p className="st-hint">
                {onMoveAnything ? 'Mové y agrandá cada parte, sobre la partida.' : 'Se usa durante la partida: Esc, Configuración.'}
              </p>
            </div>
          )}

          {tab === 'atajos' && (
            <>
              {!desk.keyboard && <p className="st-hint">Para ver y cambiar las teclas, conectá un teclado y apretá cualquiera.</p>}
              {desk.keyboard && <>
              <p className="st-hint">Hacé clic en una tecla y apretá la nueva (o un botón lateral del mouse). Si ya se usaba, se intercambian. Esc cancela.</p>
              {Object.entries(groups).map(([group, list]) => (
                <div key={group} className="st-keygroup">
                  <h3>{group}</h3>
                  <ul className="st-keys">
                    {list.map((a) => (
                      <li key={a.id}>
                        <span>{a.label}</span>
                        <button
                          type="button"
                          className={`st-keycap${capturing === a.id ? ' capturing' : ''}`}
                          onClick={() => {
                            setNote(null)
                            setPadCapturing(null)
                            setCapturing(capturing === a.id ? null : a.id)
                          }}
                        >
                          {capturing === a.id ? 'Apretá una tecla…' : keyLabel(settings.keys[a.id])}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <div className="st-keygroup">
                <h3>Fijas</h3>
                <ul className="st-keys">
                  {FIXED_KEYS.map((k) => (
                    <li key={k.label}>
                      <span>{k.label}</span>
                      <kbd className="st-fixed">{k.keys}</kbd>
                    </li>
                  ))}
                </ul>
              </div>
              </>}
              <div className="st-keygroup">
                <h3>Joystick</h3>
                <div className="st-choices" role="radiogroup" aria-label="Botones que se muestran">
                  {PAD_STYLES.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={settings.other.padStyle === p.id} className={`st-choice${settings.other.padStyle === p.id ? ' on' : ''}`} onClick={() => updateSettings((s) => void (s.other.padStyle = p.id))}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="st-hint">Hacé clic en un botón y apretá el nuevo en el joystick.</p>
                <div className="st-label">
                  <span>Vibración</span>
                  <Toggle
                    on={settings.other.rumble}
                    label="Vibración"
                    onChange={() => {
                      updateSettings((s) => void (s.other.rumble = !s.other.rumble))
                      rumble(0.6, 200, true)
                    }}
                  />
                </div>
                <p className="st-hint">Cuando te pegan y cuando te eliminan.</p>
                {canReadDualSense() && (
                  <>
                    <div className="st-label">
                      <span>DualSense por Bluetooth</span>
                      {dualSense ? (
                        <kbd className="st-fixed">Conectado</kbd>
                      ) : (
                        <button type="button" className="st-choice" onClick={() => void askDualSense().then((ok) => setDualSenseNote(ok ? null : 'No se conectó ninguno. Fijate que esté prendido y elegilo en la lista del navegador.'))}>
                          Conectar
                        </button>
                      )}
                    </div>
                    <p className="st-hint" role="status">{dualSenseNote ?? 'Si por Bluetooth no responde, conectalo acá. Se hace una sola vez.'}</p>
                  </>
                )}
                <ul className="st-keys">
                  <li>
                    <span>Apuntar la marca (multijugador)</span>
                    <kbd className="st-fixed">Palanca derecha</kbd>
                  </li>
                  <li>
                    <span>Moverse</span>
                    <kbd className="st-fixed">Palanca o cruceta</kbd>
                  </li>
                  {PAD_ACTIONS.map((a) => (
                    <li key={a.id}>
                      <span>{a.label}</span>
                      <button
                        type="button"
                        className={`st-keycap${padCapturing === a.id ? ' capturing' : ''}`}
                        onClick={() => {
                          setNote(null)
                          setCapturing(null)
                          setPadCapturing(padCapturing === a.id ? null : a.id)
                        }}
                      >
                        {padCapturing === a.id ? 'Apretá un botón…' : padLabel(settings.other.padStyle, settings.pad[a.id])}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {note && <p className="st-note" role="status">{note}</p>}
            </>
          )}

          {tab === 'cuenta' && (
            <>
              {onRegister && (
                <div className="st-row">
                  <div className="st-label">
                    <span>Crear cuenta</span>
                  </div>
                  <p className="st-hint">Estás como invitado: si cerrás sesión, se pierde lo que jugaste. Con una cuenta queda guardado y seguís desde cualquier computadora.</p>
                  <RegisterForm onDone={onRegister} />
                </div>
              )}
              {authToken && <EmailPanel token={authToken} />}
              <SettingProfiles />
              {onPassword && (
                <div className="st-row">
                  <div className="st-label">
                    <span>Contraseña del perfil</span>
                  </div>
                  <p className="st-hint">Se pide a quien entre con solo tu nombre, sin Discord.</p>
                  <div>
                    <button type="button" className="btn ghost" onClick={onPassword}>Cambiar contraseña</button>
                  </div>
                </div>
              )}
              <p className="st-hint">{authToken ? 'Tu progreso y tu configuración se guardan en tu cuenta.' : 'Tu configuración se guarda en este navegador.'}</p>
            </>
          )}
          <ResetTab
            tab={tab}
            onReset={() => {
              setCapturing(null)
              setPadCapturing(null)
              setNote(null)
            }}
          />
        </div>
      </div>
    </div>
  )
}
