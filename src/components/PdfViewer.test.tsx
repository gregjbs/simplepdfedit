import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfPageInfo } from '../types'
import { PdfViewer } from './PdfViewer'

const pdfPageMock = vi.hoisted(() => vi.fn())

vi.mock('./PdfPage', () => ({
  PdfPage: (props: unknown) => {
    pdfPageMock(props)
    return null
  },
}))

class ResizeObserverMock {
  static instances: ResizeObserverMock[] = []

  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()
  #callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback
    ResizeObserverMock.instances.push(this)
  }

  trigger() {
    this.#callback([], this as unknown as ResizeObserver)
  }
}

let measuredWidth = 0
const clientWidthDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'clientWidth',
)

const pages: PdfPageInfo[] = [
  { index: 0, widthPt: 595.28, heightPt: 841.89, rotation: 0 },
  { index: 1, widthPt: 595.28, heightPt: 841.89, rotation: 0 },
]
const doc = {} as PDFDocumentProxy

function pageWidths() {
  return pdfPageMock.mock.calls.map(
    ([props]) => (props as { width: number }).width,
  )
}

function lastPageWidths() {
  return pageWidths().slice(-pages.length)
}

beforeEach(() => {
  pdfPageMock.mockClear()
  ResizeObserverMock.instances = []
  measuredWidth = 1200
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => measuredWidth,
  })
  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  if (clientWidthDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      'clientWidth',
      clientWidthDescriptor,
    )
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
  }
})

describe('PdfViewer — largeur mesurée', () => {
  it('transmet la largeur du conteneur plafonnée à 900 px', () => {
    render(<PdfViewer doc={doc} pages={pages} />)

    expect(lastPageWidths()).toEqual([900, 900])
    expect(ResizeObserverMock.instances).toHaveLength(1)
    expect(ResizeObserverMock.instances[0].observe).toHaveBeenCalledTimes(1)
  })

  it('suit le conteneur puis garantit un plancher de 320 px', () => {
    render(<PdfViewer doc={doc} pages={pages} />)
    expect(lastPageWidths()).toEqual([900, 900])

    measuredWidth = 640
    act(() => {
      ResizeObserverMock.instances[0].trigger()
    })
    expect(lastPageWidths()).toEqual([640, 640])

    measuredWidth = 200
    act(() => {
      ResizeObserverMock.instances[0].trigger()
    })
    expect(lastPageWidths()).toEqual([320, 320])
  })

  it('se déconnecte du ResizeObserver au démontage', () => {
    const { unmount } = render(<PdfViewer doc={doc} pages={pages} />)
    const observer = ResizeObserverMock.instances[0]

    unmount()

    expect(observer.disconnect).toHaveBeenCalledTimes(1)
  })
})
