import { describe, expect, it } from 'vitest'
import {
  clamp01,
  denormalizePoint,
  normalizePoint,
  normalizedRectToPdfRect,
  normalizedToPdfPoint,
  strokeWidthToPx,
} from './coords'

describe('clamp01', () => {
  it('borne les valeurs hors limites', () => {
    expect(clamp01(-2)).toBe(0)
    expect(clamp01(2)).toBe(1)
    expect(clamp01(0.42)).toBe(0.42)
  })

  it('retourne 0 pour NaN', () => {
    expect(clamp01(Number.NaN)).toBe(0)
  })
})

describe('normalizePoint', () => {
  it('convertit un pixel affiché en coordonnée normalisée', () => {
    expect(normalizePoint({ x: 100, y: 50 }, { width: 400, height: 200 })).toEqual({
      x: 0.25,
      y: 0.25,
    })
  })

  it('borne les points en dehors de la page', () => {
    expect(normalizePoint({ x: -10, y: 900 }, { width: 400, height: 200 })).toEqual({
      x: 0,
      y: 1,
    })
  })

  it('refuse une taille nulle', () => {
    expect(() => normalizePoint({ x: 0, y: 0 }, { width: 0, height: 10 })).toThrow()
  })
})

describe('denormalizePoint', () => {
  it('est l’inverse de normalizePoint', () => {
    const size = { width: 300, height: 150 }
    expect(denormalizePoint({ x: 0.5, y: 0.2 }, size)).toEqual({ x: 150, y: 30 })
  })
})

describe('normalizedToPdfPoint', () => {
  it('inverse l’axe Y (origine PDF en bas à gauche)', () => {
    const page = { width: 200, height: 100 }
    expect(normalizedToPdfPoint({ x: 0, y: 0 }, page)).toEqual({ x: 0, y: 100 })
    expect(normalizedToPdfPoint({ x: 1, y: 1 }, page)).toEqual({ x: 200, y: 0 })
    expect(normalizedToPdfPoint({ x: 0.5, y: 0.5 }, page)).toEqual({ x: 100, y: 50 })
  })
})

describe('normalizedRectToPdfRect', () => {
  it('place le rectangle depuis le bas de la page', () => {
    const page = { width: 100, height: 200 }
    expect(normalizedRectToPdfRect({ x: 0.1, y: 0.1, w: 0.2, h: 0.5 }, page)).toEqual({
      x: 10,
      y: 80,
      width: 20,
      height: 100,
    })
  })
})

describe('strokeWidthToPx', () => {
  it('met à l’échelle l’épaisseur selon la largeur affichée', () => {
    expect(strokeWidthToPx(2, 1000, 500)).toBe(1)
    expect(strokeWidthToPx(2, 0, 500)).toBe(0)
  })
})
