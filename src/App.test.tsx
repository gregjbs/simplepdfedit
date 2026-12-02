import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { usePdfDocument } from './hooks/usePdfDocument'

vi.mock('./hooks/usePdfDocument', () => ({
  usePdfDocument: vi.fn(),
}))

const mockedUsePdfDocument = vi.mocked(usePdfDocument)
const openFile = vi.fn<(file: File) => Promise<void>>()
const reset = vi.fn()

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
  openFile.mockResolvedValue(undefined)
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
