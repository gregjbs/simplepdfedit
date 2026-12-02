import './styles.css'

/**
 * Coquille de l'application.
 * Ce squelette est volontairement statique : les fonctionnalités (chargement,
 * crayon, signature, export) sont implémentées dans les tâches suivantes.
 */
export default function App() {
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">SimpleTimPDF</span>
        <span className="tag">local · sans serveur</span>
      </header>

      <main className="workspace">
        <section className="empty-state" data-testid="empty-state">
          <h1>Annoter un PDF</h1>
          <p>Crayon et signature, directement dans le navigateur.</p>

          <div className="empty-actions">
            <button type="button" className="button primary" disabled>
              Ouvrir un PDF
            </button>
          </div>

          <p className="hint">
            Le document ne quitte jamais votre machine.
          </p>
        </section>
      </main>
    </div>
  )
}
