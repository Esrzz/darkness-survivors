import type { CollectionTab } from './CollectionModal'

interface Props {
  onPlay: () => void
  onCollection: (tab: CollectionTab) => void
  onInvite: () => void
  onRanking: () => void
  onShop: () => void
  /** Solo los miembros del Discord: si no se pasa, no aparece */
  onPatchNotes?: () => void
  onSupport: () => void
  /** Solo los desarrolladores: los tickets de soporte */
  onTickets?: () => void
}

/** Primera pantalla después del login: Jugar, Bestiario, Logros, Ranking, Desbloqueados, Personalizar, Tienda y Multijugador (la sala para jugar en red); abajo, las notas del parche (miembros del Discord), Soporte y, para los desarrolladores, los tickets. */
export default function StartScreen({ onPlay, onCollection, onInvite, onRanking, onShop, onPatchNotes, onSupport, onTickets }: Props) {
  return (
    <main className="stage mode-select">
      <div className="mode-cards">
        <button type="button" className="mode-card survivors" onClick={onPlay} autoFocus>
          <strong>Jugar</strong>
        </button>
        <div className="mode-extras">
          <button type="button" className="btn big framed" onClick={() => onCollection('bestiario')}>Bestiario</button>
          <button type="button" className="btn big framed" onClick={() => onCollection('logros')}>Logros</button>
          <button type="button" className="btn big framed" onClick={onRanking}>Ranking</button>
          <button type="button" className="btn big framed" onClick={() => onCollection('desbloqueados')}>Desbloqueados</button>
          <button type="button" className="btn big framed" onClick={() => onCollection('personalizar')}>Personalizar</button>
          <button type="button" className="btn big framed" onClick={onShop}>Tienda</button>
          <button type="button" className="btn big framed mode-wide" onClick={onInvite}>Multijugador</button>
        </div>
      </div>
      <footer className="start-footer">
        {onPatchNotes && <button type="button" className="link start-patch" onClick={onPatchNotes}>Notas del parche</button>}
        <button type="button" className="link" onClick={onSupport}>Soporte</button>
        {onTickets && <button type="button" className="link" onClick={onTickets}>Tickets</button>}
      </footer>
    </main>
  )
}
