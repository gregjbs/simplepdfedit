import { useCallback, useReducer } from 'react'
import {
  emptyPage,
  getPageAnnotations,
  type Annotations,
  type NormalizedRect,
  type PageAnnotations,
  type Signature,
  type Stroke,
  type TextAnnotation,
} from '../types'

export type TextPatch = Partial<
  Pick<TextAnnotation, 'text' | 'x' | 'y' | 'size' | 'color'>
>

export type UseAnnotationsResult = {
  annotations: Annotations
  canUndo: boolean
  undo: () => void
  addStroke: (pageIndex: number, stroke: Stroke) => void
  addSignature: (pageIndex: number, signature: Signature) => void
  updateSignature: (pageIndex: number, id: string, rect: NormalizedRect) => void
  removeSignature: (pageIndex: number, id: string) => void
  addText: (pageIndex: number, text: TextAnnotation) => void
  updateText: (pageIndex: number, id: string, patch: TextPatch) => void
  removeText: (pageIndex: number, id: string) => void
  clearPage: (pageIndex: number) => void
  reset: () => void
}

type State = {
  annotations: Annotations
  /** Snapshots précédents, du plus ancien au plus récent. */
  history: Annotations[]
}

type Action =
  | { type: 'addStroke'; pageIndex: number; stroke: Stroke }
  | { type: 'addSignature'; pageIndex: number; signature: Signature }
  | { type: 'updateSignature'; pageIndex: number; id: string; rect: NormalizedRect }
  | { type: 'removeSignature'; pageIndex: number; id: string }
  | { type: 'addText'; pageIndex: number; text: TextAnnotation }
  | { type: 'updateText'; pageIndex: number; id: string; patch: TextPatch }
  | { type: 'removeText'; pageIndex: number; id: string }
  | { type: 'clearPage'; pageIndex: number }
  | { type: 'undo' }
  | { type: 'reset' }

/** Profondeur maximale de l'historique (cf. PLAN.md §5). */
const HISTORY_LIMIT = 30

function createInitialState(): State {
  return { annotations: {}, history: [] }
}

function isPageEmpty(page: PageAnnotations): boolean {
  return (
    page.strokes.length === 0 &&
    page.signatures.length === 0 &&
    page.texts.length === 0
  )
}

/**
 * Remplace (ou retire) une page sans jamais muter l'objet reçu.
 * Une page vide n'est pas conservée : `annotations` ne contient que les
 * pages effectivement annotées.
 */
function setPage(
  annotations: Annotations,
  pageIndex: number,
  page: PageAnnotations,
): Annotations {
  if (isPageEmpty(page)) {
    if (!(pageIndex in annotations)) return annotations
    const next = { ...annotations }
    delete next[pageIndex]
    return next
  }
  return { ...annotations, [pageIndex]: page }
}

/** Empile l'état courant dans l'historique avant d'appliquer `next`. */
function pushHistory(state: State, next: Annotations): State {
  if (next === state.annotations) return state

  const history = [...state.history, state.annotations]
  return {
    annotations: next,
    history:
      history.length > HISTORY_LIMIT
        ? history.slice(history.length - HISTORY_LIMIT)
        : history,
  }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'addStroke': {
      const page = getPageAnnotations(state.annotations, action.pageIndex)
      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, {
          ...page,
          strokes: [...page.strokes, action.stroke],
        }),
      )
    }

    case 'addSignature': {
      const page = getPageAnnotations(state.annotations, action.pageIndex)
      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, {
          ...page,
          signatures: [...page.signatures, action.signature],
        }),
      )
    }

    case 'updateSignature': {
      const page = state.annotations[action.pageIndex]
      if (!page) return state

      let found = false
      const signatures = page.signatures.map((signature) => {
        if (signature.id !== action.id) return signature
        found = true
        return { ...signature, ...action.rect }
      })
      if (!found) return state

      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, { ...page, signatures }),
      )
    }

    case 'removeSignature': {
      const page = state.annotations[action.pageIndex]
      if (!page) return state

      const signatures = page.signatures.filter(
        (signature) => signature.id !== action.id,
      )
      if (signatures.length === page.signatures.length) return state

      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, { ...page, signatures }),
      )
    }

    case 'addText': {
      const page = getPageAnnotations(state.annotations, action.pageIndex)
      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, {
          ...page,
          texts: [...page.texts, action.text],
        }),
      )
    }

    case 'updateText': {
      const page = state.annotations[action.pageIndex]
      if (!page) return state

      let changed = false
      const texts = page.texts.map((text) => {
        if (text.id !== action.id) return text

        const keys = Object.keys(action.patch) as Array<keyof TextPatch>
        if (keys.every((key) => text[key] === action.patch[key])) return text

        changed = true
        return { ...text, ...action.patch }
      })
      if (!changed) return state

      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, { ...page, texts }),
      )
    }

    case 'removeText': {
      const page = state.annotations[action.pageIndex]
      if (!page) return state

      const texts = page.texts.filter((text) => text.id !== action.id)
      if (texts.length === page.texts.length) return state

      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, { ...page, texts }),
      )
    }

    case 'clearPage': {
      if (!(action.pageIndex in state.annotations)) return state

      return pushHistory(
        state,
        setPage(state.annotations, action.pageIndex, emptyPage()),
      )
    }

    case 'undo': {
      if (state.history.length === 0) return state

      return {
        annotations: state.history[state.history.length - 1],
        history: state.history.slice(0, -1),
      }
    }

    case 'reset':
      return createInitialState()
  }
}

/**
 * Store d'annotations avec historique undo (pile de snapshots).
 * Toutes les mutations sont immuables.
 */
export function useAnnotations(): UseAnnotationsResult {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState)

  const undo = useCallback(() => dispatch({ type: 'undo' }), [])

  const addStroke = useCallback(
    (pageIndex: number, stroke: Stroke) =>
      dispatch({ type: 'addStroke', pageIndex, stroke }),
    [],
  )

  const addSignature = useCallback(
    (pageIndex: number, signature: Signature) =>
      dispatch({ type: 'addSignature', pageIndex, signature }),
    [],
  )

  const updateSignature = useCallback(
    (pageIndex: number, id: string, rect: NormalizedRect) =>
      dispatch({ type: 'updateSignature', pageIndex, id, rect }),
    [],
  )

  const removeSignature = useCallback(
    (pageIndex: number, id: string) =>
      dispatch({ type: 'removeSignature', pageIndex, id }),
    [],
  )

  const addText = useCallback(
    (pageIndex: number, text: TextAnnotation) =>
      dispatch({ type: 'addText', pageIndex, text }),
    [],
  )

  const updateText = useCallback(
    (pageIndex: number, id: string, patch: TextPatch) =>
      dispatch({ type: 'updateText', pageIndex, id, patch }),
    [],
  )

  const removeText = useCallback(
    (pageIndex: number, id: string) =>
      dispatch({ type: 'removeText', pageIndex, id }),
    [],
  )

  const clearPage = useCallback(
    (pageIndex: number) => dispatch({ type: 'clearPage', pageIndex }),
    [],
  )

  const reset = useCallback(() => dispatch({ type: 'reset' }), [])

  return {
    annotations: state.annotations,
    canUndo: state.history.length > 0,
    undo,
    addStroke,
    addSignature,
    updateSignature,
    removeSignature,
    addText,
    updateText,
    removeText,
    clearPage,
    reset,
  }
}
