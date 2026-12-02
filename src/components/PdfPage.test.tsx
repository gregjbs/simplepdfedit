import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfPageInfo } from '../types'
import { PdfPage } from './PdfPage'

const clearRect = vi.fn()
const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')

function setDevicePixelRatio(value: number) {
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value,
  })
}

type FakePage = {
  getViewport: ReturnType<typeof vi.fn>
  render: ReturnType<typeof vi.fn>
}

function makeFakePage() {
  const cancel = vi.fn()
  const render = vi.fn(() => ({
    promise: Promise.resolve(),
    cancel,
  }))
  const getViewport = vi.fn(() => ({ width: 900, height: 1272 }))

  return { page: { getViewport, render } satisfies FakePage, cancel, render }
}

function makeFakeDoc(page: FakePage) {
  return {
    getPage: vi.fn(async () => page),
  } as unknown as PDFDocumentProxy
}

const A4_PAGE: PdfPageInfo = {
  index: 0,
  widthPt: 595.28,
  heightPt: 841.89,
  rotation: 0,
}

beforeEach(() => {
  clearRect.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect,
  } as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  if (originalDpr) {
    Object.defineProperty(window, 'devicePixelRatio', originalDpr)
  } else {
    Reflect.deleteProperty(window, 'devicePixelRatio')
  }
})

describe('PdfPage — dimensionnement', () => {
  it('dimensionne le canvas en CSS × DPR plafonné à 2', () => {
    setDevicePixelRatio(3)
    const { page } = makeFakePage()
    const doc = makeFakeDoc(page)
    const renderOverlay = vi.fn<
      (pageIndex: number, size: { width: number; height: number }) => ReactNode
    >(() => <div data-testid="overlay" />)

    render(
      <PdfPage
        doc={doc}
        page={A4_PAGE}
        width={900}
        renderOverlay={renderOverlay}
      />,
    )

    const canvas = screen.getByRole('img', {
      name: 'Rendu de la page 1',
    }) as HTMLCanvasElement

    expect(canvas.width).toBe(1800)
    expect(canvas.width).toBe(900 * 2)
    expect(canvas.height).toBe(2546)
    expect(canvas.style.width).toBe('900px')
    expect(Number.parseFloat(canvas.style.height)).toBeCloseTo(
      (841.89 / 595.28) * 900,
      1,
    )
    expect(screen.getByTestId('overlay')).toBeInTheDocument()

    expect(renderOverlay).toHaveBeenCalledTimes(1)
    const [pageIndex, size] = renderOverlay.mock.calls[0]
    expect(pageIndex).toBe(0)
    expect(size.width).toBe(900)
    expect(size.height).toBeCloseTo((841.89 / 595.28) * 900, 5)
  })

  it('annule le rendu au démontage', async () => {
    const { page, cancel, render: renderPage } = makeFakePage()
    const doc = makeFakeDoc(page)

    const { unmount } = render(<PdfPage doc={doc} page={A4_PAGE} width={900} />)

    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(1))

    unmount()

    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('annule puis relance le rendu quand la largeur change', async () => {
    const { page, cancel, render: renderPage } = makeFakePage()
    const doc = makeFakeDoc(page)

    const { rerender } = render(
      <PdfPage doc={doc} page={A4_PAGE} width={900} />,
    )

    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(1))

    rerender(<PdfPage doc={doc} page={A4_PAGE} width={500} />)

    await waitFor(() => expect(renderPage).toHaveBeenCalledTimes(2))
    expect(cancel).toHaveBeenCalledTimes(1)
  })
})

describe('PdfPage — dimensions invalides', () => {
  it('affiche une erreur au lieu de faire planter l’arbre React', () => {
    const { page, render: renderPage } = makeFakePage()
    const doc = makeFakeDoc(page)
    const invalidPage: PdfPageInfo = {
      index: 0,
      widthPt: 0,
      heightPt: 0,
      rotation: 0,
    }
    const renderOverlay = vi.fn(() => null)

    expect(() => {
      render(
        <PdfPage
          doc={doc}
          page={invalidPage}
          width={900}
          renderOverlay={renderOverlay}
        />,
      )
    }).not.toThrow()

    expect(screen.getByRole('alert')).toHaveTextContent(/dimensions de page/i)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(renderPage).not.toHaveBeenCalled()
    expect(renderOverlay).not.toHaveBeenCalled()
  })
})
