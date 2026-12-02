import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { usePdfDocument } from './hooks/usePdfDocument'

vi.mock('./hooks/usePdfDocument', () => ({
  usePdfDocument: vi.fn(),
}))

vi.mock('./components/PdfViewer', () => ({
  PdfViewer: ({
    renderOverlay,
  }: {
    renderOverlay?: (
      pageIndex: number,
      size: { width: number; height: number },
    ) => ReactNode
  }) => (
    <div data-testid="mock-pdf-viewer">
      {renderOverlay?.(0, { width: 400, height: 200 })}
    </div>
  ),
}))

const mockedUsePdfDocument = vi.mocked(usePdfDocument)
const openFile = vi.fn<(file: File) => Promise<boolean>>()
const reset = vi.fn()

const PAGE_RECT = {
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: 400,
  bottom: 200,
  width: 400,
  height: 200,
  toJSON: () => ({}),
} as DOMRect

function mockState(
  overrides: Partial<ReturnType<typeof usePdfDocument>> = {},
) {
  mockedUsePdfDocument.mockReturnValue({
    status: 'idle',
    bytes: null,
    doc: null,
    pages: [],
    error: null,
    openFile,
    reset,
    ...overrides,
  })
}

function pdfFile(name = 'document.pdf') {
  return new File(['%PDF-1.4'], name, { type: 'application/pdf' })
}

beforeEach(() => {
  vi.clearAllMocks()
  openFile.mockResolvedValue(true)
  mockState()
})

afterEach(() => {
  cleanup()
})

describe('App — état vide', () => {
  it('affiche le titre et la zone de dépôt', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: 'Annoter un PDF' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.getByTestId('dropzone')).toBeInTheDocument()
  })

  it('expose un input fichier accessible libellé « Ouvrir un PDF »', () => {
    render(<App />)

    const input = screen.getByLabelText('Ouvrir un PDF')
    expect(input).toBe(screen.getByTestId('pdf-input'))
    expect(input).toHaveAttribute('type', 'file')
  })

  it('ouvre le fichier choisi', () => {
    render(<App />)
    const file = pdfFile()

    fireEvent.change(screen.getByTestId('pdf-input'), {
      target: { files: [file] },
    })

    expect(openFile).toHaveBeenCalledTimes(1)
    expect(openFile).toHaveBeenCalledWith(file)
  })

  it('ouvre le fichier déposé sur la zone de dépôt', () => {
    render(<App />)
    const file = pdfFile()

    fireEvent.drop(screen.getByTestId('dropzone'), {
      dataTransfer: { files: [file] },
    })

    expect(openFile).toHaveBeenCalledTimes(1)
    expect(openFile).toHaveBeenCalledWith(file)
  })
})

describe('App — état de chargement', () => {
  it('affiche un indicateur de chargement', () => {
    mockState({ status: 'loading' })

    render(<App />)

    expect(screen.getByRole('status')).toHaveTextContent(/chargement/i)
    expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument()
  })
})

describe('App — état d’erreur', () => {
  it('affiche l’erreur de PDF protégé dans une alerte', () => {
    mockState({
      status: 'error',
      error: 'Ce PDF est protégé par mot de passe et ne peut pas être ouvert.',
    })

    render(<App />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      /protégé par mot de passe/i,
    )
    expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument()
  })

  it('affiche l’erreur de fichier invalide dans une alerte', () => {
    mockState({
      status: 'error',
      error: 'Ce fichier n’est pas un PDF valide.',
    })

    render(<App />)

    expect(screen.getByRole('alert')).toHaveTextContent(/pas un PDF valide/i)
  })

  it('permet de refermer le document en erreur', () => {
    mockState({
      status: 'error',
      error: 'Ce fichier n’est pas un PDF valide.',
    })

    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le document' }))

    expect(reset).toHaveBeenCalledTimes(1)
  })
})

describe('App — styles de texte', () => {
  function readyState() {
    mockState({
      status: 'ready',
      bytes: new Uint8Array([1]),
      doc: {} as never,
      pages: [{ index: 0, widthPt: 200, heightPt: 100, rotation: 0 }],
    })
  }

  it('synchronise les contrôles avec le texte sélectionné sans écraser sa couleur', () => {
    readyState()
    render(<App />)

    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)

    fireEvent.click(screen.getByRole('button', { name: 'Texte' }))

    // A : 14 pt / noir, créé avec les réglages par défaut.
    fireEvent.click(layer, { clientX: 50, clientY: 50 })
    fireEvent.keyDown(screen.getByTestId('text-editor'), { key: 'Escape' })

    // Quitte la sélection, puis passe les réglages par défaut à 20 pt / rouge.
    fireEvent.click(screen.getByRole('button', { name: 'Crayon' }))
    fireEvent.click(screen.getByRole('button', { name: 'Texte' }))
    fireEvent.click(screen.getByRole('button', { name: 'Taille 20' }))
    fireEvent.click(screen.getByRole('button', { name: 'Couleur rouge' }))

    // B : 20 pt / rouge.
    fireEvent.click(layer, { clientX: 250, clientY: 120 })
    fireEvent.keyDown(screen.getByTestId('text-editor'), { key: 'Escape' })

    // Sélectionne A : les contrôles doivent refléter SON style.
    fireEvent.click(screen.getAllByTestId('text-box')[0])

    expect(screen.getByRole('button', { name: 'Taille 14' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Taille 20' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(
      screen.getByRole('button', { name: 'Couleur noire' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'Couleur rouge' }),
    ).toHaveAttribute('aria-pressed', 'false')

    // Change seulement la taille : la couleur noire de A doit être conservée.
    fireEvent.click(screen.getByRole('button', { name: 'Taille 20' }))

    const boxes = screen.getAllByTestId('text-box')
    expect(boxes[0].style.color).toBe('rgb(17, 17, 17)')
    expect(boxes[0].style.fontSize).toBe('40px')
    expect(boxes[1].style.color).toBe('rgb(220, 38, 38)')
  })
})
