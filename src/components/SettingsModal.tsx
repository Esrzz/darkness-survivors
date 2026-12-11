import { useEffect, useState } from 'react'
import { ACTIONS, bindKey, DEFAULT_KEYS, DEFAULT_SETTINGS, VOLUME_STEP, FPS_CAPS, keyLabel, RESERVED_KEYS, UI_PARTS, UI_SCALE_MAX, UI_SCALE_MIN, UI_SCALE_STEP, ZOOM_LABEL, ZOOM_MAX, ZOOM_MIN } from '../lib/settings'
import type { ActionId, ActionInfo } from '../lib/settings'
import { resetSettings, updateSettings, useSettings } from '../lib/settingsStore'
import { useFullscreen } from '../lib/useFullscreen'

type Tab = 'video' | 'jugabilidad' | 'atajos' | 'cuenta' | 'otros'

const TABS: { id: Tab; label: string }[] = [
  { id: 'video', label: 'Video' },
  { id: 'jugabilidad', label: 'Jugabilidad' },
  { id: 'atajos', label: 'Atajos' },
  { id: 'cuenta', label: 'Cuenta' },
  { id: 'otros', label: 'Otros' },
]

interface Props {
  onClose: () => void
  /** Si se pasa, la pestaña Cuenta ofrece cambiar la contraseña del perfil. */
  onPassword?: () => void
  onColor: () => void
}

function Toggle({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="st-toggle" disabled={disabled} onClick={onChange} />
  )
}

/** Configuraciones: video, jugabilidad, atajos de teclado y cuenta. Todo se guarda solo al cambiarlo; por ahora no se aplica a nada. */
export default function SettingsModal({ onClose, onPassword, onColor }: Props) {
  const [tab, setTab] = useState<Tab>('video')
  const settings = useSettings()
  const fs = useFullscreen()
  const [capturing, setCapturing] = useState<ActionId | null>(null)
  const [note, setNote] = useState<string | null>(null)

  // Esc cierra (o cancela la tecla que se está eligiendo). Se escucha antes que el juego para que no le llegue nada.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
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
        const target = capturing
        const prevOwner = ACTIONS.find((a) => a.id !== target && settings.keys[a.id] === e.code)
        updateSettings((s) => {
          s.keys = bindKey(s.keys, target, e.code) ?? s.keys
        })
        setNote(prevOwner ? `«${prevOwner.label}» pasó a ${keyLabel(settings.keys[target])}.` : null)
        setCapturing(null)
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
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKeyUp, true)
    }
  }, [capturing, onClose, settings.keys])

  const groups = ACTIONS.reduce<Record<string, ActionInfo[]>>((acc, a) => {
    ;(acc[a.group] ??= []).push(a)
    return acc
  }, {})
  const keysAreDefault = ACTIONS.every((a) => settings.keys[a.id] === DEFAULT_KEYS[a.id])
  const zoom = settings.gameplay.zoom

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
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
                <p className="st-hint">Sin límite, el juego va a la tasa de tu monitor. Un límite más bajo calienta menos la placa de video.</p>
              </div>

              <div className="st-row">
                <div className="st-label">
                  <span>Mostrar FPS en pantalla</span>
                  <Toggle on={settings.video.showFps} label="Mostrar FPS" onChange={() => updateSettings((s) => void (s.video.showFps = !s.video.showFps))} />
                </div>
              </div>
            </>
          )}

          {tab === 'jugabilidad' && (
            <>
            <div className="st-row">
              <div className="st-label">
                <span>Zoom de la cámara</span>
                <span className="st-value">{ZOOM_LABEL[zoom] ?? `×${zoom}`}</span>
              </div>
              <input
                type="range"
                className="st-slider"
                aria-label="Zoom de la cámara"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={1}
                value={zoom}
                onChange={(e) => updateSettings((s) => void (s.gameplay.zoom = Number(e.target.value)))}
              />
              <div className="st-scale">
                <span>Más lejos</span>
                <button type="button" className="link" disabled={zoom === 3} onClick={() => updateSettings((s) => void (s.gameplay.zoom = 3))}>Volver a Normal</button>
                <span>Más cerca</span>
              </div>
              <p className="st-hint">El zoom es siempre entero para que el pixel art no se deforme.</p>
            </div>
            </>
          )}

          {tab === 'jugabilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Sonido</span>
                <button type="button" className="link" disabled={settings.audio.music === DEFAULT_SETTINGS.audio.music && settings.audio.effects === DEFAULT_SETTINGS.audio.effects} onClick={() => resetSettings('audio')}>
                  Volver a los de fábrica
                </button>
              </div>
              {([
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
                    onChange={(e) => updateSettings((s) => void (s.audio[k] = Number(e.target.value)))}
                  />
                  <span className="st-value">{settings.audio[k] === 0 ? 'Mudo' : `${settings.audio[k]} %`}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'jugabilidad' && (
            <div className="st-row">
              <div className="st-label">
                <span>Tamaño de la interfaz</span>
                <button type="button" className="link" disabled={UI_PARTS.every((p) => settings.ui[p.id] === 100)} onClick={() => resetSettings('ui')}>
                  Todo al 100 %
                </button>
              </div>
              {UI_PARTS.map((p) => (
                <div key={p.id} className="st-ui-row">
                  <span>{p.label}</span>
                  <input
                    type="range"
                    className="st-slider"
                    aria-label={`Tamaño: ${p.label}`}
                    min={UI_SCALE_MIN}
                    max={UI_SCALE_MAX}
                    step={UI_SCALE_STEP}
                    value={settings.ui[p.id]}
                    onChange={(e) => updateSettings((s) => void (s.ui[p.id] = Number(e.target.value)))}
                  />
                  <span className="st-value">{settings.ui[p.id]} %</span>
                </div>
              ))}
              <p className="st-hint">Cada parte se agranda o achica por separado; se ve el cambio al momento.</p>
            </div>
          )}

          {tab === 'atajos' && (
            <>
              <p className="st-hint">Hacé clic en una tecla y apretá la nueva. Si ya la usaba otra acción, intercambian. Esc cancela.</p>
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
              {note && <p className="st-note" role="status">{note}</p>}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={keysAreDefault}
                  onClick={() => {
                    setCapturing(null)
                    setNote(null)
                    resetSettings('keys')
                  }}
                >
                  Restablecer atajos
                </button>
              </div>
            </>
          )}

          {tab === 'otros' && <p className="st-hint">Todavía no hay más opciones.</p>}

          {tab === 'cuenta' && (
            <>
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
              <div className="st-row">
                <div className="st-label">
                  <span>Color</span>
                </div>
                <div>
                  <button type="button" className="btn ghost" onClick={onColor}>Cambiar color</button>
                </div>
              </div>
              <p className="st-hint">Tu configuración se guarda en este navegador.</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
