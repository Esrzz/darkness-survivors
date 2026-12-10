interface Props {
  onPlay: () => void
}

/** Primera pantalla después del login: Jugar e invitar a un amigo. */
export default function StartScreen({ onPlay }: Props) {
  return (
    <main className="stage mode-select">
      <div className="mode-cards">
        <button type="button" className="mode-card survivors" onClick={onPlay} autoFocus>
          <strong>Jugar</strong>
        </button>
        {/* todavía no hace nada: la invitación se arma más adelante */}
        <button type="button" className="btn big" title="Próximamente">
          Invitar amigo
        </button>
      </div>
    </main>
  )
}
