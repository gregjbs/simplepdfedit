import { useCallback, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { usePdfDocument } from './hooks/usePdfDocument'
import { PdfViewer } from './components/PdfViewer'

export default function App() {
  const { status, doc, pages, error, openFile, reset } = usePdfDocument()
  const [fileName, setFileName] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const open = useCallback(
    (file: File) => {
      setFileName(file.name)
      void openFile(file)
    },
    [openFile],
  )

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Permet de re-sélectionner le même fichier après une fermeture.
    event.target.value = ''
    if (file) open(file)
  }

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragActive(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragActive(false)
    }
  }

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (file) open(file)
  }

  const handleClose = () => {
    setFileName(null)
    setDragActive(false)
    reset()
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">SimpleTimPDF</span>
        <span className="tag">local · sans serveur</span>

        {status === 'ready' && fileName ? (
          <span className="doc-name" title={fileName}>
            {fileName}
          </span>
        ) : null}

        <span className="topbar-spacer" />

        {status !== 'idle' ? (
          <button
            type="button"
            className="button ghost"
            onClick={handleClose}
            aria-label="Fermer le document"
          >
            Fermer
          </button>
        ) : null}

        <label className="button primary file-button" htmlFor="pdf-input">
          Ouvrir un PDF
        </label>
        <input
          ref={inputRef}
          id="pdf-input"
          data-testid="pdf-input"
          className="visually-hidden"
          type="file"
          accept="application/pdf,.pdf"
          onChange={handleInputChange}
        />
      </header>

      <main
        className={`workspace${dragActive ? ' drag-active' : ''}`}
        data-testid="dropzone"
        onDragEnter={handleDragOver}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {status === 'idle' ? (
          <section
            className="empty-state"
            data-testid="empty-state"
            aria-labelledby="empty-title"
          >
            <h1 id="empty-title">Annoter un PDF</h1>
            <p>Crayon et signature, directement dans le navigateur.</p>

            <div className="empty-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => inputRef.current?.click()}
              >
                Ouvrir un PDF
              </button>
            </div>

            <p className="hint">
              Glissez-déposez un fichier .pdf ici, ou utilisez le bouton.
            </p>
            <p className="hint">Le document ne quitte jamais votre machine.</p>
          </section>
        ) : null}

        {status === 'loading' ? (
          <section
            className="status-panel"
            data-testid="loading-state"
            role="status"
            aria-live="polite"
          >
            <span className="spinner" aria-hidden="true" />
            <p>Chargement du PDF…</p>
          </section>
        ) : null}

        {status === 'error' ? (
          <section className="status-panel error-panel" data-testid="error-state">
            <h1>Impossible d’ouvrir le PDF</h1>
            <p className="alert" role="alert">
              {error ?? 'Une erreur inconnue est survenue.'}
            </p>
            <div className="empty-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => inputRef.current?.click()}
              >
                Réessayer
              </button>
            </div>
          </section>
        ) : null}

        {status === 'ready' && doc ? (
          <PdfViewer doc={doc} pages={pages} />
        ) : null}
      </main>
    </div>
  )
}
