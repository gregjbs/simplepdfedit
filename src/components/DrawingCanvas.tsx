import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { denormalizePoint, normalizePoint, strokeWidthToPx } from '../lib/coords'
import type { Point, Stroke } from '../types'
import './DrawingCanvas.css'

export type DrawingCanvasProps = {
  pageIndex: number
  /** Taille CSS affichée de la page. */
  width: number
  height: number
  /** Largeur de la page en points PDF (pour l'épaisseur du trait). */
  pageWidthPt: number
  active: boolean
  color: string
  widthPt: number
  strokes: Stroke[]
  onCommit: (stroke: Stroke) => void
}

/** Plafond du DPR pour limiter la mémoire des backing stores. */
const MAX_DPR = 2

function getDevicePixelRatio(): number {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  if (!Number.isFinite(dpr) || dpr <= 0) return 1
  return Math.min(dpr, MAX_DPR)
}

let strokeSequence = 0

/** UUID natif, avec un repli déterministe quand l'API n'est pas disponible. */
function createStrokeId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }
  strokeSequence += 1
  return `stroke-${strokeSequence}`
}

type Drawing = {
  pointerId: number
  id: string
  color: string
  widthPt: number
  /** Points normalisés déjà collectés. */
  points: Point[]
  /** Dernier point en pixels CSS, pour le tracé incrémental. */
  last: Point
}

function getLocalPoint(
  event: { clientX: number; clientY: number },
  canvas: HTMLCanvasElement,
): Point {
  const rect = canvas.getBoundingClientRect()
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
}

function applyStrokeStyle(
  ctx: CanvasRenderingContext2D,
  color: string,
  lineWidth: number,
): void {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

/** Dessine une polyligne en pixels CSS ; un point seul devient une pastille. */
function drawPath(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  lineWidth: number,
): void {
  if (points.length === 0) return

  applyStrokeStyle(ctx, color, lineWidth)

  if (points.length === 1) {
    const point = points[0]
    ctx.beginPath()
    ctx.arc(point.x, point.y, Math.max(lineWidth / 2, 0.5), 0, Math.PI * 2)
    ctx.fill()
    return
  }

  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let index = 1; index < points.length; index += 1) {
    ctx.lineTo(points[index].x, points[index].y)
  }
  ctx.stroke()
}

/** Dessine un segment pendant la collecte, sans passer par le state React. */
function drawSegment(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  color: string,
  lineWidth: number,
): void {
  applyStrokeStyle(ctx, color, lineWidth)
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.lineTo(to.x, to.y)
  ctx.stroke()
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  size: { width: number; height: number },
  pageWidthPt: number,
): void {
  const lineWidth = strokeWidthToPx(stroke.width, pageWidthPt, size.width)
  const points = stroke.points.map((point) => denormalizePoint(point, size))
  drawPath(ctx, points, stroke.color, lineWidth)
}

/**
 * Couche de dessin du crayon.
 *
 * Le canvas est dimensionné en pixels physiques (DPR plafonné à 2) puis le
 * contexte est mis à l'échelle pour travailler en pixels CSS. Pendant un
 * tracé, les segments sont dessinés directement sur le canvas, sans setState
 * par mouvement ; seul le pointerup (ou pointercancel) commite le tracé.
 */
export function DrawingCanvas({
  pageIndex,
  width,
  height,
  pageWidthPt,
  active,
  color,
  widthPt,
  strokes,
  onCommit,
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef<Drawing | null>(null)
  const onCommitRef = useRef(onCommit)
  const [dpr, setDpr] = useState(getDevicePixelRatio)

  useEffect(() => {
    onCommitRef.current = onCommit
  }, [onCommit])

  // Suit les changements de DPR (déplacement entre écrans, zoom navigateur).
  useEffect(() => {
    const updateDpr = () => setDpr(getDevicePixelRatio())
    updateDpr()
    window.addEventListener('resize', updateDpr)
    return () => window.removeEventListener('resize', updateDpr)
  }, [])

  // Dimensionne le backing store en pixels physiques et la taille CSS.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
  }, [width, height, dpr])

  // Redessine tous les tracés committés depuis les coordonnées normalisées.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const size = { width, height }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const stroke of strokes) {
      drawStroke(ctx, stroke, size, pageWidthPt)
    }
    // Un tracé en cours survit à un redraw (changement d'épaisseur, etc.).
    const drawing = drawingRef.current
    if (drawing) {
      drawPath(
        ctx,
        drawing.points.map((point) => denormalizePoint(point, size)),
        drawing.color,
        strokeWidthToPx(drawing.widthPt, pageWidthPt, width),
      )
    }
  }, [strokes, width, height, dpr, pageWidthPt])

  const finalizeStroke = useCallback(() => {
    const drawing = drawingRef.current
    if (!drawing) return
    drawingRef.current = null

    const canvas = canvasRef.current
    if (canvas) {
      try {
        canvas.releasePointerCapture?.(drawing.pointerId)
      } catch {
        // Le pointeur n'était pas capturé (ou capture non supportée).
      }
    }

    if (drawing.points.length === 0) return
    onCommitRef.current({
      id: drawing.id,
      color: drawing.color,
      width: drawing.widthPt,
      points: drawing.points,
    })
  }, [])

  // Filet de sécurité : un pointerup reçu hors du canvas (capture perdue)
  // termine quand même le tracé.
  useEffect(() => {
    const handleWindowUp = (event: PointerEvent) => {
      const drawing = drawingRef.current
      if (!drawing) return
      if (
        event.pointerId != null &&
        drawing.pointerId != null &&
        event.pointerId !== drawing.pointerId
      ) {
        return
      }
      finalizeStroke()
    }

    window.addEventListener('pointerup', handleWindowUp)
    window.addEventListener('pointercancel', handleWindowUp)
    return () => {
      window.removeEventListener('pointerup', handleWindowUp)
      window.removeEventListener('pointercancel', handleWindowUp)
    }
  }, [finalizeStroke])

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!active || event.button !== 0) return
    if (drawingRef.current) return
    if (width <= 0 || height <= 0) return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const local = getLocalPoint(event, canvas)
    const normalized = normalizePoint(local, { width, height })
    const id = createStrokeId()

    drawingRef.current = {
      pointerId: event.pointerId,
      id,
      color,
      widthPt,
      points: [normalized],
      last: local,
    }

    try {
      canvas.setPointerCapture?.(event.pointerId)
    } catch {
      // Capture non supportée : le listener window prend le relais.
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawPath(ctx, [local], color, strokeWidthToPx(widthPt, pageWidthPt, width))
    event.preventDefault()
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current
    if (!drawing) return
    if (
      event.pointerId != null &&
      drawing.pointerId != null &&
      event.pointerId !== drawing.pointerId
    ) {
      return
    }

    // Page démontée ou redimensionnée en cours de tracé : on ignore le
    // mouvement plutôt que de laisser normalizePoint lever.
    if (width <= 0 || height <= 0) return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const native = event.nativeEvent
    const coalesced =
      typeof native.getCoalescedEvents === 'function'
        ? native.getCoalescedEvents()
        : []
    const events: Array<{ clientX: number; clientY: number }> =
      coalesced.length > 0 ? coalesced : [native]

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const lineWidth = strokeWidthToPx(drawing.widthPt, pageWidthPt, width)
    let last = drawing.last

    for (const moveEvent of events) {
      const local = getLocalPoint(moveEvent, canvas)
      drawing.points.push(normalizePoint(local, { width, height }))
      drawSegment(ctx, last, local, drawing.color, lineWidth)
      last = local
    }

    drawing.last = last
    event.preventDefault()
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current
    if (!drawing) return
    if (
      event.pointerId != null &&
      drawing.pointerId != null &&
      event.pointerId !== drawing.pointerId
    ) {
      return
    }
    finalizeStroke()
  }

  return (
    <canvas
      ref={canvasRef}
      className={
        active ? 'drawing-canvas drawing-canvas--active' : 'drawing-canvas'
      }
      data-testid="drawing-canvas"
      data-page-index={pageIndex}
      style={{ pointerEvents: active ? 'auto' : 'none' }}
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  )
}
