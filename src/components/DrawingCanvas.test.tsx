import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Stroke } from '../types'
import { DrawingCanvas, type DrawingCanvasProps } from './DrawingCanvas'

function createMockContext() {
  return {
    setTransform: vi.fn(),
    scale: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
  }
}

type MockContext = ReturnType<typeof createMockContext>

let ctx: MockContext

beforeEach(() => {
  ctx = createMockContext()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 100,
    top: 50,
    width: 400,
    height: 200,
    right: 500,
    bottom: 250,
    x: 100,
    y: 50,
    toJSON: () => ({}),
  } as unknown as DOMRect)
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value: 2,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderCanvas(overrides: Partial<DrawingCanvasProps> = {}) {
  const onCommit = vi.fn()
  const props: DrawingCanvasProps = {
    pageIndex: 0,
    width: 400,
    height: 200,
    pageWidthPt: 800,
    active: true,
    color: '#dc2626',
    widthPt: 4,
    strokes: [],
    onCommit,
    ...overrides,
  }
  const utils = render(<DrawingCanvas {...props} />)
  return { ...utils, onCommit, props }
}

/** Coordonnées locales au canvas, sachant que son rect commence à (100, 50). */
function pointerDownAt(element: Element, x: number, y: number) {
  fireEvent.pointerDown(element, {
    button: 0,
    pointerId: 1,
    clientX: 100 + x,
    clientY: 50 + y,
  })
}

describe('DrawingCanvas', () => {
  it('dimensionne le backing store selon le DPR plafonné à 2', () => {
    renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas') as HTMLCanvasElement

    expect(canvas.width).toBe(800)
    expect(canvas.height).toBe(400)
    expect(canvas.style.width).toBe('400px')
    expect(canvas.style.height).toBe('200px')
    expect(canvas).toHaveAttribute('data-page-index', '0')
  })

  it('plafonne le DPR à 2', () => {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 3,
    })
    renderCanvas({ width: 300, height: 150 })

    const canvas = screen.getByTestId('drawing-canvas') as HTMLCanvasElement
    expect(canvas.width).toBe(600)
    expect(canvas.height).toBe(300)
  })

  it('commite un tracé normalisé une seule fois au pointerup', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 300, clientY: 150 })
    fireEvent.pointerUp(canvas, { pointerId: 1 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.id).toEqual(expect.any(String))
    expect(stroke.id.length).toBeGreaterThan(0)
    expect(stroke).toMatchObject({
      color: '#dc2626',
      width: 4,
      points: [
        { x: 0.25, y: 0.25 },
        { x: 0.5, y: 0.5 },
      ],
    })
  })

  it('borne les points aux limites de la page', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, -200, -100)
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 900, clientY: 600 })
    fireEvent.pointerUp(canvas, { pointerId: 1 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.points).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ])
  })

  it('commite un simple tap (un seul point)', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)
    fireEvent.pointerUp(canvas, { pointerId: 1 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.points).toEqual([{ x: 0.25, y: 0.25 }])
  })

  it('ignore les boutons autres que le bouton primaire', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    fireEvent.pointerDown(canvas, {
      button: 2,
      pointerId: 1,
      clientX: 200,
      clientY: 100,
    })
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 300, clientY: 150 })
    fireEvent.pointerUp(canvas, { pointerId: 1 })

    expect(onCommit).not.toHaveBeenCalled()
  })

  it('désactive les événements pointeur quand inactif', () => {
    const { onCommit } = renderCanvas({ active: false })
    const canvas = screen.getByTestId('drawing-canvas')

    expect(canvas).toHaveStyle('pointer-events: none')

    pointerDownAt(canvas, 100, 50)
    fireEvent.pointerUp(canvas, { pointerId: 1 })
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('dessine les tracés existants avec l’épaisseur convertie', () => {
    const strokes: Stroke[] = [
      {
        id: 's1',
        color: '#1d4ed8',
        width: 2,
        points: [
          { x: 0.25, y: 0.5 },
          { x: 0.5, y: 0.25 },
        ],
      },
    ]
    renderCanvas({ strokes })

    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0)
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 400, 200)
    expect(ctx.strokeStyle).toBe('#1d4ed8')
    expect(ctx.lineWidth).toBe(1)
    expect(ctx.lineCap).toBe('round')
    expect(ctx.lineJoin).toBe('round')
    expect(ctx.moveTo).toHaveBeenCalledWith(100, 100)
    expect(ctx.lineTo).toHaveBeenCalledWith(200, 50)
    expect(ctx.stroke).toHaveBeenCalled()
  })

  it('redessine les tracés aux nouvelles coordonnées après un changement de taille', () => {
    const strokes: Stroke[] = [
      {
        id: 's1',
        color: '#111111',
        width: 2,
        points: [
          { x: 0.5, y: 0.5 },
          { x: 1, y: 1 },
        ],
      },
    ]
    const { rerender, props } = renderCanvas({ strokes })
    const canvas = screen.getByTestId('drawing-canvas') as HTMLCanvasElement

    expect(canvas.width).toBe(800)
    expect(canvas.height).toBe(400)
    expect(ctx.moveTo).toHaveBeenCalledWith(200, 100)
    expect(ctx.lineTo).toHaveBeenCalledWith(400, 200)

    ctx.moveTo.mockClear()
    ctx.lineTo.mockClear()

    rerender(<DrawingCanvas {...props} width={200} height={100} />)

    expect(canvas.width).toBe(400)
    expect(canvas.height).toBe(200)
    expect(ctx.moveTo).toHaveBeenCalledWith(100, 50)
    expect(ctx.lineTo).toHaveBeenCalledWith(200, 100)
  })

  it('redessine quand la liste des tracés change', () => {
    const { rerender, props } = renderCanvas()
    const strokes: Stroke[] = [
      {
        id: 's1',
        color: '#111111',
        width: 1,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    ]

    expect(ctx.moveTo).not.toHaveBeenCalled()
    rerender(<DrawingCanvas {...props} strokes={strokes} />)

    expect(ctx.moveTo).toHaveBeenCalledWith(0, 0)
    expect(ctx.lineTo).toHaveBeenCalledWith(400, 200)
  })

  it('dessine incrémentalement sans commiter avant le pointerup', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)
    expect(ctx.arc).toHaveBeenCalled()
    expect(ctx.lineWidth).toBe(2)

    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 300, clientY: 150 })
    expect(ctx.lineTo).toHaveBeenCalledWith(200, 100)
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('utilise les événements coalescés quand ils existent', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)

    const move = createEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: 500,
      clientY: 250,
    })
    Object.defineProperty(move, 'getCoalescedEvents', {
      value: () => [
        { clientX: 300, clientY: 150 },
        { clientX: 500, clientY: 250 },
      ],
    })
    fireEvent(canvas, move)
    fireEvent.pointerUp(canvas, { pointerId: 1 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.points).toEqual([
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ])
  })

  it('commite quand le pointerup a lieu hors du canvas', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 300, clientY: 150 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 999, clientY: 999 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.points).toEqual([
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.5 },
    ])
  })

  it('commite aussi sur pointercancel', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')

    pointerDownAt(canvas, 100, 50)
    fireEvent.pointerCancel(canvas, { pointerId: 1 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    const stroke = onCommit.mock.calls[0][0] as Stroke
    expect(stroke.points).toEqual([{ x: 0.25, y: 0.25 }])
  })

  it('capture le pointeur au pointerdown et le relâche à la finalisation', () => {
    const { onCommit } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas') as HTMLCanvasElement
    const setPointerCapture = vi.fn()
    const releasePointerCapture = vi.fn()
    Object.defineProperty(canvas, 'setPointerCapture', {
      configurable: true,
      value: setPointerCapture,
    })
    Object.defineProperty(canvas, 'releasePointerCapture', {
      configurable: true,
      value: releasePointerCapture,
    })

    fireEvent.pointerDown(canvas, {
      button: 0,
      pointerId: 7,
      clientX: 200,
      clientY: 100,
    })
    expect(setPointerCapture).toHaveBeenCalledWith(7)
    expect(releasePointerCapture).not.toHaveBeenCalled()

    fireEvent.pointerMove(canvas, {
      pointerId: 7,
      clientX: 300,
      clientY: 150,
    })
    fireEvent.pointerUp(canvas, { pointerId: 7 })

    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(releasePointerCapture).toHaveBeenCalledWith(7)
  })

  it('ignore les mouvements si les dimensions deviennent invalides', () => {
    const { rerender, onCommit, props } = renderCanvas()
    const canvas = screen.getByTestId('drawing-canvas')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    pointerDownAt(canvas, 100, 50)
    rerender(<DrawingCanvas {...props} width={0} height={0} />)
    ctx.setTransform.mockClear()

    expect(() => {
      fireEvent.pointerMove(canvas, {
        pointerId: 1,
        clientX: 300,
        clientY: 150,
      })
    }).not.toThrow()

    // Aucun travail de dessin (ni normalizePoint) ne doit être tenté.
    expect(ctx.setTransform).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })
})
