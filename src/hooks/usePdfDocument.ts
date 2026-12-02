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
  /** `true` si le nouveau PDF a remplacé le document courant. */
  openFile: (file: File) => Promise<boolean>
  reset: () => void
}

type PdfState = Omit<UsePdfDocumentResult, 'openFile' | 'reset'>

/**
 * Surcharge de compatibilité pour les mocks historiques qui dérivent le
 * résultat via `ReturnType<typeof usePdfDocument>`. Les appels directs
 * résolvent la première surcharge et voient bien `Promise<boolean>`.
 */
type LegacyUsePdfDocumentResult = Omit<UsePdfDocumentResult, 'openFile'> & {
  openFile: (file: File) => Promise<void>
}

const INITIAL_STATE: PdfState = {
  status: 'idle',
  bytes: null,
  doc: null,
  pages: [],
  error: null,
}

function destroyTask(task: PDFDocumentLoadingTask | null) {
  if (task) void task.destroy().catch(() => {})
}

/**
 * Charge un PDF local et expose ses métadonnées de pages.
 *
 * Le chargement est « staged » : la tâche en cours (`pendingTaskRef`) ne
 * remplace la tâche affichée (`activeTaskRef`) qu'une fois le document et ses
 * métadonnées obtenus. Un échec laisse donc le document courant intact.
 *
 * Le fichier original est conservé dans `bytes` (une copie non détachée) ;
 * une AUTRE copie est transmise à pdf.js, qui peut transférer puis détacher
 * son buffer au worker.
 */
export function usePdfDocument(): UsePdfDocumentResult
/** @deprecated Surcharge de compatibilité de typage pour les anciens mocks. */
export function usePdfDocument(): LegacyUsePdfDocumentResult
export function usePdfDocument():
  | UsePdfDocumentResult
  | LegacyUsePdfDocumentResult {
  const [state, setState] = useState<PdfState>(INITIAL_STATE)
  const stateRef = useRef<PdfState>(INITIAL_STATE)
  const activeTaskRef = useRef<PDFDocumentLoadingTask | null>(null)
  const pendingTaskRef = useRef<PDFDocumentLoadingTask | null>(null)
  const requestRef = useRef(0)

  const commitState = useCallback((next: PdfState) => {
    stateRef.current = next
    setState(next)
  }, [])

  const disposeAll = useCallback(() => {
    const active = activeTaskRef.current
    const pending = pendingTaskRef.current
    activeTaskRef.current = null
    pendingTaskRef.current = null

    destroyTask(active)
    if (pending && pending !== active) destroyTask(pending)
  }, [])

  useEffect(() => {
    return () => {
      requestRef.current += 1
      disposeAll()
    }
  }, [disposeAll])

  const openFile = useCallback(
    async (file: File): Promise<boolean> => {
      // Un dépôt invalide ne doit jamais détruire un document déjà affiché
      // ni annuler un chargement en cours.
      if (!isPdfFile(file)) {
        const previous = stateRef.current
        if (previous.status === 'ready') {
          commitState({ ...previous, error: NOT_PDF_ERROR })
        } else if (previous.status !== 'loading') {
          commitState({
            ...INITIAL_STATE,
            status: 'error',
            error: NOT_PDF_ERROR,
          })
        }
        return false
      }

      const requestId = ++requestRef.current
      const previousState = stateRef.current

      // Une nouvelle ouverture remplace uniquement le pending précédent ;
      // la tâche active reste affichée jusqu'au succès.
      const previousPending = pendingTaskRef.current
      pendingTaskRef.current = null
      destroyTask(previousPending)

      commitState({ ...INITIAL_STATE, status: 'loading' })

      let task: PDFDocumentLoadingTask | null = null
      let doc: PDFDocumentProxy | null = null

      const isStale = () => requestId !== requestRef.current

      const releasePending = (candidate: PDFDocumentLoadingTask) => {
        if (pendingTaskRef.current === candidate) {
          pendingTaskRef.current = null
        }
      }

      try {
        const buffer = await file.arrayBuffer()
        if (isStale()) return false

        // Copie de référence pour l'export futur : elle ne sera jamais
        // transmise à pdf.js.
        const bytes = new Uint8Array(buffer)

        // pdf.js prend ownership du buffer transmis : on lui donne une copie.
        task = getDocument({ data: bytes.slice() })
        pendingTaskRef.current = task

        doc = await task.promise
        if (isStale()) {
          releasePending(task)
          destroyTask(task)
          return false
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

        if (isStale()) {
          releasePending(task)
          destroyTask(task)
          return false
        }

        // Promotion du pending en actif : l'ancien document n'est détruit
        // qu'après un chargement complet et réussi.
        const previousActive = activeTaskRef.current
        releasePending(task)
        activeTaskRef.current = task
        destroyTask(previousActive)

        commitState({ status: 'ready', bytes, doc, pages, error: null })
        return true
      } catch (error) {
        if (isStale()) {
          if (task) {
            releasePending(task)
            destroyTask(task)
          }
          return false
        }

        if (task) {
          releasePending(task)
          destroyTask(task)
        }
        pendingTaskRef.current = null

        const message = friendlyPdfError(error)
        if (previousState.status === 'ready') {
          // Le document affiché et ses octets sont restaurés à l'identique ;
          // l'App peut conserver ses annotations.
          commitState({ ...previousState, error: message })
        } else {
          commitState({
            ...INITIAL_STATE,
            status: 'error',
            error: message,
          })
        }
        return false
      }
    },
    [commitState],
  )

  const reset = useCallback(() => {
    requestRef.current += 1
    disposeAll()
    commitState(INITIAL_STATE)
  }, [commitState, disposeAll])

  return { ...state, openFile, reset }
}
