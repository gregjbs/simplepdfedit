import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TextAnnotation } from '../types'
import { TextLayer } from './TextLayer'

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

const TEXT: TextAnnotation = {
  id: 'text-1',
  text: 'Bonjour',
  x: 0.1,
  y: 0.1,
  size: 14,
  color: '#111111',
}

type HarnessProps = {
  initialTexts?: TextAnnotation[]
  initialSelectedId?: string | null
  active?: boolean
  defaultSize?: number
  defaultColor?: string
}

function Harness({
  initialTexts = [],
  initialSelectedId = null,
  active = true,
  defaultSize = 14,
  defaultColor = '#111111',
}: HarnessProps) {
  const [texts, setTexts] = useState(initialTexts)
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId)

  return (
    <TextLayer
      pageIndex={0}
      width={400}
      height={200}
      pageWidthPt={200}
      active={active}
      texts={texts}
      selectedId={selectedId}
      defaultSize={defaultSize}
      defaultColor={defaultColor}
      onCreate={(text) => {
        setTexts((current) => [...current, text])
        setSelectedId(text.id)
      }}
      onChange={(id, patch) =>
        setTexts((current) =>
          current.map((text) =>
            text.id === id ? { ...text, ...patch } : text,
          ),
        )
      }
      onRemove={(id) => {
        setTexts((current) => current.filter((text) => text.id !== id))
        setSelectedId((current) => (current === id ? null : current))
      }}
      onSelect={setSelectedId}
    />
  )
}

function setup(props: HarnessProps = {}, texts = [TEXT]) {
  const utils = render(<Harness initialTexts={texts} {...props} />)
  const layer = screen.getByTestId('text-layer')
  vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
  return { ...utils, layer }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TextLayer — rendu et sélection', () => {
  it('recouvre la page au-dessus du crayon et rend les positions en pourcentages', () => {
    const { layer } = setup()

    expect(layer).toHaveAttribute('data-page-index', '0')
    expect(layer).toHaveStyle({ position: 'absolute', zIndex: '3' })

    const box = screen.getByTestId('text-box')
    expect(box).toHaveAttribute('data-text-id', 'text-1')
    expect(box).toHaveAttribute('role', 'group')
    expect(box).toHaveAttribute('aria-label', 'Texte 1')
    expect(screen.getByRole('group', { name: 'Texte 1' })).toBe(box)
    expect(box).toHaveAttribute('tabindex', '0')
    expect(box.style.left).toBe('10%')
    expect(box.style.top).toBe('10%')
    expect(box.style.color).toBe('rgb(17, 17, 17)')
    expect(box.style.lineHeight).toBe('1.2')
    expect(box.style.whiteSpace).toBe('pre')
    expect(box.textContent).toBe('Bonjour')
  })

  it('met la police à l’échelle de la largeur affichée en points', () => {
    setup()

    const box = screen.getByTestId('text-box')
    // 14 pt × (400 px / 200 pt) = 28 px.
    expect(box.style.fontSize).toBe('28px')
  })

  it('conserve les retours à la ligne et la casse du texte', () => {
    setup({}, [{ ...TEXT, text: 'Première\nDeuxième' }])

    expect(screen.getByTestId('text-box').textContent).toBe(
      'Première\nDeuxième',
    )
  })

  it('désactive les interactions quand la couche n’est pas active', () => {
    setup({ active: false })

    expect(screen.getByTestId('text-layer')).toHaveStyle({
      pointerEvents: 'none',
    })
    expect(screen.queryByTestId('text-remove')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('text-box'))
    expect(screen.queryByTestId('text-editor')).not.toBeInTheDocument()
  })

  it('sélectionne un texte au clic et affiche le bouton de suppression', () => {
    setup()

    const box = screen.getByTestId('text-box')
    expect(box).toHaveAttribute('data-selected', 'false')
    expect(screen.queryByTestId('text-remove')).not.toBeInTheDocument()

    fireEvent.click(box)

    expect(screen.getByTestId('text-box')).toHaveAttribute(
      'data-selected',
      'true',
    )
    expect(screen.getByTestId('text-remove')).toHaveAttribute(
      'aria-label',
      'Supprimer le texte 1',
    )
  })

  it('donne des libellés distincts à plusieurs textes', () => {
    setup({}, [TEXT, { ...TEXT, id: 'text-2', text: 'Second', y: 0.5 }])

    const boxes = screen.getAllByTestId('text-box')
    expect(boxes[0]).toHaveAttribute('aria-label', 'Texte 1')
    expect(boxes[1]).toHaveAttribute('aria-label', 'Texte 2')
  })
})

describe('TextLayer — création', () => {
  it('crée un texte à la position cliquée puis ouvre l’éditeur tout sélectionné', async () => {
    const { layer } = setup({}, [])

    fireEvent.click(layer, { clientX: 100, clientY: 50 })

    const editor = screen.getByTestId('text-editor')
    expect(editor).toHaveValue('Texte')
    // Coin haut-gauche normalisé : 100/400 = 0,25 ; 50/200 = 0,25.
    expect(screen.getByTestId('text-box').style.left).toBe('25%')
    expect(screen.getByTestId('text-box').style.top).toBe('25%')

    await waitFor(() => expect(document.activeElement).toBe(editor))
    const textarea = editor as HTMLTextAreaElement
    expect(textarea.selectionStart).toBe(0)
    expect(textarea.selectionEnd).toBe('Texte'.length)
  })

  it('applique la taille et la couleur par défaut', () => {
    const { layer } = setup({ defaultSize: 20, defaultColor: '#dc2626' }, [])

    fireEvent.click(layer, { clientX: 200, clientY: 100 })

    const editor = screen.getByTestId('text-editor')
    // 20 pt × (400 px / 200 pt) = 40 px, interligne 1,2 → 48 px calculés.
    const computed = window.getComputedStyle(editor)
    expect(computed.fontSize).toBe('40px')
    expect(computed.lineHeight).toBe('48px')
    expect(computed.whiteSpace).toBe('pre')
    expect(computed.color).toBe('rgb(220, 38, 38)')
    expect((editor as HTMLTextAreaElement).style.backgroundColor).toBe(
      'transparent',
    )
  })

  it('borne la création aux limites de la page', () => {
    const { layer } = setup({}, [])

    fireEvent.click(layer, { clientX: -500, clientY: 900 })

    const box = screen.getByTestId('text-box')
    expect(box.style.left).toBe('0%')
    expect(box.style.top).toBe('100%')
  })

  it('valide l’édition en cours avant de créer une autre zone', () => {
    const { layer } = setup({}, [])

    fireEvent.click(layer, { clientX: 50, clientY: 50 })
    fireEvent.change(screen.getByTestId('text-editor'), {
      target: { value: 'Premier' },
    })

    fireEvent.click(layer, { clientX: 250, clientY: 120 })

    const boxes = screen.getAllByTestId('text-box')
    expect(boxes).toHaveLength(2)
    expect(boxes[0].textContent).toBe('Premier')
    expect(screen.getByTestId('text-editor')).toHaveValue('Texte')
  })

  it('ne crée pas de texte quand la couche est inactive', () => {
    const { layer } = setup({ active: false }, [])

    fireEvent.click(layer, { clientX: 100, clientY: 50 })

    expect(screen.queryByTestId('text-editor')).not.toBeInTheDocument()
    expect(screen.queryByTestId('text-box')).not.toBeInTheDocument()
  })
})

describe('TextLayer — édition', () => {
  it('ouvre l’éditeur au double-clic avec le contenu existant', () => {
    setup()

    fireEvent.doubleClick(screen.getByTestId('text-box'))

    const editor = screen.getByTestId('text-editor')
    expect(editor.tagName).toBe('TEXTAREA')
    expect(editor).toHaveValue('Bonjour')
    expect(editor).toHaveAttribute('aria-label', 'Éditer le texte 1')
  })

  it('ouvre l’éditeur avec la touche Entrée sur un texte sélectionné', () => {
    setup()

    const box = screen.getByTestId('text-box')
    box.focus()
    fireEvent.keyDown(box, { key: 'Enter' })

    expect(screen.getByTestId('text-editor')).toBeInTheDocument()
  })

  it('valide au blur sans historiser chaque frappe', () => {
    setup()
    const box = screen.getByTestId('text-box')

    fireEvent.doubleClick(box)
    const editor = screen.getByTestId('text-editor')
    fireEvent.change(editor, { target: { value: 'Bonjour\nle monde' } })

    // Pendant la frappe, le rendu sous-jacent n'est pas mis à jour.
    expect(screen.getByTestId('text-box')).toHaveTextContent('Bonjour')

    fireEvent.blur(editor)

    expect(screen.queryByTestId('text-editor')).not.toBeInTheDocument()
    expect(screen.getByTestId('text-box').firstChild?.textContent).toBe(
      'Bonjour\nle monde',
    )
  })

  it('laisse Entrée insérer une nouvelle ligne au lieu de valider', () => {
    setup()

    fireEvent.doubleClick(screen.getByTestId('text-box'))
    const editor = screen.getByTestId('text-editor')
    fireEvent.change(editor, { target: { value: 'Ligne 1' } })
    fireEvent.keyDown(editor, { key: 'Enter' })

    expect(screen.getByTestId('text-editor')).toBeInTheDocument()
    expect(editor).toHaveValue('Ligne 1')
  })

  it('valide avec Échap', () => {
    setup()

    fireEvent.doubleClick(screen.getByTestId('text-box'))
    const editor = screen.getByTestId('text-editor')
    fireEvent.change(editor, { target: { value: 'Échap' } })
    fireEvent.keyDown(editor, { key: 'Escape' })

    expect(screen.queryByTestId('text-editor')).not.toBeInTheDocument()
    expect(screen.getByTestId('text-box')).toHaveTextContent('Échap')
  })

  it('supprime un texte vide ou composé d’espaces à la validation', () => {
    setup()

    fireEvent.doubleClick(screen.getByTestId('text-box'))
    fireEvent.change(screen.getByTestId('text-editor'), {
      target: { value: '   ' },
    })
    fireEvent.blur(screen.getByTestId('text-editor'))

    expect(screen.queryByTestId('text-box')).not.toBeInTheDocument()
    expect(screen.queryByTestId('text-editor')).not.toBeInTheDocument()
    expect(screen.queryByTestId('text-remove')).not.toBeInTheDocument()
  })

  it('ne commite pas un texte inchangé', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )

    fireEvent.doubleClick(screen.getByTestId('text-box'))
    fireEvent.blur(screen.getByTestId('text-editor'))

    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('TextLayer — déplacement', () => {
  it('déplace un texte et ne commite qu’au pointerup', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )
    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
    const box = screen.getByTestId('text-box')

    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerMove(window, {
      pointerId: 1,
      clientX: 140,
      clientY: 70,
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(parseFloat(box.style.left)).toBeCloseTo(20)
    expect(parseFloat(box.style.top)).toBeCloseTo(20)

    fireEvent.pointerUp(window, {
      pointerId: 1,
      clientX: 140,
      clientY: 70,
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('text-1', {
      x: 0.2,
      y: 0.2,
    })
  })

  it('utilise la position du pointerup et borne aux limites', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )
    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
    const box = screen.getByTestId('text-box')

    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 2,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerMove(window, {
      pointerId: 2,
      clientX: 120,
      clientY: 60,
    })
    fireEvent.pointerUp(window, {
      pointerId: 2,
      clientX: -400,
      clientY: -200,
    })

    expect(onChange).toHaveBeenCalledWith('text-1', { x: 0, y: 0 })
  })

  it('n’appelle pas onChange sans déplacement', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )
    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
    const box = screen.getByTestId('text-box')

    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 3,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerUp(window, {
      pointerId: 3,
      clientX: 100,
      clientY: 50,
    })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignore un second pointeur pendant un geste', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )
    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
    const box = screen.getByTestId('text-box')

    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 4,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 5,
      clientX: 300,
      clientY: 150,
    })

    fireEvent.pointerMove(window, {
      pointerId: 5,
      clientX: 350,
      clientY: 170,
    })
    fireEvent.pointerUp(window, {
      pointerId: 5,
      clientX: 350,
      clientY: 170,
    })
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.pointerMove(window, {
      pointerId: 4,
      clientX: 140,
      clientY: 70,
    })
    fireEvent.pointerUp(window, {
      pointerId: 4,
      clientX: 140,
      clientY: 70,
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('text-1', { x: 0.2, y: 0.2 })
  })

  it('annule le déplacement sans commiter', () => {
    const onChange = vi.fn()
    render(
      <TextLayer
        pageIndex={0}
        width={400}
        height={200}
        pageWidthPt={200}
        active
        texts={[TEXT]}
        selectedId="text-1"
        defaultSize={14}
        defaultColor="#111111"
        onCreate={vi.fn()}
        onChange={onChange}
        onRemove={vi.fn()}
        onSelect={vi.fn()}
      />,
    )
    const layer = screen.getByTestId('text-layer')
    vi.spyOn(layer, 'getBoundingClientRect').mockReturnValue(PAGE_RECT)
    const box = screen.getByTestId('text-box')

    fireEvent.pointerDown(box, {
      button: 0,
      pointerId: 6,
      clientX: 100,
      clientY: 50,
    })
    fireEvent.pointerMove(window, {
      pointerId: 6,
      clientX: 140,
      clientY: 70,
    })
    fireEvent.pointerCancel(window, {
      pointerId: 6,
      clientX: 140,
      clientY: 70,
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(parseFloat(box.style.left)).toBeCloseTo(10)
  })
})

describe('TextLayer — suppression', () => {
  it('supprime avec le bouton dédié', () => {
    setup({}, [TEXT])
    fireEvent.click(screen.getByTestId('text-box'))

    fireEvent.click(screen.getByTestId('text-remove'))

    expect(screen.queryByTestId('text-box')).not.toBeInTheDocument()
  })

  it('supprime le texte sélectionné avec la touche Suppr', () => {
    setup({ initialSelectedId: 'text-1' })

    fireEvent.keyDown(window, { key: 'Delete' })

    expect(screen.queryByTestId('text-box')).not.toBeInTheDocument()
  })

  it('ne supprime pas au clavier quand la couche est inactive', () => {
    setup({ active: false, initialSelectedId: 'text-1' })

    fireEvent.keyDown(window, { key: 'Delete' })

    expect(screen.getByTestId('text-box')).toBeInTheDocument()
  })

  it('ne supprime pas avec Suppr pendant l’édition', () => {
    setup()

    fireEvent.doubleClick(screen.getByTestId('text-box'))
    fireEvent.keyDown(screen.getByTestId('text-editor'), { key: 'Delete' })

    expect(screen.getByTestId('text-box')).toBeInTheDocument()
  })
})
