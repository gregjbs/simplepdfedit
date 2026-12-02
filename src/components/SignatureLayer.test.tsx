import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Signature } from '../types'
import { SignatureLayer, type SignatureLayerProps } from './SignatureLayer'

const SIGNATURE: Signature = {
  id: 'sig-1',
  dataUrl: 'data:image/png;base64,AAAA',
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.1,
}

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

type SetupOverrides = Partial<Omit<SignatureLayerProps, 'onChange' | 'onRemove'>>

function setup(overrides: SetupOverrides = {}) {
  const onChange = vi.fn()
  const onRemove = vi.fn()
  const props: SignatureLayerProps = {
    pageIndex: 0,
    width: 400,
    height: 200,
    active: true,
    signatures: [SIGNATURE],
    ...overrides,
    onChange,
    onRemove,
  }

  const utils = render(<SignatureLayer {...props} />)
  const layer = screen.getByTestId('signature-layer')
  vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)

  return { ...utils, props, layer, onChange, onRemove }
}

function lastRect(onChange: ReturnType<typeof vi.fn>) {
  const calls = onChange.mock.calls
  expect(calls).toHaveLength(1)
  return calls[0][1] as { x: number; y: number; w: number; h: number }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SignatureLayer', () => {
  it('recouvre la page et rend chaque signature en pourcentages', () => {
    const { layer } = setup()

    expect(layer).toHaveAttribute('data-page-index', '0')
    expect(layer).toHaveStyle({ position: 'absolute' })

    const image = screen.getByTestId('signature')
    expect(image).toHaveAttribute('data-signature-id', 'sig-1')
    expect(image).toHaveAttribute('alt', 'Signature')
    expect(image).toHaveAttribute('draggable', 'false')

    const wrapper = image.parentElement as HTMLElement
    expect(wrapper.style.left).toBe('10%')
    expect(wrapper.style.top).toBe('10%')
    expect(wrapper.style.width).toBe('20%')
    expect(wrapper.style.height).toBe('10%')
  })

  it('désactive les interactions quand la couche n’est pas active', () => {
    const { layer, onChange, rerender, props } = setup({ active: false })

    expect(layer).toHaveStyle({ pointerEvents: 'none' })
    fireEvent.pointerDown(screen.getByTestId('signature'), {
      button: 0,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100 })
    fireEvent.pointerUp(window, { clientX: 200, clientY: 100 })
    expect(onChange).not.toHaveBeenCalled()

    rerender(<SignatureLayer {...props} active />)
    expect(screen.getByTestId('signature-layer')).toHaveStyle({ pointerEvents: 'auto' })
  })

  it('déplace une signature et ne commite qu’une fois au pointerup', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 140, clientY: 70 })

    // Retour visuel local pendant le geste, sans commit.
    expect(onChange).not.toHaveBeenCalled()
    expect(parseFloat(image.parentElement!.style.left)).toBeCloseTo(20)
    expect(parseFloat(image.parentElement!.style.top)).toBeCloseTo(20)

    fireEvent.pointerUp(window, { pointerId: 1, clientX: 140, clientY: 70 })

    const rect = lastRect(onChange)
    expect(onChange).toHaveBeenCalledWith('sig-1', expect.any(Object))
    expect(rect.x).toBeCloseTo(0.2)
    expect(rect.y).toBeCloseTo(0.2)
    expect(rect.w).toBeCloseTo(0.2)
    expect(rect.h).toBeCloseTo(0.1)
  })

  it('borne le déplacement aux limites de la page', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { clientX: -1000, clientY: -1000 })
    fireEvent.pointerUp(window, { clientX: -1000, clientY: -1000 })

    const rect = lastRect(onChange)
    expect(rect.x).toBe(0)
    expect(rect.y).toBe(0)
    expect(rect.w).toBeCloseTo(0.2)
    expect(rect.h).toBeCloseTo(0.1)
  })

  it('redimensionne depuis la poignée en conservant le ratio', () => {
    const { onChange } = setup()
    const handle = screen.getByTestId('signature-resize')

    expect(handle).toHaveAttribute('aria-label', 'Redimensionner la signature')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 280, clientY: 100 })
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 280, clientY: 100 })

    const rect = lastRect(onChange)
    expect(rect.x).toBeCloseTo(0.1)
    expect(rect.y).toBeCloseTo(0.1)
    expect(rect.w).toBeCloseTo(0.4)
    expect(rect.h).toBeCloseTo(0.2)
    expect(rect.w / rect.h).toBeCloseTo(2)
  })

  it('borne le redimensionnement à la page', () => {
    const { onChange } = setup()
    const handle = screen.getByTestId('signature-resize')

    fireEvent.pointerDown(handle, { button: 0, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: 3000, clientY: 2000 })
    fireEvent.pointerUp(window, { clientX: 3000, clientY: 2000 })

    const rect = lastRect(onChange)
    expect(rect.w / rect.h).toBeCloseTo(2)
    expect(rect.x + rect.w).toBeLessThanOrEqual(1 + Number.EPSILON)
    expect(rect.y + rect.h).toBeLessThanOrEqual(1 + Number.EPSILON)
  })

  it('applique une taille minimale de 0,05', () => {
    const { onChange } = setup()
    const handle = screen.getByTestId('signature-resize')

    fireEvent.pointerDown(handle, { button: 0, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { clientX: -2000, clientY: -2000 })
    fireEvent.pointerUp(window, { clientX: -2000, clientY: -2000 })

    const rect = lastRect(onChange)
    expect(rect.w).toBeGreaterThanOrEqual(0.05)
    expect(rect.h).toBeGreaterThanOrEqual(0.05)
    expect(rect.w / rect.h).toBeCloseTo(2)
  })

  it('supprime la signature avec le bouton dédié', () => {
    const { onRemove } = setup()
    const remove = screen.getByTestId('signature-remove')

    expect(remove).toHaveAttribute('aria-label', 'Supprimer la signature')
    fireEvent.click(remove)

    expect(onRemove).toHaveBeenCalledWith('sig-1')
  })

  it.each(['Delete', 'Backspace'])('supprime la signature sélectionnée avec %s', (key) => {
    const { onRemove } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.click(image)
    expect(image.parentElement).toHaveAttribute('data-selected', 'true')

    fireEvent.keyDown(window, { key })
    expect(onRemove).toHaveBeenCalledWith('sig-1')
  })

  it('affiche la sélection au clic', () => {
    setup()
    const image = screen.getByTestId('signature')
    const wrapper = image.parentElement as HTMLElement

    expect(wrapper).toHaveAttribute('data-selected', 'false')
    fireEvent.click(image)
    expect(wrapper).toHaveAttribute('data-selected', 'true')
  })
})
