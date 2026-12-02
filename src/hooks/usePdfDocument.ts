import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { getDocument } from 'pdfjs-dist'
import '../lib/pdfjs'
import type { PdfPageInfo } from '../types'
import {
  NOT_PDF_ERROR,
  friendlyPdfError,
  isPdfFile,
  normalizeRotation,
} from '../lib/pdfRender'

export type PdfStatus = 'idle' | 'loading' | 'ready' | 'error'

export type UsePdfDocumentResult = {
  status: PdfStatus
  /** Copie intacte du fichier ORIGINAL, destinée à l'export. */
  bytes: Uint8Array | null
  doc: PDFDocumentProxy | null
  pages: PdfPageInfo[]
  error: string | null
  openFile: (file: File) => Promise<void>
  reset: () => void
}

type PdfState = Omit<UsePdfDocumentResult, 'openFile' | 'reset'>

const INITIAL_STATE: PdfState = {
  status: 'idle',
  bytes: null,
  doc: null,
  pages: [],
  error: null,
}

/**
 * Charge un PDF local et expose ses métadonnées de pages.
 *
 * Le fichier original est conservé dans `bytes` (une copie non détachée) ;
 * une AUTRE copie est transmise à pdf.js, qui peut transférer puis détacher
 * son buffer au worker.
 */
export function usePdfDocument(): UsePdfDocumentResult {
  const [state, setState] = useState<PdfState>(INITIAL_STATE)
  // La tâche de chargement reste référencée après succès : c'est elle qui
  // détruit le document et le worker (PDFDocumentProxy n'expose plus destroy).
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null)
  const requestRef = useRef(0)

  const disposeCurrent = useCallback(() => {
    const task = loadingTaskRef.current
    loadingTaskRef.current = null
    if (task) void task.destroy().catch(() => {})
  }, [])

  useEffect(() => {
    return () => {
      requestRef.current += 1
      disposeCurrent()
    }
  }, [disposeCurrent])

  const openFile = useCallback(
    async (file: File) => {
      // Un dépôt invalide ne doit jamais détruire un document déjà affiché
      // ni annuler un chargement en cours.
      if (!isPdfFile(file)) {
        setState((previous) => {
          if (previous.status === 'ready') {
            return { ...previous, error: NOT_PDF_ERROR }
          }
          if (previous.status === 'loading') {
            return previous
          }
          return {
            ...INITIAL_STATE,
            status: 'error',
            error: NOT_PDF_ERROR,
          }
        })
        return
      }

      const requestId = ++requestRef.current
      disposeCurrent()

      setState({ ...INITIAL_STATE, status: 'loading' })

      let task: PDFDocumentLoadingTask | null = null
      let doc: PDFDocumentProxy | null = null

      try {
        const buffer = await file.arrayBuffer()
        if (requestId !== requestRef.current) return

        // Copie de référence pour l'export futur : elle ne sera jamais
        // transmise à pdf.js.
        const bytes = new Uint8Array(buffer)

        // pdf.js prend ownership du buffer transmis : on lui donne une copie.
        task = getDocument({ data: bytes.slice() })
        loadingTaskRef.current = task

        doc = await task.promise
        if (requestId !== requestRef.current) {
          void task.destroy().catch(() => {})
          return
        }

        const pages = await Promise.all(
          Array.from({ length: doc.numPages }, async (_, index) => {
            const page = await doc!.getPage(index + 1)
            const viewport = page.getViewport({ scale: 1, rotation: 0 })

            return {
              index,
              widthPt: viewport.width,
              heightPt: viewport.height,
              rotation: normalizeRotation(page.rotate),
            } satisfies PdfPageInfo
          }),
        )

        if (requestId !== requestRef.current) return

        setState({ status: 'ready', bytes, doc, pages, error: null })
      } catch (error) {
        if (requestId !== requestRef.current) return

        if (task) void task.destroy().catch(() => {})
        loadingTaskRef.current = null

        setState({
          ...INITIAL_STATE,
          status: 'error',
          error: friendlyPdfError(error),
        })
      }
    },
    [disposeCurrent],
  )

  const reset = useCallback(() => {
    requestRef.current += 1
    disposeCurrent()
    setState(INITIAL_STATE)
  }, [disposeCurrent])

  return { ...state, openFile, reset }
}
