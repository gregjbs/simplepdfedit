import type { PdfPageInfo, Rotation } from '../types'

/** Largeur CSS minimale d'une page affichée. */
export const MIN_DISPLAY_WIDTH = 320
/** Largeur CSS maximale d'une page affichée. */
export const MAX_DISPLAY_WIDTH = 900
/** Plafond du devicePixelRatio pour limiter le coût de rendu. */
export const MAX_DEVICE_PIXEL_RATIO = 2

export const NOT_PDF_ERROR =
  'Ce fichier n’est pas un PDF. Choisissez un fichier avec l’extension .pdf.'

type PdfPageSize = Pick<PdfPageInfo, 'widthPt' | 'heightPt' | 'rotation'>

export type PageLayout = {
  /** Largeur CSS de la page affichée (px). */
  cssWidth: number
  /** Hauteur CSS de la page affichée (px). */
  cssHeight: number
  /** Échelle du viewport en px CSS par point PDF (rotation comprise). */
  scale: number
  /** DPR retenu (borné entre 1 et 2). */
  dpr: number
  /** Échelle à passer à `getViewport` : inclut le DPR. */
  renderScale: number
  /** Largeur du backing store du canvas (px physiques). */
  canvasWidth: number
  /** Hauteur du backing store du canvas (px physiques). */
  canvasHeight: number
}

/**
 * Normalise l'angle `/Rotate` d'une page en l'une des quatre rotations
 * supportées. Les valeurs hors spec (non multiples de 90) sont ramenées au
 * quadrant le plus proche plutôt que de faire échouer le rendu.
 */
export function normalizeRotation(angle: number): Rotation {
  if (!Number.isFinite(angle)) return 0

  const normalized = ((angle % 360) + 360) % 360
  if (
    normalized === 0 ||
    normalized === 90 ||
    normalized === 180 ||
    normalized === 270
  ) {
    return normalized
  }

  const snapped = (((Math.round(normalized / 90) * 90) % 360) + 360) % 360
  return snapped as Rotation
}

/** Borne le DPR entre 1 et 2, avec 1 comme valeur de repli. */
export function clampDevicePixelRatio(dpr: number | undefined): number {
  if (dpr === undefined || !Number.isFinite(dpr) || dpr <= 0) return 1
  return Math.min(MAX_DEVICE_PIXEL_RATIO, Math.max(1, dpr))
}

/** Largeur d'affichage : plafonnée à 900 px, avec un plancher de 320 px. */
export function normalizeDisplayWidth(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return MIN_DISPLAY_WIDTH
  return Math.min(MAX_DISPLAY_WIDTH, Math.max(MIN_DISPLAY_WIDTH, width))
}

/** Vrai si le fichier est un PDF (extension `.pdf` ou type MIME PDF). */
export function isPdfFile(file: { name: string; type?: string }): boolean {
  return (
    file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf'
  )
}

/**
 * Calcule la taille CSS de la page et celle du backing store du canvas.
 *
 * La largeur CSS correspond à la largeur AFFICHÉE (rotation comprise), afin
 * qu'une page A4 `/Rotate 90` soit bien en paysage. L'échelle du viewport est
 * donc calculée sur la dimension pivotée.
 */
export function computePageLayout(
  page: PdfPageSize,
  availableWidth: number,
  devicePixelRatio?: number,
): PageLayout {
  if (
    !Number.isFinite(page.widthPt) ||
    !Number.isFinite(page.heightPt) ||
    page.widthPt <= 0 ||
    page.heightPt <= 0
  ) {
    throw new Error('computePageLayout: dimensions de page invalides')
  }

  const cssWidth = normalizeDisplayWidth(availableWidth)
  const dpr = clampDevicePixelRatio(devicePixelRatio)
  const isQuarterTurn = page.rotation === 90 || page.rotation === 270
  const displayedWidthPt = isQuarterTurn ? page.heightPt : page.widthPt
  const displayedHeightPt = isQuarterTurn ? page.widthPt : page.heightPt

  const scale = cssWidth / displayedWidthPt
  const cssHeight = displayedHeightPt * scale

  return {
    cssWidth,
    cssHeight,
    scale,
    dpr,
    renderScale: scale * dpr,
    canvasWidth: Math.max(1, Math.round(cssWidth * dpr)),
    canvasHeight: Math.max(1, Math.round(cssHeight * dpr)),
  }
}

/** Transforme une erreur pdf.js en message compréhensible par l'utilisateur. */
export function friendlyPdfError(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name?: unknown }).name ?? '')
      : ''
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : typeof error === 'string'
        ? error
        : ''

  if (name === 'PasswordException' || /password/i.test(message)) {
    return 'Ce PDF est protégé par mot de passe et ne peut pas être ouvert.'
  }

  if (
    name === 'InvalidPDFException' ||
    /invalid\s*pdf|invalidpdf/i.test(message)
  ) {
    return 'Ce fichier n’est pas un PDF valide.'
  }

  if (name === 'AbortException' || /abort/i.test(message)) {
    return 'Le chargement du PDF a été interrompu.'
  }

  return 'Impossible de lire ce PDF : le fichier est peut-être corrompu.'
}
