import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import type { PdfPageInfo } from '../types'
import { computePageLayout, friendlyPdfError } from '../lib/pdfRender'

export type PdfPageProps = {
  doc: PDFDocumentProxy
  page: PdfPageInfo
  /** Largeur CSS disponible pour la page (avant plafonnement). */
  width: number
  renderOverlay?: (
    pageIndex: number,
    size: { width: number; height: number },
  ) => ReactNode
}

/**
 * Une page PDF : conteneur positionné, canvas de rendu et couche d'annotation
 * optionnelle. Le canvas est redessiné à chaque changement de taille.
 */
export function PdfPage({ doc, page, width, renderOverlay }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState<string | null>(null)
  const layout = computePageLayout(
    page,
    width,
    typeof window === 'undefined' ? undefined : window.devicePixelRatio,
  )

  useEffect(() => {
    let cancelled = false
    let renderTask: RenderTask | null = null
    const canvas = canvasRef.current

    if (!canvas) return

    setError(null)
    canvas.width = layout.canvasWidth
    canvas.height = layout.canvasHeight
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)

    doc
      .getPage(page.index + 1)
      .then((pdfPage) => {
        if (cancelled) return

        const viewport = pdfPage.getViewport({
          scale: layout.renderScale,
          rotation: page.rotation,
        })

        renderTask = pdfPage.render({ canvas, viewport })
        return renderTask.promise
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (
          typeof reason === 'object' &&
          reason !== null &&
          'name' in reason &&
          (reason as { name?: unknown }).name === 'RenderingCancelledException'
        ) {
          return
        }
        setError(friendlyPdfError(reason))
      })

    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [
    doc,
    page.index,
    page.rotation,
    layout.canvasWidth,
    layout.canvasHeight,
    layout.renderScale,
  ])

  return (
    <div
      className="pdf-page"
      data-testid="pdf-page"
      data-page-index={page.index}
      role="group"
      aria-label={`Page ${page.index + 1}`}
      style={{ width: layout.cssWidth, height: layout.cssHeight }}
    >
      <canvas
        ref={canvasRef}
        className="pdf-canvas"
        role="img"
        aria-label={`Rendu de la page ${page.index + 1}`}
        style={{ width: layout.cssWidth, height: layout.cssHeight }}
      />

      {renderOverlay?.(page.index, {
        width: layout.cssWidth,
        height: layout.cssHeight,
      })}

      {error ? (
        <p className="pdf-page-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
