import type { NormalizedRect, Point } from '../types'

export type Size = { width: number; height: number }

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/**
 * Convertit un point en pixels affichés vers l'espace normalisé (0..1).
 * Le point est borné aux limites de la page.
 */
export function normalizePoint(point: Point, size: Size): Point {
  if (size.width <= 0 || size.height <= 0) {
    throw new Error('normalizePoint: size must be strictly positive')
  }
  return {
    x: clamp01(point.x / size.width),
    y: clamp01(point.y / size.height),
  }
}

/** Convertit un point normalisé vers des pixels affichés. */
export function denormalizePoint(point: Point, size: Size): Point {
  return { x: point.x * size.width, y: point.y * size.height }
}

/**
 * Convertit un point normalisé (origine haut-gauche) vers l'espace PDF
 * (origine bas-gauche, unité = point PDF).
 */
export function normalizedToPdfPoint(point: Point, page: Size): Point {
  return {
    x: point.x * page.width,
    y: (1 - point.y) * page.height,
  }
}

/**
 * Convertit un rectangle normalisé (origine haut-gauche) vers un rectangle
 * PDF (origine bas-gauche).
 */
export function normalizedRectToPdfRect(
  rect: NormalizedRect,
  page: Size,
): { x: number; y: number; width: number; height: number } {
  return {
    x: rect.x * page.width,
    y: (1 - rect.y - rect.h) * page.height,
    width: rect.w * page.width,
    height: rect.h * page.height,
  }
}

/**
 * Convertit une épaisseur exprimée en points PDF vers des pixels affichés,
 * d'après la largeur de rendu de la page.
 */
export function strokeWidthToPx(
  widthPt: number,
  pageWidthPt: number,
  displayWidthPx: number,
): number {
  if (pageWidthPt <= 0) return 0
  return widthPt * (displayWidthPx / pageWidthPt)
}
