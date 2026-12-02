import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { clamp01 } from '../lib/coords'
import type { TextAnnotation } from '../types'
import './TextLayer.css'

export type TextLayerProps = {
  pageIndex: number
  /** Taille CSS affichée de la page. */
  width: number
  height: number
  /**
   * Largeur AFFICHÉE de la page en points PDF (rotation comprise).
   * Permet de convertir la taille en points vers des pixels CSS.
   */
  pageWidthPt?: number
  active: boolean
  texts: TextAnnotation[]
  selectedId: string | null
  defaultSize: number
  defaultColor: string
  onCreate: (text: TextAnnotation) => void
  onChange: (id: string, patch: Partial<TextAnnotation>) => void
  onRemove: (id: string) => void
  onSelect: (id: string | null) => void
}

type Gesture = {
  id: string
  pointerId: number
  startClientX: number
  startClientY: number
  originX: number
  originY: number
}

type DragDraft = {
  id: string
  x: number
  y: number
}

const FONT_FAMILY = 'Helvetica, Arial, sans-serif'

let textSequence = 0

function createTextId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }
  textSequence += 1
  return `text-${textSequence}`
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  )
}

function longestLineLength(text: string): number {
  return text
    .split(/\r\n|\r|\n/)
    .reduce((longest, line) => Math.max(longest, line.length), 0)
}

/**
 * Couche DOM des zones de texte : création au clic, édition multiligne,
 * déplacement et suppression.
 *
 * Le déplacement est purement visuel pendant le geste (état local `drag`) ;
 * `onChange` n'est appelé qu'au pointerup. L'édition est elle aussi locale :
 * une seule entrée d'historique est créée à la validation (blur, Échap).
 */
export function TextLayer({
  pageIndex,
  width,
  height,
  pageWidthPt,
  active,
  texts,
  selectedId,
  defaultSize,
  defaultColor,
  onCreate,
  onChange,
  onRemove,
  onSelect,
}: TextLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const detachRef = useRef<(() => void) | null>(null)
  const selectAllRef = useRef(false)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState('')
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null)

  // Focus (et sélection intégrale à la création) dès l'ouverture de l'éditeur.
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return

    editor.focus()
    if (selectAllRef.current) {
      editor.select()
      selectAllRef.current = false
    } else {
      const end = editor.value.length
      editor.setSelectionRange(end, end)
    }
  }, [editingId, texts])

  useEffect(() => {
    return () => {
      detachRef.current?.()
      detachRef.current = null
    }
  }, [])

  function commitEditing() {
    if (!editingId) return

    const text = texts.find((entry) => entry.id === editingId)
    setEditingId(null)
    selectAllRef.current = false

    if (!text) return

    if (draftText.trim().length === 0) {
      onRemove(text.id)
      onSelect(null)
      return
    }

    if (draftText !== text.text) onChange(text.id, { text: draftText })
  }

  // Changer d'outil (ou masquer la couche) valide l'édition en cours.
  useEffect(() => {
    if (active || !editingId) return
    // La validation doit être déclenchée par le changement d'outil.
    // eslint-disable-next-line react/set-state-in-effect
    commitEditing()
    // `commitEditing` dépend de l'état courant ; les dépendances explicites
    // ci-dessous suffisent à déclencher la validation au bon moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, editingId, draftText, texts, onChange, onRemove, onSelect])

  // Suppression au clavier du texte sélectionné, hors saisie.
  useEffect(() => {
    if (!active || !selectedId || editingId) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (isTypingTarget(event.target)) return

      event.preventDefault()
      onRemove(selectedId as string)
      onSelect(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [active, selectedId, editingId, onRemove, onSelect])

  function beginEdit(text: TextAnnotation, selectAll: boolean) {
    if (!active) return
    onSelect(text.id)
    selectAllRef.current = selectAll
    setDraftText(text.text)
    setEditingId(text.id)
  }

  function pageSize(): { width: number; height: number } {
    const rect = layerRef.current?.getBoundingClientRect()
    return {
      width: rect && rect.width > 0 ? rect.width : width,
      height: rect && rect.height > 0 ? rect.height : height,
    }
  }

  function handleLayerClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!active) return
    if (event.target !== event.currentTarget) return

    // Un clic sur le fond valide l'édition en cours avant de créer une
    // nouvelle zone (le blur le fait déjà dans un navigateur, pas en test).
    if (editingId) commitEditing()

    const rect = layerRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return

    const text: TextAnnotation = {
      id: createTextId(),
      text: 'Texte',
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
      size: defaultSize,
      color: defaultColor,
    }

    onCreate(text)
    onSelect(text.id)
    selectAllRef.current = true
    setDraftText(text.text)
    setEditingId(text.id)
  }

  function startGesture(
    event: ReactPointerEvent<HTMLElement>,
    text: TextAnnotation,
  ) {
    if (!active || event.button !== 0) return
    // Édition en cours : le textarea gère le pointeur.
    if (editingId === text.id) return
    // Un seul geste à la fois : ignore les pointeurs secondaires.
    if (gestureRef.current !== null) return

    detachRef.current?.()
    detachRef.current = null

    event.preventDefault()
    event.stopPropagation()

    onSelect(text.id)

    const originX = text.x
    const originY = text.y
    gestureRef.current = {
      id: text.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX,
      originY,
    }
    setDragDraft({ id: text.id, x: originX, y: originY })

    function positionAt(clientX: number, clientY: number) {
      const gesture = gestureRef.current
      if (!gesture) return { x: originX, y: originY }
      const page = pageSize()
      if (page.width <= 0 || page.height <= 0) {
        return { x: gesture.originX, y: gesture.originY }
      }
      return {
        x: clamp01(
          gesture.originX + (clientX - gesture.startClientX) / page.width,
        ),
        y: clamp01(
          gesture.originY + (clientY - gesture.startClientY) / page.height,
        ),
      }
    }

    function handleMove(moveEvent: PointerEvent) {
      const gesture = gestureRef.current
      if (!gesture || moveEvent.pointerId !== gesture.pointerId) return

      const position = positionAt(moveEvent.clientX, moveEvent.clientY)
      setDragDraft({ id: gesture.id, x: position.x, y: position.y })
    }

    function finish(upEvent: PointerEvent, commit: boolean) {
      const gesture = gestureRef.current
      if (!gesture || upEvent.pointerId !== gesture.pointerId) return

      detachRef.current?.()
      detachRef.current = null

      const position = positionAt(upEvent.clientX, upEvent.clientY)
      gestureRef.current = null
      setDragDraft(null)

      if (
        commit &&
        (position.x !== gesture.originX || position.y !== gesture.originY)
      ) {
        onChange(gesture.id, { x: position.x, y: position.y })
      }
    }

    function handleUp(upEvent: PointerEvent) {
      finish(upEvent, true)
    }

    function handleCancel(cancelEvent: PointerEvent) {
      finish(cancelEvent, false)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)

    detachRef.current = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
    }
  }

  function removeText(id: string) {
    setEditingId((current) => (current === id ? null : current))
    onSelect(null)
    onRemove(id)
  }

  const scale =
    pageWidthPt !== undefined && pageWidthPt > 0 && width > 0
      ? width / pageWidthPt
      : 1

  return (
    <div
      ref={layerRef}
      className="text-layer"
      data-testid="text-layer"
      data-page-index={pageIndex}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 3,
        pointerEvents: active ? 'auto' : 'none',
      }}
      onClick={handleLayerClick}
    >
      {texts.map((text, index) => {
        const selected = selectedId === text.id
        const editing = editingId === text.id
        const position = dragDraft?.id === text.id ? dragDraft : text
        const fontSize = text.size * scale

        return (
          <div
            key={text.id}
            className={[
              'text-layer__text',
              selected ? 'text-layer__text--selected' : '',
              editing ? 'text-layer__text--editing' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            data-testid="text-box"
            data-text-id={text.id}
            data-selected={selected ? 'true' : 'false'}
            role="button"
            tabIndex={active ? 0 : -1}
            aria-label={`Texte ${index + 1}`}
            style={{
              left: `${position.x * 100}%`,
              top: `${position.y * 100}%`,
              color: text.color,
              fontSize: `${fontSize}px`,
              lineHeight: 1.2,
              whiteSpace: 'pre',
              fontFamily: FONT_FAMILY,
            }}
            onClick={(event) => {
              if (!active) return
              event.stopPropagation()
              onSelect(text.id)
            }}
            onDoubleClick={(event) => {
              if (!active) return
              event.stopPropagation()
              beginEdit(text, false)
            }}
            onKeyDown={(event) => {
              if (!active) return
              // Les événements du textarea bouillonnent jusqu'ici : ne pas
              // interpréter son Entrée comme une demande d'édition.
              if (event.target !== event.currentTarget) return
              if (event.key === 'Enter') {
                event.preventDefault()
                beginEdit(text, false)
              }
            }}
            onPointerDown={(event) => startGesture(event, text)}
          >
            {editing ? (
              <textarea
                ref={editorRef}
                className="text-layer__editor"
                data-testid="text-editor"
                aria-label={`Éditer le texte ${index + 1}`}
                value={draftText}
                rows={Math.max(1, draftText.split(/\r\n|\r|\n/).length)}
                cols={Math.max(4, longestLineLength(draftText))}
                wrap="off"
                spellCheck={false}
                style={{
                  color: text.color,
                  fontSize: `${fontSize}px`,
                  lineHeight: 1.2,
                  whiteSpace: 'pre',
                  fontFamily: FONT_FAMILY,
                  backgroundColor: 'transparent',
                }}
                onChange={(event) => setDraftText(event.target.value)}
                onBlur={commitEditing}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return
                  event.preventDefault()
                  event.stopPropagation()
                  commitEditing()
                }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
              />
            ) : (
              text.text
            )}

            {active && selected && !editing ? (
              <button
                type="button"
                className="text-layer__remove"
                data-testid="text-remove"
                aria-label={`Supprimer le texte ${index + 1}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation()
                  removeText(text.id)
                }}
              >
                ×
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export default TextLayer
