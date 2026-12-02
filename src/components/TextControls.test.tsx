import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TextControls } from './TextControls'

afterEach(() => {
  cleanup()
})

function setup(overrides: { size?: number; color?: string } = {}) {
  const onChange = vi.fn()
  const utils = render(
    <TextControls
      size={overrides.size ?? 14}
      color={overrides.color ?? '#111111'}
      onChange={onChange}
    />,
  )
  return { ...utils, onChange }
}

describe('TextControls', () => {
  it('expose un groupe de réglages du texte', () => {
    setup()

    expect(
      screen.getByRole('group', { name: 'Réglages du texte' }),
    ).toBeInTheDocument()
  })

  it('propose les trois tailles avec l’état sélectionné', () => {
    setup({ size: 14 })

    expect(screen.getByRole('button', { name: 'Taille 10' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'Taille 14' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Taille 20' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('change la taille en conservant la couleur', () => {
    const { onChange } = setup({ size: 14, color: '#1d4ed8' })

    fireEvent.click(screen.getByRole('button', { name: 'Taille 20' }))

    expect(onChange).toHaveBeenCalledWith({ size: 20, color: '#1d4ed8' })
  })

  it('propose les trois couleurs avec l’état sélectionné', () => {
    setup({ color: '#dc2626' })

    expect(
      screen.getByRole('button', { name: 'Couleur noire' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      screen.getByRole('button', { name: 'Couleur bleue' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      screen.getByRole('button', { name: 'Couleur rouge' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('change la couleur en conservant la taille', () => {
    const { onChange } = setup({ size: 20, color: '#111111' })

    fireEvent.click(screen.getByRole('button', { name: 'Couleur bleue' }))

    expect(onChange).toHaveBeenCalledWith({ size: 20, color: '#1d4ed8' })
  })
})
