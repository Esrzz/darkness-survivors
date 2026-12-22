import { useState } from 'react'
import { applyProfile, deleteProfile, isCurrent, PROFILE_NAME_MAX, PROFILES_MAX, readProfiles, saveProfile } from '../lib/settingProfiles'
import { useSettings } from '../lib/settingsStore'
import ConfirmModal from './ConfirmModal'

/** Configuración → Otros: guardar toda la configuración con un nombre y cambiar de una a otra */
export default function SettingProfiles() {
  useSettings()
  const [profiles, setProfiles] = useState(readProfiles)
  const [name, setName] = useState('')
  const [asking, setAsking] = useState<{ what: 'pisar' | 'borrar'; name: string } | null>(null)
  const clean = name.trim()
  const taken = profiles.find((p) => p.name.toLowerCase() === clean.toLowerCase())
  const full = profiles.length >= PROFILES_MAX && !taken

  const save = (as: string) => {
    setProfiles(saveProfile(as))
    setName('')
  }
  return (
    <div className="st-row">
      <div className="st-label">
        <span>Perfiles de configuración</span>
        <span className="st-value">{profiles.length}/{PROFILES_MAX}</span>
      </div>
      <p className="st-hint">Guardá toda tu configuración con un nombre (teclas, joystick, video, sonido e interfaz) y cambiá de una a otra cuando quieras.</p>
      {profiles.length > 0 && (
        <ul className="setting-profiles">
          {profiles.map((p) => {
            const on = isCurrent(p)
            return (
              <li key={p.name} className={on ? 'on' : ''}>
                <b>{p.name}</b>
                {on ? <span className="over-badge">En uso</span> : <button type="button" className="btn small" onClick={() => applyProfile(p)}>Usar</button>}
                {!on && <button type="button" className="link" onClick={() => setAsking({ what: 'pisar', name: p.name })}>Guardar acá lo actual</button>}
                <button type="button" className="link" aria-label={`Borrar el perfil ${p.name}`} onClick={() => setAsking({ what: 'borrar', name: p.name })}>Borrar</button>
              </li>
            )
          })}
        </ul>
      )}
      <form
        className="setting-profile-new"
        onSubmit={(e) => {
          e.preventDefault()
          if (!clean || full) return
          if (taken) setAsking({ what: 'pisar', name: taken.name })
          else save(clean)
        }}
      >
        <input className="input" maxLength={PROFILE_NAME_MAX} placeholder="Nombre del perfil" aria-label="Nombre del perfil" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={!clean || full}>Guardar</button>
      </form>
      {full && <p className="st-hint">Ya tenés {PROFILES_MAX}: borrá uno para guardar otro.</p>}
      {asking && (
        <ConfirmModal
          title={asking.what === 'borrar' ? '¿Borrar el perfil?' : '¿Reemplazar el perfil?'}
          text={asking.what === 'borrar' ? `Se borra «${asking.name}». Tu configuración de ahora no cambia.` : `«${asking.name}» pasa a tener tu configuración de ahora.`}
          confirm={asking.what === 'borrar' ? 'Borrar' : 'Reemplazar'}
          onConfirm={() => {
            if (asking.what === 'borrar') setProfiles(deleteProfile(asking.name))
            else save(asking.name)
            setAsking(null)
          }}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  )
}
