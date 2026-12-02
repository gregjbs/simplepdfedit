import { useEffect, useMemo, useRef, useState } from 'react'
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

const INVALID_DIMENSIONS_ERROR =
  'Dimensions de page invalides : cette page ne peut pas être affichée.'

/**
 * Une page PDF : conteneur positionné, canvas de rendu et couche d'annotation
 * optionnelle. Le canvas est redessiné à chaque changement de taille.
 */
export function PdfPage({ doc, page, width, renderOverlay }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [renderError, setRenderError] = useState<string | null>(null)

  const { widthPt, heightPt } = page
  const rotation = page.rotation
  const devicePixelRatio =
    typeof window === 'undefined' ? undefined : window.devicePixelRatio

  const { layout, layoutError } = useMemo(() => {
    try {
      return {
        layout: computePageLayout(
          { widthPt, heightPt, rotation },
          width,
          devicePixelRatio,
        ),
        layoutError: null as string | null,
      }
    } catch {
      // Une page aux dimensions invalides ne doit pas faire planter l'arbre.
      return { layout: null, layoutError: INVALID_DIMENSIONS_ERROR }
    }
  }, [widthPt, heightPt, rotation, width, devicePixelRatio])

  useEffect(() => {
    if (!layout) return undefined

    const currentLayout = layout
    let cancelled = false
    let renderTask: RenderTask | null = null
    const canvas = canvasRef.current

    if (!canvas) return undefined

    setRenderError(null)
    canvas.width = currentLayout.canvasWidth
    canvas.height = currentLayout.canvasHeight
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)

    doc
      .getPage(page.index + 1)
      .then((pdfPage) => {
        if (cancelled) return

        const viewport = pdfPage.getViewport({
          scale: currentLayout.renderScale,
          rotation,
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
        setRenderError(friendlyPdfError(reason))
      })

    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [doc, page.index, rotation, layout])

  if (!layout) {
    return (
      <div
        className="pdf-page"
        data-testid="pdf-page"
        data-page-index={page.index}
        role="group"
        aria-label={`Page ${page.index + 1}`}
      >
        <p className="pdf-page-error" role="alert">
          {layoutError ?? INVALID_DIMENSIONS_ERROR}
        </p>
      </div>
    )
  }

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

      {renderError ? (
        <p className="pdf-page-error" role="alert">
          {renderError}
        </p>
      ) : null}
    </div>
  )
}
