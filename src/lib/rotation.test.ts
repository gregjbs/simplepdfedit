import { describe, expect, it } from 'vitest'
import type { PdfPageInfo, Rotation } from '../types'
import {
  displayPointToPdf,
  displayRectToImagePlacement,
  displayRectToPdfRect,
} from './rotation'

/** Page de test : 200 × 100 points, dimensions NON pivotées. */
function page(rotation: Rotation): PdfPageInfo {
  return { index: 0, widthPt: 200, heightPt: 100, rotation }
}

describe('displayPointToPdf', () => {
  it('convertit (0.25, 0.25) pour les 4 rotations', () => {
    const point = { x: 0.25, y: 0.25 }

    expect(displayPointToPdf(point, page(0))).toEqual({ x: 50, y: 75 })
    expect(displayPointToPdf(point, page(90))).toEqual({ x: 50, y: 25 })
    expect(displayPointToPdf(point, page(180))).toEqual({ x: 150, y: 75 })
    // Formule R270 : x = (1-v)*W = 150, y = (1-u)*H = 75.
    expect(displayPointToPdf(point, page(270))).toEqual({ x: 150, y: 75 })
  })

  it('convertit les coins de la page pour chaque rotation', () => {
    // Origine affichée = coin haut-gauche.
    const topLeft = { x: 0, y: 0 }

    expect(displayPointToPdf(topLeft, page(0))).toEqual({ x: 0, y: 100 })
    expect(displayPointToPdf(topLeft, page(90))).toEqual({ x: 0, y: 0 })
    expect(displayPointToPdf(topLeft, page(180))).toEqual({ x: 200, y: 100 })
    expect(displayPointToPdf(topLeft, page(270))).toEqual({ x: 200, y: 100 })
  })
})

/** Rectangle aux fractions binaires exactes, pour des assertions sans arrondi. */
const RECT = { x: 0.125, y: 0.125, w: 0.375, h: 0.25 }

describe('displayRectToPdfRect', () => {
  it('renvoie un rectangle axis-aligned en PDF (rotation 0)', () => {
    expect(displayRectToPdfRect(RECT, page(0))).toEqual({
      x: 25,
      y: 62.5,
      width: 75,
      height: 25,
    })
  })

  it('pivote le rectangle affiché (rotation 90)', () => {
    expect(displayRectToPdfRect(RECT, page(90))).toEqual({
      x: 25,
      y: 12.5,
      width: 50,
      height: 37.5,
    })
  })

  it('pivote le rectangle affiché (rotation 180)', () => {
    expect(displayRectToPdfRect(RECT, page(180))).toEqual({
      x: 100,
      y: 62.5,
      width: 75,
      height: 25,
    })
  })

  it('pivote le rectangle affiché (rotation 270)', () => {
    expect(displayRectToPdfRect(RECT, page(270))).toEqual({
      x: 125,
      y: 50,
      width: 50,
      height: 37.5,
    })
  })
})

describe('displayRectToImagePlacement', () => {
  it('place une image non pivotée', () => {
    expect(displayRectToImagePlacement(RECT, page(0))).toEqual({
      x: 25,
      y: 62.5,
      width: 75,
      height: 25,
      rotationDeg: 0,
    })
  })

  it('contre-tourne l’image de 90° (vecteur de référence)', () => {
    const placement = displayRectToImagePlacement(
      { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
      page(90),
    )

    expect(placement.x).toBe(150)
    expect(placement.y).toBe(25)
    expect(placement.width).toBe(50)
    expect(placement.height).toBe(100)
    expect(placement.rotationDeg).toBeCloseTo(90, 10)
  })

  it('contre-tourne l’image de 90° (rectangle asymétrique)', () => {
    expect(displayRectToImagePlacement(RECT, page(90))).toEqual({
      x: 75,
      y: 12.5,
      width: 37.5,
      height: 50,
      rotationDeg: 90,
    })
  })

  it('contre-tourne l’image de 180°', () => {
    expect(displayRectToImagePlacement(RECT, page(180))).toEqual({
      x: 175,
      y: 62.5,
      width: 75,
      height: 25,
      rotationDeg: 180,
    })
  })

  it('contre-tourne l’image de 270°', () => {
    const placement = displayRectToImagePlacement(RECT, page(270))

    expect(placement.x).toBe(125)
    expect(placement.y).toBe(87.5)
    expect(placement.width).toBe(37.5)
    expect(placement.height).toBe(50)
    expect(placement.rotationDeg).toBeCloseTo(-90, 10)
  })
})
