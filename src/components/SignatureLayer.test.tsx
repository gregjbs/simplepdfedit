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
    expect(image).toHaveAttribute('alt', 'Signature 1')
    expect(image).toHaveAttribute('draggable', 'false')

    const wrapper = image.parentElement as HTMLElement
    expect(wrapper.style.left).toBe('10%')
    expect(wrapper.style.top).toBe('10%')
    expect(wrapper.style.width).toBe('20%')
    expect(wrapper.style.height).toBe('10%')
  })

  it('place les contrôles à l’intérieur avec une cible de 24 px', () => {
    setup()

    const remove = screen.getByTestId('signature-remove')
    expect(remove).toHaveStyle({
      top: '2px',
      right: '2px',
      width: '24px',
      height: '24px',
    })

    const handle = screen.getByTestId('signature-resize')
    expect(handle).toHaveStyle({
      right: '2px',
      bottom: '2px',
      width: '24px',
      height: '24px',
    })
    expect(handle).toHaveAttribute('tabindex', '-1')
    expect(handle).toHaveAttribute('aria-hidden', 'true')
  })

  it('désactive les interactions quand la couche n’est pas active', () => {
    const { layer, onChange, rerender, props } = setup({ active: false })
    const image = screen.getByTestId('signature')

    expect(layer).toHaveStyle({ pointerEvents: 'none' })
    expect(screen.queryByTestId('signature-remove')).not.toBeInTheDocument()
    expect(screen.queryByTestId('signature-resize')).not.toBeInTheDocument()

    fireEvent.click(image)
    expect(image.parentElement).toHaveAttribute('data-selected', 'false')

    fireEvent.pointerDown(image, { button: 0, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { clientX: 200, clientY: 100 })
    fireEvent.pointerUp(window, { clientX: 200, clientY: 100 })
    expect(onChange).not.toHaveBeenCalled()

    rerender(<SignatureLayer {...props} active />)
    expect(screen.getByTestId('signature-layer')).toHaveStyle({ pointerEvents: 'auto' })
    expect(screen.getByTestId('signature-remove')).toBeInTheDocument()
    expect(screen.getByTestId('signature-resize')).toBeInTheDocument()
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

  it('ignore un second pointeur tant que le premier geste est actif', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 100, clientY: 50 })
    fireEvent.pointerDown(image, { button: 0, pointerId: 2, clientX: 300, clientY: 150 })

    fireEvent.pointerMove(window, { pointerId: 2, clientX: 350, clientY: 170 })
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 350, clientY: 170 })
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.pointerMove(window, { pointerId: 1, clientX: 140, clientY: 70 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 140, clientY: 70 })

    const rect = lastRect(onChange)
    expect(rect.x).toBeCloseTo(0.2)
    expect(rect.y).toBeCloseTo(0.2)
  })

  it('retire ses listeners après la fin d’un geste', () => {
    const removeListener = vi.spyOn(window, 'removeEventListener')
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 1, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 140, clientY: 70 })
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 140, clientY: 70 })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(removeListener).toHaveBeenCalledWith('pointermove', expect.any(Function))
    expect(removeListener).toHaveBeenCalledWith('pointerup', expect.any(Function))
    expect(removeListener).toHaveBeenCalledWith('pointercancel', expect.any(Function))
    expect(parseFloat(image.parentElement!.style.left)).toBeCloseTo(10)

    // Aucun geste actif : un move résiduel ne doit rien produire.
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 300, clientY: 170 })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(parseFloat(image.parentElement!.style.left)).toBeCloseTo(10)
  })

  it('n’appelle pas onChange pour un pointerup sans déplacement', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 5, clientX: 100, clientY: 50 })
    fireEvent.pointerUp(window, { pointerId: 5, clientX: 100, clientY: 50 })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('utilise la position du pointerup, pas celle du dernier move', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 6, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { pointerId: 6, clientX: 140, clientY: 70 })
    fireEvent.pointerUp(window, { pointerId: 6, clientX: 180, clientY: 90 })

    const rect = lastRect(onChange)
    expect(rect.x).toBeCloseTo(0.3)
    expect(rect.y).toBeCloseTo(0.3)
    expect(rect.w).toBeCloseTo(0.2)
    expect(rect.h).toBeCloseTo(0.1)
  })

  it('borne le déplacement aux limites de la page', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 7, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { pointerId: 7, clientX: -1000, clientY: -1000 })
    fireEvent.pointerUp(window, { pointerId: 7, clientX: -1000, clientY: -1000 })

    const rect = lastRect(onChange)
    expect(rect.x).toBe(0)
    expect(rect.y).toBe(0)
    expect(rect.w).toBeCloseTo(0.2)
    expect(rect.h).toBeCloseTo(0.1)
  })

  it('nettoie le brouillon quand le geste est annulé', () => {
    const { onChange } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.pointerDown(image, { button: 0, pointerId: 8, clientX: 100, clientY: 50 })
    fireEvent.pointerMove(window, { pointerId: 8, clientX: 140, clientY: 70 })
    expect(parseFloat(image.parentElement!.style.left)).toBeCloseTo(20)

    fireEvent.pointerCancel(window, { pointerId: 8, clientX: 140, clientY: 70 })

    expect(onChange).not.toHaveBeenCalled()
    expect(parseFloat(image.parentElement!.style.left)).toBeCloseTo(10)
    expect(parseFloat(image.parentElement!.style.top)).toBeCloseTo(10)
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

    fireEvent.pointerDown(handle, { button: 0, pointerId: 9, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { pointerId: 9, clientX: 3000, clientY: 2000 })
    fireEvent.pointerUp(window, { pointerId: 9, clientX: 3000, clientY: 2000 })

    const rect = lastRect(onChange)
    expect(rect.w / rect.h).toBeCloseTo(2)
    expect(rect.x + rect.w).toBeLessThanOrEqual(1 + Number.EPSILON)
    expect(rect.y + rect.h).toBeLessThanOrEqual(1 + Number.EPSILON)
  })

  it('applique une taille minimale de 0,05', () => {
    const { onChange } = setup()
    const handle = screen.getByTestId('signature-resize')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 10, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { pointerId: 10, clientX: -2000, clientY: -2000 })
    fireEvent.pointerUp(window, { pointerId: 10, clientX: -2000, clientY: -2000 })

    const rect = lastRect(onChange)
    expect(rect.w).toBeGreaterThanOrEqual(0.05)
    expect(rect.h).toBeGreaterThanOrEqual(0.05)
    expect(rect.w / rect.h).toBeCloseTo(2)
  })

  it('ne force aucun redimensionnement sur un mouvement nul (aspect 6)', () => {
    const wide: Signature = {
      id: 'sig-wide',
      dataUrl: 'data:image/png;base64,AAAA',
      x: 0.1,
      y: 0.1,
      w: 0.2,
      h: 0.2 / 6,
    }
    const { onChange } = setup({ signatures: [wide] })
    const handle = screen.getByTestId('signature-resize')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 11, clientX: 200, clientY: 100 })
    fireEvent.pointerUp(window, { pointerId: 11, clientX: 200, clientY: 100 })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('borne une signature aspect 6 au bord de la page', () => {
    const wide: Signature = {
      id: 'sig-wide',
      dataUrl: 'data:image/png;base64,AAAA',
      x: 0.6,
      y: 0.9,
      w: 0.3,
      h: 0.05,
    }
    const { onChange } = setup({ signatures: [wide] })
    const handle = screen.getByTestId('signature-resize')

    fireEvent.pointerDown(handle, { button: 0, pointerId: 12, clientX: 200, clientY: 100 })
    fireEvent.pointerMove(window, { pointerId: 12, clientX: 4000, clientY: 3000 })
    fireEvent.pointerUp(window, { pointerId: 12, clientX: 4000, clientY: 3000 })

    const rect = lastRect(onChange)
    expect(rect.w / rect.h).toBeCloseTo(6)
    expect(rect.x + rect.w).toBeLessThanOrEqual(1 + Number.EPSILON)
    expect(rect.y + rect.h).toBeLessThanOrEqual(1 + Number.EPSILON)
    expect(rect.h).toBeLessThanOrEqual(0.1 + Number.EPSILON)
  })

  it('supprime la signature avec le bouton dédié', () => {
    const { onRemove } = setup()
    const remove = screen.getByTestId('signature-remove')

    expect(remove).toHaveAttribute('aria-label', 'Supprimer la signature 1')
    fireEvent.click(remove)

    expect(onRemove).toHaveBeenCalledWith('sig-1')
  })

  it('donne des libellés distincts à plusieurs signatures', () => {
    const second: Signature = { ...SIGNATURE, id: 'sig-2', x: 0.5 }
    const { onRemove } = setup({ signatures: [SIGNATURE, second] })

    expect(screen.getByAltText('Signature 1')).toHaveAttribute('data-signature-id', 'sig-1')
    expect(screen.getByAltText('Signature 2')).toHaveAttribute('data-signature-id', 'sig-2')

    fireEvent.click(screen.getByLabelText('Supprimer la signature 2'))
    expect(onRemove).toHaveBeenCalledWith('sig-2')
  })

  it.each(['Delete', 'Backspace'])('supprime la signature sélectionnée avec %s', (key) => {
    const { onRemove } = setup()
    const image = screen.getByTestId('signature')

    fireEvent.click(image)
    expect(image.parentElement).toHaveAttribute('data-selected', 'true')

    fireEvent.keyDown(window, { key })
    expect(onRemove).toHaveBeenCalledWith('sig-1')
  })

  it('ne supprime pas au clavier sans sélection', () => {
    const { onRemove } = setup()

    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('ne supprime pas au clavier quand la couche est inactive', () => {
    const { onRemove, rerender, props } = setup()

    fireEvent.click(screen.getByTestId('signature'))
    rerender(<SignatureLayer {...props} active={false} />)

    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onRemove).not.toHaveBeenCalled()
  })

  it.each(['select', 'input'])(
    'ignore Suppr quand le focus est dans un %s',
    (tag) => {
      const { onRemove } = setup()
      fireEvent.click(screen.getByTestId('signature'))

      const field = document.createElement(tag)
      document.body.appendChild(field)

      try {
        field.focus()
        fireEvent.keyDown(field, { key: 'Delete' })
        expect(onRemove).not.toHaveBeenCalled()
      } finally {
        field.remove()
      }
    },
  )

  it('affiche la sélection au clic', () => {
    setup()
    const image = screen.getByTestId('signature')
    const wrapper = image.parentElement as HTMLElement

    expect(wrapper).toHaveAttribute('data-selected', 'false')
    fireEvent.click(image)
    expect(wrapper).toHaveAttribute('data-selected', 'true')
  })
})
