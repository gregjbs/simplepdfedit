import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Signature, Stroke, TextAnnotation } from '../types'
import { useAnnotations } from './useAnnotations'

function makeStroke(id: string, y = 0.1): Stroke {
  return {
    id,
    color: '#111111',
    width: 2,
    points: [{ x: 0.1, y }],
  }
}

function makeSignature(id: string): Signature {
  return {
    id,
    dataUrl: 'data:image/png;base64,AAAA',
    x: 0.2,
    y: 0.2,
    w: 0.3,
    h: 0.1,
  }
}

function makeText(id: string, text = 'Bonjour'): TextAnnotation {
  return {
    id,
    text,
    x: 0.25,
    y: 0.25,
    size: 14,
    color: '#111111',
  }
}

describe('useAnnotations', () => {
  it('démarre vide, sans historique', () => {
    const { result } = renderHook(() => useAnnotations())

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })

  it('ajoute un tracé sur la page demandée sans créer les autres pages', () => {
    const { result } = renderHook(() => useAnnotations())
    const stroke = makeStroke('s1')

    act(() => result.current.addStroke(2, stroke))

    expect(result.current.annotations[2].strokes).toEqual([stroke])
    expect(Object.keys(result.current.annotations)).toEqual(['2'])
    expect(result.current.canUndo).toBe(true)
  })

  it('ajoute une signature', () => {
    const { result } = renderHook(() => useAnnotations())
    const signature = makeSignature('sig-1')

    act(() => result.current.addSignature(0, signature))

    expect(result.current.annotations[0].signatures).toEqual([signature])
    expect(Object.keys(result.current.annotations)).toEqual(['0'])
  })

  it('met à jour le rectangle d’une signature', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addSignature(0, makeSignature('sig-1')))

    act(() => result.current.updateSignature(0, 'sig-1', { x: 0.5, y: 0.6, w: 0.25, h: 0.12 }))

    expect(result.current.annotations[0].signatures[0]).toMatchObject({
      id: 'sig-1',
      x: 0.5,
      y: 0.6,
      w: 0.25,
      h: 0.12,
      dataUrl: 'data:image/png;base64,AAAA',
    })
  })

  it('supprime une signature et retire la page devenue vide', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addSignature(0, makeSignature('sig-1')))

    act(() => result.current.removeSignature(0, 'sig-1'))

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(true)
  })

  it('efface les tracés et signatures d’une page', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => {
      result.current.addStroke(0, makeStroke('s1'))
      result.current.addSignature(0, makeSignature('sig-1'))
      result.current.addStroke(1, makeStroke('s2'))
    })

    act(() => result.current.clearPage(0))

    expect(result.current.annotations[0]).toBeUndefined()
    expect(Object.keys(result.current.annotations)).toEqual(['1'])
    expect(result.current.annotations[1].strokes).toHaveLength(1)
  })

  it('ne crée aucune clé ni historique pour une page absente', () => {
    const { result } = renderHook(() => useAnnotations())

    act(() => result.current.clearPage(4))

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })

  it('ignore la suppression d’une signature inconnue', () => {
    const { result } = renderHook(() => useAnnotations())

    act(() => result.current.removeSignature(0, 'inconnue'))

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })

  it('ignore une mise à jour d’id inconnu sur une page existante sans historiser', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addSignature(0, makeSignature('sig-1')))
    const before = result.current.annotations

    act(() =>
      result.current.updateSignature(0, 'inconnue', {
        x: 0.9,
        y: 0.9,
        w: 0.05,
        h: 0.05,
      }),
    )

    expect(result.current.annotations).toBe(before)
    expect(result.current.canUndo).toBe(true)

    // Une seule entrée d'historique (l'ajout) : l'undo vide donc la page.
    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('ignore une mise à jour de signature sur une page absente sans historiser', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addStroke(0, makeStroke('s1')))
    const before = result.current.annotations

    act(() =>
      result.current.updateSignature(3, 'sig-1', {
        x: 0.1,
        y: 0.1,
        w: 0.2,
        h: 0.2,
      }),
    )

    expect(result.current.annotations).toBe(before)
    expect(result.current.annotations[3]).toBeUndefined()
    expect(result.current.canUndo).toBe(true)

    // Une seule entrée d'historique (l'ajout), pas de no-op empilé.
    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('annule pas à pas et désactive canUndo au début de l’historique', () => {
    const { result } = renderHook(() => useAnnotations())
    const first = makeStroke('s1')
    const second = makeStroke('s2')

    act(() => result.current.addStroke(0, first))
    act(() => result.current.addStroke(0, second))
    expect(result.current.annotations[0].strokes).toHaveLength(2)

    act(() => result.current.undo())
    expect(result.current.annotations[0].strokes).toEqual([first])
    expect(result.current.canUndo).toBe(true)

    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)

    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('annule aussi une mise à jour de signature', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addSignature(0, makeSignature('sig-1')))
    act(() => result.current.updateSignature(0, 'sig-1', { x: 0.5, y: 0.6, w: 0.2, h: 0.1 }))

    act(() => result.current.undo())

    expect(result.current.annotations[0].signatures[0]).toMatchObject({
      x: 0.2,
      y: 0.2,
      w: 0.3,
      h: 0.1,
    })
  })

  it('plafonne l’historique à 30 entrées', () => {
    const { result } = renderHook(() => useAnnotations())

    act(() => {
      for (let i = 0; i < 35; i += 1) {
        result.current.addStroke(0, makeStroke(`s${i}`, i / 100))
      }
    })
    expect(result.current.annotations[0].strokes).toHaveLength(35)

    act(() => {
      for (let i = 0; i < 30; i += 1) {
        result.current.undo()
      }
    })

    expect(result.current.annotations[0].strokes).toHaveLength(5)
    expect(result.current.canUndo).toBe(false)
  })

  it('réinitialise tout, historique compris', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => {
      result.current.addStroke(0, makeStroke('s1'))
      result.current.addSignature(1, makeSignature('sig-1'))
    })

    act(() => result.current.reset())

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })

  it('ne mute pas les objets existants lors d’un ajout', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addStroke(0, makeStroke('s1')))

    const beforeAnnotations = result.current.annotations
    const beforePage = beforeAnnotations[0]
    const beforeStrokes = beforePage.strokes

    act(() => result.current.addStroke(0, makeStroke('s2')))

    expect(beforeAnnotations[0].strokes).toHaveLength(1)
    expect(beforePage.strokes).toBe(beforeStrokes)
    expect(result.current.annotations).not.toBe(beforeAnnotations)
    expect(result.current.annotations[0]).not.toBe(beforePage)
    expect(result.current.annotations[0].strokes).not.toBe(beforeStrokes)
    expect(result.current.annotations[0].strokes).toHaveLength(2)
  })
})

describe('useAnnotations — textes', () => {
  it('ajoute un texte sur la page demandée', () => {
    const { result } = renderHook(() => useAnnotations())
    const text = makeText('t1')

    act(() => result.current.addText(1, text))

    expect(result.current.annotations[1].texts).toEqual([text])
    expect(result.current.annotations[1].signatures).toEqual([])
    expect(result.current.annotations[1].strokes).toEqual([])
    expect(Object.keys(result.current.annotations)).toEqual(['1'])
    expect(result.current.canUndo).toBe(true)
  })

  it('met à jour le contenu et la position d’un texte sans muter l’original', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))

    const beforePage = result.current.annotations[0]
    const beforeText = beforePage.texts[0]

    act(() =>
      result.current.updateText(0, 't1', {
        text: 'Deux\nlignes',
        x: 0.5,
        y: 0.6,
        size: 20,
        color: '#dc2626',
      }),
    )

    expect(result.current.annotations[0].texts[0]).toMatchObject({
      id: 't1',
      text: 'Deux\nlignes',
      x: 0.5,
      y: 0.6,
      size: 20,
      color: '#dc2626',
    })
    expect(beforeText).toMatchObject({ text: 'Bonjour', x: 0.25, y: 0.25 })
    expect(result.current.annotations[0]).not.toBe(beforePage)
    expect(result.current.annotations[0].texts).not.toBe(beforePage.texts)
  })

  it('supprime un texte et retire la page devenue vide', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))

    act(() => result.current.removeText(0, 't1'))

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(true)
  })

  it('efface aussi les textes d’une page', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => {
      result.current.addStroke(0, makeStroke('s1'))
      result.current.addText(0, makeText('t1'))
    })

    act(() => result.current.clearPage(0))

    expect(result.current.annotations).toEqual({})
  })

  it('ignore les opérations sur un texte ou une page inconnus sans historiser', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))
    const before = result.current.annotations

    act(() => result.current.updateText(0, 'inconnu', { text: 'X' }))
    act(() => result.current.updateText(3, 't1', { text: 'X' }))
    act(() => result.current.removeText(0, 'inconnu'))
    act(() => result.current.removeText(3, 't1'))

    expect(result.current.annotations).toBe(before)

    // Une seule entrée d'historique : l'ajout initial.
    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('n’historise pas une mise à jour identique', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))
    const before = result.current.annotations

    act(() => result.current.updateText(0, 't1', { x: 0.25, y: 0.25 }))

    expect(result.current.annotations).toBe(before)

    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('annule une édition en une seule étape', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))

    act(() => result.current.updateText(0, 't1', { text: 'Modifié' }))
    act(() => result.current.updateText(0, 't1', { text: 'Modifié encore' }))

    act(() => result.current.undo())
    expect(result.current.annotations[0].texts[0].text).toBe('Modifié')

    act(() => result.current.undo())
    expect(result.current.annotations[0].texts[0].text).toBe('Bonjour')

    act(() => result.current.undo())
    expect(result.current.annotations).toEqual({})
  })

  it('réinitialise aussi les textes', () => {
    const { result } = renderHook(() => useAnnotations())
    act(() => result.current.addText(0, makeText('t1')))

    act(() => result.current.reset())

    expect(result.current.annotations).toEqual({})
    expect(result.current.canUndo).toBe(false)
  })
})
