import { useCallback, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { usePdfDocument } from './hooks/usePdfDocument'
import { useAnnotations } from './hooks/useAnnotations'
import { PdfViewer } from './components/PdfViewer'
import { DrawingCanvas } from './components/DrawingCanvas'
import { SignatureLayer } from './components/SignatureLayer'
import { Toolbar } from './components/Toolbar'
import { exportPdf, buildFileName } from './lib/exportPdf'
import { makeSignature, type SignatureImage } from './lib/image'
import { isPdfFile } from './lib/pdfRender'
import {
  DEFAULT_PENCIL,
  getPageAnnotations,
  type PencilOptions,
  type Tool,
} from './types'
import './styles.css'

/** Index de la page la plus proche du centre du viewport. */
function getActivePageIndex(): number {
  if (typeof document === 'undefined') return 0

  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>('[data-testid="pdf-page"]'),
  )
  if (nodes.length === 0) return 0

  const viewportCenter = window.innerHeight / 2
  let bestIndex = 0
  let bestDistance = Number.POSITIVE_INFINITY

  for (const node of nodes) {
    const rect = node.getBoundingClientRect()
    const distance = Math.abs((rect.top + rect.bottom) / 2 - viewportCenter)
    if (distance < bestDistance) {
      bestDistance = distance
      const index = Number(node.dataset.pageIndex)
      if (Number.isInteger(index)) bestIndex = index
    }
  }

  return bestIndex
}

export default function App() {
  const { status, bytes, doc, pages, error, openFile, reset } = usePdfDocument()
  const {
    annotations,
    canUndo,
    undo,
    addStroke,
    addSignature,
    updateSignature,
    removeSignature,
    clearPage,
    reset: resetAnnotations,
  } = useAnnotations()

  const [fileName, setFileName] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>('pencil')
  const [pencil, setPencil] = useState<PencilOptions>(DEFAULT_PENCIL)
  const [dragActive, setDragActive] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [annotationsAvailable, setAnnotationsAvailable] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const exportRequestRef = useRef(0)

  const open = useCallback(
    async (file: File) => {
      // Toute nouvelle ouverture invalide un export en cours.
      exportRequestRef.current += 1
      setExportError(null)
      setExporting(false)

      // Un fichier invalide est signalé par le hook sans détruire le document
      // courant : on ne réinitialise donc ni le nom ni les annotations.
      if (!isPdfFile(file)) {
        await openFile(file)
        return
      }

      // Les annotations ne sont réinitialisées qu'après un chargement réussi :
      // un PDF corrompu ou protégé ne doit pas les faire perdre.
      setAnnotationsAvailable(false)
      const loaded = await openFile(file)
      if (loaded) {
        setFileName(file.name)
        setTool('pencil')
        resetAnnotations()
      }
      setAnnotationsAvailable(true)
    },
    [openFile, resetAnnotations],
  )

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Permet de re-sélectionner le même fichier après une fermeture.
    event.target.value = ''
    if (file) void open(file)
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
    if (file) void open(file)
  }

  const handleClose = () => {
    exportRequestRef.current += 1
    setFileName(null)
    setDragActive(false)
    setExporting(false)
    setExportError(null)
    setAnnotationsAvailable(true)
    resetAnnotations()
    reset()
  }

  const handleSignatureSelect = useCallback(
    (image: SignatureImage) => {
      const pageIndex = getActivePageIndex()
      const page = pages[pageIndex]
      if (!page) return

      // L'aspect à utiliser est celui de la page AFFICHÉE (rotation comprise),
      // pour que la signature ne soit pas déformée.
      const isQuarterTurn = page.rotation === 90 || page.rotation === 270
      const displayedWidthPt = isQuarterTurn ? page.heightPt : page.widthPt
      const displayedHeightPt = isQuarterTurn ? page.widthPt : page.heightPt

      const signature = makeSignature(
        image,
        displayedWidthPt / displayedHeightPt,
      )

      // Centre verticalement la signature dans la partie VISIBLE de la page,
      // pour qu'elle apparaisse immédiatement à l'écran.
      const pageElement = document.querySelector<HTMLElement>(
        `[data-testid="pdf-page"][data-page-index="${pageIndex}"]`,
      )
      if (pageElement) {
        const rect = pageElement.getBoundingClientRect()
        const visibleTop = Math.max(rect.top, 0)
        const visibleBottom = Math.min(rect.bottom, window.innerHeight)
        if (rect.height > 0 && visibleBottom > visibleTop) {
          const centerY = (visibleTop + visibleBottom) / 2
          const ratio = (centerY - rect.top) / rect.height - signature.h / 2
          signature.y = Math.min(Math.max(ratio, 0), 1 - signature.h)
        }
      }

      addSignature(pageIndex, signature)
      setTool('signature')
    },
    [addSignature, pages],
  )

  const handleClearPage = () => {
    clearPage(getActivePageIndex())
  }

  const handleExport = useCallback(async () => {
    if (!bytes || pages.length === 0) return

    const requestId = ++exportRequestRef.current
    setExporting(true)
    setExportError(null)
    try {
      const exported = await exportPdf(bytes, pages, annotations)
      if (requestId !== exportRequestRef.current) return

      const blob = new Blob([new Uint8Array(exported)], {
        type: 'application/pdf',
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = buildFileName(fileName ?? 'document.pdf')
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (caught) {
      if (requestId !== exportRequestRef.current) return
      setExportError(
        caught instanceof Error
          ? `Impossible d’exporter le PDF : ${caught.message}`
          : 'Impossible d’exporter le PDF.',
      )
    } finally {
      if (requestId === exportRequestRef.current) setExporting(false)
    }
  }, [annotations, bytes, fileName, pages])

  const hasAnnotations = Object.keys(annotations).length > 0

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

      {status === 'ready' ? (
        <Toolbar
          tool={tool}
          onToolChange={setTool}
          pencil={pencil}
          onPencilChange={setPencil}
          onSignatureSelect={handleSignatureSelect}
          canUndo={canUndo}
          canClear={hasAnnotations}
          exporting={exporting}
          exportError={exportError}
          onUndo={undo}
          onClearPage={handleClearPage}
          onExport={() => void handleExport()}
        />
      ) : null}

      {status === 'ready' && error ? (
        <p className="app-banner" role="alert">
          {error}
        </p>
      ) : null}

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
          <>
            <p
              className="visually-hidden"
              role="status"
              aria-live="polite"
              data-testid="ready-status"
            >
              Document chargé, {pages.length} page
              {pages.length > 1 ? 's' : ''}.
            </p>
            <PdfViewer
              doc={doc}
              pages={pages}
              renderOverlay={(pageIndex, size) => {
                if (!annotationsAvailable) return null

                const page = pages[pageIndex]
                const pageAnnotations = getPageAnnotations(
                  annotations,
                  pageIndex,
                )
                // L'épaisseur du trait se met à l'échelle de la largeur
                // AFFICHÉE (rotation comprise), pas de la largeur non pivotée.
                const displayedWidthPt =
                  page.rotation === 90 || page.rotation === 270
                    ? page.heightPt
                    : page.widthPt

                return (
                  <div
                    className="page-annotations"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                    }}
                  >
                    <SignatureLayer
                      pageIndex={pageIndex}
                      width={size.width}
                      height={size.height}
                      active={tool === 'signature'}
                      signatures={pageAnnotations.signatures}
                      onChange={(id, rect) =>
                        updateSignature(pageIndex, id, rect)
                      }
                      onRemove={(id) => removeSignature(pageIndex, id)}
                    />
                    <DrawingCanvas
                      pageIndex={pageIndex}
                      width={size.width}
                      height={size.height}
                      pageWidthPt={displayedWidthPt}
                      active={tool === 'pencil'}
                      color={pencil.color}
                      widthPt={pencil.width}
                      strokes={pageAnnotations.strokes}
                      onCommit={(stroke) => addStroke(pageIndex, stroke)}
                    />
                  </div>
                )
              }}
            />
          </>
        ) : null}
      </main>

      {exporting ? (
        <div className="export-overlay" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>Export du PDF…</span>
        </div>
      ) : null}
    </div>
  )
}
