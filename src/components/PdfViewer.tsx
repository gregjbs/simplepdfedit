import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfPageInfo } from '../types'
import { normalizeDisplayWidth } from '../lib/pdfRender'
import { PdfPage } from './PdfPage'

export type PdfViewerProps = {
  doc: PDFDocumentProxy
  pages: PdfPageInfo[]
  /** Appelé pour chaque page avec sa taille CSS, pour monter les annotations. */
  renderOverlay?: (
    pageIndex: number,
    size: { width: number; height: number },
  ) => ReactNode
}

/**
 * Toutes les pages empilées verticalement. La largeur d'affichage suit le
 * conteneur, plafonnée à 900 px CSS, et est remesurée via `ResizeObserver`.
 */
export function PdfViewer({ doc, pages, renderOverlay }: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [availableWidth, setAvailableWidth] = useState(0)

  // Mesure avant peinture pour éviter une première frame à 320 px.
  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return

    const update = () => setAvailableWidth(element.clientWidth)
    update()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }

    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const pageWidth = normalizeDisplayWidth(availableWidth)

  return (
    <div ref={containerRef} className="pdf-viewer" data-testid="pdf-viewer">
      {pages.map((page) => (
        <PdfPage
          key={page.index}
          doc={doc}
          page={page}
          width={pageWidth}
          renderOverlay={renderOverlay}
        />
      ))}
    </div>
  )
}
