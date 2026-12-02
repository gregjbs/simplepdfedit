import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { clampNormalizedRect } from '../lib/image'
import type { NormalizedRect, Signature } from '../types'
import './SignatureLayer.css'

export type SignatureLayerProps = {
  pageIndex: number
  width: number
  height: number
  active: boolean
  signatures: Signature[]
  onChange: (id: string, rect: NormalizedRect) => void
  onRemove: (id: string) => void
}

type GestureKind = 'move' | 'resize'

type Gesture = {
  kind: GestureKind
  id: string
  pointerId: number
  startClientX: number
  startClientY: number
  origin: NormalizedRect
  /** Ratio largeur / hauteur de la signature au début du geste. */
  aspect: number
}

type Draft = {
  id: string
  rect: NormalizedRect
}

function rectsEqual(a: NormalizedRect, b: NormalizedRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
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

function toRect(signature: Signature): NormalizedRect {
  return { x: signature.x, y: signature.y, w: signature.w, h: signature.h }
}

/**
 * Couche DOM au-dessus du canvas PDF : affiche les signatures et gère leur
 * sélection, déplacement, redimensionnement et suppression.
 *
 * Le déplacement est purement visuel pendant le geste (état local `draft`) ;
 * `onChange` n'est appelé qu'une fois, au pointerup, pour ne pas polluer
 * l'historique d'annulation.
 */
export function SignatureLayer({
  pageIndex,
  width,
  height,
  active,
  signatures,
  onChange,
  onRemove,
}: SignatureLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const detachRef = useRef<(() => void) | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)

  useEffect(() => {
    return () => {
      detachRef.current?.()
      detachRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!active || !selectedId) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (isTypingTarget(event.target)) return

      event.preventDefault()
      onRemove(selectedId as string)
      setSelectedId(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [active, selectedId, onRemove])

  function currentPageSize(): { width: number; height: number } {
    const rect = layerRef.current?.getBoundingClientRect()
    return {
      width: rect && rect.width > 0 ? rect.width : width,
      height: rect && rect.height > 0 ? rect.height : height,
    }
  }

  function rectFromPointer(
    gesture: Gesture,
    clientX: number,
    clientY: number,
  ): NormalizedRect {
    const page = currentPageSize()
    if (page.width <= 0 || page.height <= 0) return gesture.origin

    const dx = (clientX - gesture.startClientX) / page.width
    const dy = (clientY - gesture.startClientY) / page.height

    if (gesture.kind === 'move') {
      return clampNormalizedRect({
        ...gesture.origin,
        x: gesture.origin.x + dx,
        y: gesture.origin.y + dy,
      })
    }

    const aspect =
      gesture.aspect > 0 && Number.isFinite(gesture.aspect) ? gesture.aspect : 1

    // Un geste nul ne doit jamais forcer une normalisation de taille.
    if (dx === 0 && dy === 0) return gesture.origin

    const growth = Math.max(dx, dy * aspect)
    const minWidth = Math.max(0.05, 0.05 * aspect)
    const maxWidth = Math.min(1 - gesture.origin.x, (1 - gesture.origin.y) * aspect)
    const newWidth = Math.min(
      Math.max(gesture.origin.w + growth, minWidth),
      Math.max(maxWidth, 0),
    )

    return clampNormalizedRect({
      x: gesture.origin.x,
      y: gesture.origin.y,
      w: newWidth,
      h: newWidth / aspect,
    })
  }

  function startGesture(
    event: ReactPointerEvent<HTMLElement>,
    signature: Signature,
    kind: GestureKind,
  ) {
    if (!active || event.button !== 0) return
    // Un seul geste à la fois : ignore les pointeurs secondaires.
    if (gestureRef.current !== null) return

    // Nettoyage défensif d'éventuels listeners orphelins.
    detachRef.current?.()
    detachRef.current = null

    event.preventDefault()
    event.stopPropagation()

    const origin = toRect(signature)
    gestureRef.current = {
      kind,
      id: signature.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      origin,
      aspect: signature.h > 0 ? signature.w / signature.h : 1,
    }
    setSelectedId(signature.id)
    setDraft({ id: signature.id, rect: origin })

    function handleMove(moveEvent: PointerEvent) {
      const gesture = gestureRef.current
      if (!gesture || moveEvent.pointerId !== gesture.pointerId) return

      const rect = rectFromPointer(gesture, moveEvent.clientX, moveEvent.clientY)
      setDraft({ id: gesture.id, rect })
    }

    function finish(upEvent: PointerEvent, commit: boolean) {
      const gesture = gestureRef.current
      if (!gesture || upEvent.pointerId !== gesture.pointerId) return

      detachRef.current?.()
      detachRef.current = null
      gestureRef.current = null

      const rect = rectFromPointer(gesture, upEvent.clientX, upEvent.clientY)
      setDraft(null)

      if (commit && !rectsEqual(rect, gesture.origin)) {
        onChange(gesture.id, rect)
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

  function removeSignature(id: string) {
    setSelectedId((current) => (current === id ? null : current))
    onRemove(id)
  }

  return (
    <div
      ref={layerRef}
      className="signature-layer"
      data-testid="signature-layer"
      data-page-index={pageIndex}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: active ? 'auto' : 'none',
      }}
      onPointerDown={(event) => {
        if (active && event.target === event.currentTarget) setSelectedId(null)
      }}
    >
      {signatures.map((signature, index) => {
        const rect = draft?.id === signature.id ? draft.rect : toRect(signature)
        const selected = selectedId === signature.id
        const dragging = draft?.id === signature.id

        return (
          <div
            key={signature.id}
            className={[
              'signature-layer__signature',
              selected ? 'signature-layer__signature--selected' : '',
              dragging ? 'signature-layer__signature--dragging' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            data-selected={selected ? 'true' : 'false'}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
            }}
          >
            <img
              className="signature-layer__image"
              src={signature.dataUrl}
              alt={`Signature ${index + 1}`}
              draggable={false}
              data-testid="signature"
              data-signature-id={signature.id}
              onPointerDown={(event) => startGesture(event, signature, 'move')}
              onClick={() => {
                if (active) setSelectedId(signature.id)
              }}
            />

            {active && (
              <>
                <button
                  type="button"
                  className="signature-layer__remove"
                  data-testid="signature-remove"
                  aria-label={`Supprimer la signature ${index + 1}`}
                  style={{ top: 2, right: 2, width: 24, height: 24 }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeSignature(signature.id)
                  }}
                >
                  ×
                </button>

                <button
                  type="button"
                  className="signature-layer__resize"
                  data-testid="signature-resize"
                  aria-label="Redimensionner la signature"
                  aria-hidden="true"
                  tabIndex={-1}
                  style={{ right: 2, bottom: 2, width: 24, height: 24 }}
                  onPointerDown={(event) =>
                    startGesture(event, signature, 'resize')
                  }
                />
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default SignatureLayer
