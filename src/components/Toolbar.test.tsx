import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PENCIL, DEFAULT_TEXT } from '../types'
import { Toolbar, type ToolbarProps } from './Toolbar'

function props(overrides: Partial<ToolbarProps> = {}): ToolbarProps {
  return {
    tool: 'pencil',
    onToolChange: vi.fn(),
    pencil: DEFAULT_PENCIL,
    onPencilChange: vi.fn(),
    text: DEFAULT_TEXT,
    onTextChange: vi.fn(),
    onSignatureSelect: vi.fn(),
    canUndo: false,
    canClear: false,
    exporting: false,
    exportError: null,
    onUndo: vi.fn(),
    onClearPage: vi.fn(),
    onExport: vi.fn(),
    ...overrides,
  }
}

afterEach(() => {
  cleanup()
})

describe('Toolbar', () => {
  it('expose les deux outils avec leur état sélectionné', () => {
    render(<Toolbar {...props({ tool: 'signature' })} />)

    expect(screen.getByRole('button', { name: 'Crayon' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'Signature' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('expose aussi l’outil Texte', () => {
    render(<Toolbar {...props({ tool: 'text' })} />)

    expect(screen.getByRole('button', { name: 'Texte' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('change d’outil au clic', () => {
    const onToolChange = vi.fn()
    render(<Toolbar {...props({ onToolChange })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Signature' }))

    expect(onToolChange).toHaveBeenCalledWith('signature')
  })

  it('active l’outil Texte au clic', () => {
    const onToolChange = vi.fn()
    render(<Toolbar {...props({ onToolChange })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Texte' }))

    expect(onToolChange).toHaveBeenCalledWith('text')
  })

  it('affiche les réglages du crayon uniquement en mode crayon', () => {
    const { rerender } = render(<Toolbar {...props({ tool: 'pencil' })} />)
    expect(screen.getByRole('group', { name: 'Réglages du crayon' })).toBeInTheDocument()

    rerender(<Toolbar {...props({ tool: 'signature' })} />)
    expect(
      screen.queryByRole('group', { name: 'Réglages du crayon' }),
    ).not.toBeInTheDocument()
  })

  it('affiche les réglages du texte uniquement en mode texte', () => {
    const { rerender } = render(<Toolbar {...props({ tool: 'text' })} />)
    expect(
      screen.getByRole('group', { name: 'Réglages du texte' }),
    ).toBeInTheDocument()

    rerender(<Toolbar {...props({ tool: 'pencil' })} />)
    expect(
      screen.queryByRole('group', { name: 'Réglages du texte' }),
    ).not.toBeInTheDocument()
  })

  it('transmet les changements de taille et de couleur du texte', () => {
    const onTextChange = vi.fn()
    render(<Toolbar {...props({ tool: 'text', onTextChange })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Taille 20' }))
    expect(onTextChange).toHaveBeenCalledWith({ size: 20, color: '#111111' })

    fireEvent.click(screen.getByRole('button', { name: 'Couleur rouge' }))
    expect(onTextChange).toHaveBeenCalledWith({ size: 14, color: '#dc2626' })
  })

  it('désactive Annuler et Effacer la page sans contenu', () => {
    render(<Toolbar {...props({ canUndo: false, canClear: false })} />)

    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Effacer la page' })).toBeDisabled()
  })

  it('active les actions quand du contenu existe', () => {
    const onUndo = vi.fn()
    const onClearPage = vi.fn()
    render(
      <Toolbar
        {...props({ canUndo: true, canClear: true, onUndo, onClearPage })}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la page' }))

    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(onClearPage).toHaveBeenCalledTimes(1)
  })

  it('déclenche l’export et affiche l’état en cours', () => {
    const onExport = vi.fn()
    const { rerender } = render(<Toolbar {...props({ onExport })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }))
    expect(onExport).toHaveBeenCalledTimes(1)

    rerender(<Toolbar {...props({ onExport, exporting: true })} />)
    expect(
      screen.getByRole('button', { name: 'Export en cours…' }),
    ).toBeDisabled()
  })

  it('affiche l’erreur d’export dans une alerte', () => {
    render(<Toolbar {...props({ exportError: 'Échec de l’export.' })} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Échec de l’export.')
  })
})
