import { useEffect, useState } from 'react'
import type { Friend, FriendNote } from '../../shared/gold'
import { ago } from '../lib/ago'
import { useDialog } from '../lib/dialog'
import { acceptFriend, addFriend, clearFriendNote, dropInvite, removeFriend, useGold, type Invite } from '../lib/gold'
import ConfirmModal from './ConfirmModal'
import { PlayerLink } from './ProfileModal'

const NOTES: Record<FriendNote, (name: string) => string> = {
  sent: (name) => `Le mandaste la solicitud a ${name}.`,
  added: (name) => `${name} ya es tu amigo.`,
  already: (name) => `${name} ya está en tu lista.`,
  unknown: () => 'No hay ningún jugador con ese nombre.',
  many: () => 'Hay más de un jugador con ese nombre: agregalo desde su perfil, en el ranking.',
  self: () => 'Ese sos vos.',
  full: () => 'Tu lista de amigos está llena.',
}

/** Primero los conectados, después por la última vez que se los vio */
export const byPresence = (a: Friend, b: Friend): number => Number(b.online) - Number(a.online) || (b.seen ?? 0) - (a.seen ?? 0) || a.name.localeCompare(b.name)
export const presence = (f: Friend): string => (f.playing ? 'Jugando' : f.online ? 'Conectado' : f.seen ? `Se conectó ${ago(f.seen)}` : 'Desconectado')

/** Amigos: quién está conectado, las solicitudes y agregar por nombre. */
export default function FriendsModal({ guest, onRegister, onRoom, onClose }: { guest: boolean; onRegister: () => void; /** Abre Multijugador, desde donde se invita */ onRoom: () => void; onClose: () => void }) {
  const dialog = useDialog()
  const { friends, friendNote, connected } = useGold()
  const [name, setName] = useState('')
  const [dropping, setDropping] = useState<Friend | null>(null)
  useEffect(() => clearFriendNote(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'Escape' && !dropping && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, dropping])
  const of = (state: Friend['state']) => (friends ?? []).filter((f) => f.state === state).sort(byPresence)
  const mine = of('friend')
  const asked = of('asked')
  const sent = of('sent')
  return (
    <div ref={dialog} className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal friends-modal" role="dialog" aria-modal="true" aria-labelledby="friends-title">
        <div className="character-select-heading">
          <h2 id="friends-title">Amigos</h2>
          <button type="button" className="st-close" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        {guest ? (
          <>
            <p className="full-lead">Para tener amigos hace falta una cuenta. Lo que jugaste se conserva.</p>
            <button type="button" className="btn primary" autoFocus onClick={onRegister}>Crear cuenta</button>
          </>
        ) : (
          <>
            <form
              className="friends-add"
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim() && addFriend({ name: name.trim() })) setName('')
              }}
            >
              <input className="input" aria-label="Nombre del jugador" placeholder="Nombre del jugador" value={name} maxLength={32} autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="btn" disabled={!name.trim() || !connected}>Agregar</button>
            </form>
            {friendNote && <p className="st-note" role="status">{NOTES[friendNote.note](friendNote.name)}</p>}
            {!friends && <p className="st-hint">{connected ? 'Cargando…' : 'Sin conexión. Reintentando…'}</p>}
            {asked.length > 0 && (
              <>
                <h3>Solicitudes</h3>
                <ul className="friends-list">
                  {asked.map((f) => (
                    <li key={f.ref}>
                      <PlayerLink target={{ ref: f.ref, name: f.name }}>{f.name}</PlayerLink>
                      <button type="button" className="btn small primary" onClick={() => acceptFriend(f.ref)}>Aceptar</button>
                      <button type="button" className="link" onClick={() => removeFriend(f.ref)}>Rechazar</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {friends && !mine.length && !asked.length && <p className="st-hint">Todavía no tenés amigos. Agregalos por su nombre, o desde su perfil en el ranking.</p>}
            {mine.length > 0 && (
              <>
                <h3>Conectados: {mine.filter((f) => f.online).length} de {mine.length}</h3>
                <ul className="friends-list">
                  {mine.map((f) => (
                    <li key={f.ref} className={f.online ? 'online' : ''}>
                      <i className="friend-dot" aria-hidden="true" />
                      <PlayerLink target={{ ref: f.ref, name: f.name }}>{f.name}</PlayerLink>
                      <small>{presence(f)}</small>
                      <button type="button" className="link" aria-label={`Sacar a ${f.name} de tus amigos`} onClick={() => setDropping(f)}>Sacar</button>
                    </li>
                  ))}
                </ul>
                {mine.some((f) => f.online) && <button type="button" className="btn primary" onClick={onRoom}>Invitar a jugar</button>}
              </>
            )}
            {sent.length > 0 && (
              <>
                <h3>Esperando respuesta</h3>
                <ul className="friends-list">
                  {sent.map((f) => (
                    <li key={f.ref}>
                      <PlayerLink target={{ ref: f.ref, name: f.name }}>{f.name}</PlayerLink>
                      <button type="button" className="link" onClick={() => removeFriend(f.ref)}>Cancelar</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>
      {dropping && (
        <ConfirmModal
          title={`¿Sacar a ${dropping.name} de tus amigos?`}
          text="Vos también dejás de estar en su lista."
          confirm="Sacar"
          onConfirm={() => {
            removeFriend(dropping.ref)
            setDropping(null)
          }}
          onCancel={() => setDropping(null)}
        />
      )}
    </div>
  )
}

/** Un amigo lo invita a su sala: un cartel arriba de todo, en los menús */
export function InviteNotice({ onAccept }: { onAccept: (invite: Invite) => void }) {
  const { invites } = useGold()
  if (!invites.length) return null
  return (
    <div className="invite-notice" role="status">
      {invites.map((invite) => (
        <p key={invite.ref}>
          <span><b>{invite.name}</b> te invita a jugar</span>
          <button type="button" className="btn small primary" onClick={() => (dropInvite(invite), onAccept(invite))}>Entrar</button>
          <button type="button" className="link" onClick={() => dropInvite(invite)}>Ahora no</button>
        </p>
      ))}
    </div>
  )
}
