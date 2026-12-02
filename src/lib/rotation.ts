import type { NormalizedRect, PdfPageInfo, Point } from '../types'

function unsupportedRotation(rotation: never): never {
  throw new Error(`Rotation de page non supportée : ${String(rotation)}`)
}

/**
 * Point normalisé en espace AFFICHÉ (origine haut-gauche) -> point PDF
 * (origine bas-gauche, unités = points PDF).
 *
 * `widthPt` / `heightPt` sont les dimensions NON pivotées de la page.
 */
export function displayPointToPdf(point: Point, page: PdfPageInfo): Point {
  const { x: u, y: v } = point
  const width = page.widthPt
  const height = page.heightPt

  switch (page.rotation) {
    case 0:
      return { x: u * width, y: (1 - v) * height }
    case 90:
      return { x: v * width, y: u * height }
    case 180:
      return { x: (1 - u) * width, y: (1 - v) * height }
    case 270:
      return { x: (1 - v) * width, y: (1 - u) * height }
    default:
      return unsupportedRotation(page.rotation)
  }
}

/**
 * Rectangle normalisé affiché -> rectangle axis-aligned PDF (x, y, width,
 * height). Les rotations étant des multiples de 90°, les quatre coins
 * suffisent à calculer la boîte englobante exacte.
 */
export function displayRectToPdfRect(
  rect: NormalizedRect,
  page: PdfPageInfo,
): { x: number; y: number; width: number; height: number } {
  const bottomLeft = displayPointToPdf({ x: rect.x, y: rect.y + rect.h }, page)
  const bottomRight = displayPointToPdf({ x: rect.x + rect.w, y: rect.y + rect.h }, page)
  const topLeft = displayPointToPdf({ x: rect.x, y: rect.y }, page)
  const topRight = displayPointToPdf({ x: rect.x + rect.w, y: rect.y }, page)

  const xs = [bottomLeft.x, bottomRight.x, topLeft.x, topRight.x]
  const ys = [bottomLeft.y, bottomRight.y, topLeft.y, topRight.y]
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)

  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  }
}

/**
 * Placement d'une image (signature) dans l'espace PDF, rotation comprise.
 *
 * On calcule les coins PDF du rectangle affiché, puis on en déduit l'ancre
 * bas-gauche locale de l'image et l'angle qui compense la rotation de page.
 * `pdf-lib` applique translate(x, y) puis rotate(rotationDeg) puis
 * scale(width, height) : (x, y) est le coin bas-gauche local de l'image.
 */
export function displayRectToImagePlacement(
  rect: NormalizedRect,
  page: PdfPageInfo,
): { x: number; y: number; width: number; height: number; rotationDeg: number } {
  const bottomLeft = displayPointToPdf({ x: rect.x, y: rect.y + rect.h }, page)
  const bottomRight = displayPointToPdf({ x: rect.x + rect.w, y: rect.y + rect.h }, page)
  const topLeft = displayPointToPdf({ x: rect.x, y: rect.y }, page)

  const edgeX = { x: bottomRight.x - bottomLeft.x, y: bottomRight.y - bottomLeft.y }
  const edgeY = { x: topLeft.x - bottomLeft.x, y: topLeft.y - bottomLeft.y }

  return {
    x: bottomLeft.x,
    y: bottomLeft.y,
    width: Math.hypot(edgeX.x, edgeX.y),
    height: Math.hypot(edgeY.x, edgeY.y),
    rotationDeg: (Math.atan2(edgeX.y, edgeX.x) * 180) / Math.PI,
  }
}
