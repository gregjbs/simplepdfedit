import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PENCIL, PENCIL_COLORS, PENCIL_WIDTHS } from '../types'
import { PencilControls } from './PencilControls'

afterEach(() => {
  cleanup()
})

describe('PencilControls', () => {
  it('expose les trois couleurs et les trois épaisseurs', () => {
    render(<PencilControls options={DEFAULT_PENCIL} onChange={() => {}} />)

    expect(screen.getByRole('button', { name: 'Couleur noire' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Couleur bleue' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Couleur rouge' })).toBeInTheDocument()

    for (const width of PENCIL_WIDTHS) {
      expect(
        screen.getByRole('button', { name: `Épaisseur ${width}` }),
      ).toBeInTheDocument()
    }

    expect(screen.getAllByRole('button')).toHaveLength(6)
  })

  it('expose l’état sélectionné via aria-pressed', () => {
    render(
      <PencilControls
        options={{ color: PENCIL_COLORS[1], width: PENCIL_WIDTHS[2] }}
        onChange={() => {}}
      />,
    )

    expect(screen.getByRole('button', { name: 'Couleur noire' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'Couleur bleue' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Épaisseur 4' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Épaisseur 1' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('appelle onChange avec les options complètes au clic sur une couleur', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<PencilControls options={DEFAULT_PENCIL} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'Couleur rouge' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      color: PENCIL_COLORS[2],
      width: DEFAULT_PENCIL.width,
    })
  })

  it('appelle onChange avec les options complètes au clic sur une épaisseur', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <PencilControls
        options={{ color: PENCIL_COLORS[2], width: PENCIL_WIDTHS[1] }}
        onChange={onChange}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Épaisseur 4' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      color: PENCIL_COLORS[2],
      width: PENCIL_WIDTHS[2],
    })
  })
})
