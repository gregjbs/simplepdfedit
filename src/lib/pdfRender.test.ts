import { describe, expect, it } from 'vitest'
import {
  MAX_DEVICE_PIXEL_RATIO,
  MAX_DISPLAY_WIDTH,
  MIN_DISPLAY_WIDTH,
  clampDevicePixelRatio,
  computePageLayout,
  friendlyPdfError,
  isPdfFile,
  normalizeDisplayWidth,
  normalizeRotation,
} from './pdfRender'
import type { Rotation } from '../types'

const A4 = { widthPt: 595.28, heightPt: 841.89 }

function page(rotation: Rotation) {
  return { ...A4, rotation }
}

describe('normalizeRotation', () => {
  it.each<[number, Rotation]>([
    [0, 0],
    [90, 90],
    [180, 180],
    [270, 270],
    [-90, 270],
    [450, 90],
    [360, 0],
    [-360, 0],
    [720, 0],
  ])('normalise %i° en %i°', (input, expected) => {
    expect(normalizeRotation(input)).toBe(expected)
  })

  it('ramène un angle non multiple de 90 au quadrant le plus proche', () => {
    expect(normalizeRotation(44)).toBe(0)
    expect(normalizeRotation(45)).toBe(90)
    expect(normalizeRotation(46)).toBe(90)
  })
})

describe('clampDevicePixelRatio', () => {
  it('plafonne le DPR à 2', () => {
    expect(clampDevicePixelRatio(3)).toBe(MAX_DEVICE_PIXEL_RATIO)
    expect(clampDevicePixelRatio(2)).toBe(2)
  })

  it('conserve un DPR fractionnaire supérieur à 1', () => {
    expect(clampDevicePixelRatio(1.5)).toBe(1.5)
  })

  it('retombe sur 1 pour une valeur absente ou invalide', () => {
    expect(clampDevicePixelRatio(undefined)).toBe(1)
    expect(clampDevicePixelRatio(Number.NaN)).toBe(1)
    expect(clampDevicePixelRatio(0)).toBe(1)
    expect(clampDevicePixelRatio(-2)).toBe(1)
  })
})

describe('normalizeDisplayWidth', () => {
  it('plafonne à 900 px', () => {
    expect(normalizeDisplayWidth(1200)).toBe(MAX_DISPLAY_WIDTH)
    expect(MAX_DISPLAY_WIDTH).toBe(900)
  })

  it('garantit une largeur minimale de 320 px', () => {
    expect(normalizeDisplayWidth(200)).toBe(MIN_DISPLAY_WIDTH)
    expect(MIN_DISPLAY_WIDTH).toBe(320)
  })

  it('conserve une largeur intermédiaire', () => {
    expect(normalizeDisplayWidth(640)).toBe(640)
  })

  it('retombe sur la largeur minimale pour une valeur invalide', () => {
    expect(normalizeDisplayWidth(0)).toBe(MIN_DISPLAY_WIDTH)
    expect(normalizeDisplayWidth(Number.NaN)).toBe(MIN_DISPLAY_WIDTH)
  })
})

describe('computePageLayout', () => {
  it('calcule une page A4 non pivotée à 900 px de large, avec un canvas en DPR 2', () => {
    const layout = computePageLayout(page(0), 1200, 2)

    expect(layout.cssWidth).toBe(900)
    expect(layout.cssHeight).toBeCloseTo(841.89 * (900 / 595.28), 5)
    expect(layout.scale).toBeCloseTo(900 / 595.28, 10)
    expect(layout.dpr).toBe(2)
    expect(layout.renderScale).toBeCloseTo((900 / 595.28) * 2, 10)
    expect(layout.canvasWidth).toBe(1800)
    expect(layout.canvasHeight).toBe(Math.round(layout.cssHeight * 2))
  })

  it('respecte un DPR intermédiaire', () => {
    const layout = computePageLayout(page(0), 600, 1.5)

    expect(layout.dpr).toBe(1.5)
    expect(layout.canvasWidth).toBe(900)
    expect(layout.canvasHeight).toBe(Math.round(layout.cssHeight * 1.5))
  })

  it('garantit une largeur CSS minimale de 320 px', () => {
    const layout = computePageLayout(page(0), 200, 2)

    expect(layout.cssWidth).toBe(320)
    expect(layout.canvasWidth).toBe(640)
  })

  it('affiche une page A4 /Rotate 90 en paysage', () => {
    const layout = computePageLayout(page(90), 900)

    expect(layout.cssWidth).toBe(900)
    expect(layout.cssWidth).toBeGreaterThan(layout.cssHeight)
    expect(layout.cssHeight).toBeCloseTo(595.28 * (900 / 841.89), 5)
    expect(layout.scale).toBeCloseTo(900 / 841.89, 10)
  })

  it('affiche une page A4 /Rotate 270 en paysage', () => {
    const layout = computePageLayout(page(270), 900)

    expect(layout.cssWidth).toBeGreaterThan(layout.cssHeight)
  })

  it('garde une page A4 /Rotate 180 en portrait', () => {
    const layout = computePageLayout(page(180), 900)

    expect(layout.cssWidth).toBeLessThan(layout.cssHeight)
  })

  it('refuse des dimensions de page invalides', () => {
    expect(() =>
      computePageLayout({ widthPt: 0, heightPt: 841.89, rotation: 0 }, 900),
    ).toThrow(/dimensions/i)
  })
})

describe('isPdfFile', () => {
  it('accepte un fichier avec une extension .pdf, quelle que soit la casse', () => {
    expect(isPdfFile({ name: 'document.pdf', type: '' })).toBe(true)
    expect(isPdfFile({ name: 'DOCUMENT.PDF', type: '' })).toBe(true)
  })

  it('accepte un fichier typé application/pdf sans extension', () => {
    expect(isPdfFile({ name: 'document', type: 'application/pdf' })).toBe(true)
  })

  it('refuse un fichier qui n’est pas un PDF', () => {
    expect(isPdfFile({ name: 'notes.txt', type: 'text/plain' })).toBe(false)
    expect(isPdfFile({ name: 'image.png', type: 'image/png' })).toBe(false)
    expect(isPdfFile({ name: '', type: '' })).toBe(false)
  })
})

describe('friendlyPdfError', () => {
  it('signale un PDF protégé par mot de passe', () => {
    const message = friendlyPdfError({
      name: 'PasswordException',
      message: 'No password given',
    })

    expect(message).toMatch(/protégé par mot de passe/i)
  })

  it('signale un PDF invalide', () => {
    const message = friendlyPdfError(
      new Error('Invalid PDF structure: missing header'),
    )

    expect(message).toMatch(/pas un PDF valide/i)
  })

  it('signale un fichier illisible sans exposer de détail technique', () => {
    const message = friendlyPdfError(new Error('boom'))

    expect(message).toMatch(/impossible de lire ce PDF/i)
    expect(message).not.toContain('boom')
  })
})
