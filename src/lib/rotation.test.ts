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
    expect(displayPointToPdf(point, page(180))).toEqual({ x: 150, y: 25 })
    expect(displayPointToPdf(point, page(270))).toEqual({ x: 150, y: 75 })
  })

  it('convertit le coin affiché haut-gauche (0, 0)', () => {
    const corner = { x: 0, y: 0 }

    expect(displayPointToPdf(corner, page(0))).toEqual({ x: 0, y: 100 })
    expect(displayPointToPdf(corner, page(90))).toEqual({ x: 0, y: 0 })
    expect(displayPointToPdf(corner, page(180))).toEqual({ x: 200, y: 0 })
    expect(displayPointToPdf(corner, page(270))).toEqual({ x: 200, y: 100 })
  })

  it('convertit le coin affiché haut-droit (1, 0)', () => {
    const corner = { x: 1, y: 0 }

    expect(displayPointToPdf(corner, page(0))).toEqual({ x: 200, y: 100 })
    expect(displayPointToPdf(corner, page(90))).toEqual({ x: 0, y: 100 })
    expect(displayPointToPdf(corner, page(180))).toEqual({ x: 0, y: 0 })
    expect(displayPointToPdf(corner, page(270))).toEqual({ x: 200, y: 0 })
  })

  it('convertit le coin affiché bas-gauche (0, 1)', () => {
    const corner = { x: 0, y: 1 }

    expect(displayPointToPdf(corner, page(0))).toEqual({ x: 0, y: 0 })
    expect(displayPointToPdf(corner, page(90))).toEqual({ x: 200, y: 0 })
    expect(displayPointToPdf(corner, page(180))).toEqual({ x: 200, y: 100 })
    expect(displayPointToPdf(corner, page(270))).toEqual({ x: 0, y: 100 })
  })

  it('convertit le coin affiché bas-droit (1, 1)', () => {
    const corner = { x: 1, y: 1 }

    expect(displayPointToPdf(corner, page(0))).toEqual({ x: 200, y: 0 })
    expect(displayPointToPdf(corner, page(90))).toEqual({ x: 200, y: 100 })
    expect(displayPointToPdf(corner, page(180))).toEqual({ x: 0, y: 100 })
    expect(displayPointToPdf(corner, page(270))).toEqual({ x: 0, y: 0 })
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
      y: 12.5,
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
  /** Rectangle de référence de la spécification. */
  const REF_RECT = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }

  it('place une image non pivotée', () => {
    const placement = displayRectToImagePlacement(REF_RECT, page(0))

    expect(placement).toMatchObject({ x: 50, y: 25, width: 100, height: 50 })
    expect(placement.rotationDeg).toBeCloseTo(0, 10)
  })

  it('contre-tourne l’image de 90°', () => {
    const placement = displayRectToImagePlacement(REF_RECT, page(90))

    expect(placement).toMatchObject({ x: 150, y: 25, width: 50, height: 100 })
    expect(placement.rotationDeg).toBeCloseTo(90, 10)
  })

  it('contre-tourne l’image de 180°', () => {
    const placement = displayRectToImagePlacement(REF_RECT, page(180))

    // R180 : x = (1-u)W, y = vH. BL affiché (0.25, 0.75) -> PDF (150, 75).
    expect(placement).toMatchObject({ x: 150, y: 75, width: 100, height: 50 })
    expect(placement.rotationDeg).toBeCloseTo(180, 10)
  })

  it('contre-tourne l’image de 180° (rectangle asymétrique)', () => {
    expect(displayRectToImagePlacement(RECT, page(180))).toEqual({
      x: 175,
      y: 37.5,
      width: 75,
      height: 25,
      rotationDeg: 180,
    })
  })

  it('contre-tourne l’image de 270°', () => {
    const placement = displayRectToImagePlacement(REF_RECT, page(270))

    expect(placement).toMatchObject({ x: 50, y: 75, width: 50, height: 100 })
    expect(placement.rotationDeg).toBeCloseTo(-90, 10)
  })

  it('gère un rectangle asymétrique (rotation 90)', () => {
    expect(displayRectToImagePlacement(RECT, page(90))).toEqual({
      x: 75,
      y: 12.5,
      width: 37.5,
      height: 50,
      rotationDeg: 90,
    })
  })
})
