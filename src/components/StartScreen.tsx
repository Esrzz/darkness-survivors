import type { CollectionTab } from './CollectionModal'

interface Props {
  onPlay: () => void
  onCollection: (tab: CollectionTab) => void
  onInvite: () => void
}

/** Primera pantalla después del login: Jugar, invitar a un amigo, Bestiario y Logros. */
export default function StartScreen({ onPlay, onCollection, onInvite }: Props) {
  return (
    <main className="stage mode-select">
      <div className="mode-cards">
        <button type="button" className="mode-card survivors" onClick={onPlay} autoFocus>
          <strong>Jugar</strong>
        </button>
        <div className="mode-extras">
          <button type="button" className="btn big framed" onClick={() => onCollection('bestiario')}>Bestiario</button>
          <button type="button" className="btn big framed" onClick={() => onCollection('logros')}>Logros</button>
        </div>
        <button type="button" className="btn big framed" onClick={onInvite}>
          Invitar amigo
        </button>
      </div>
    </main>
  )
}
