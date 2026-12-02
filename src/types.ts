/**
 * Modèle de données partagé de SimpleTimPDF.
 *
 * Toutes les géométries sont exprimées en coordonnées NORMALISÉES (0..1)
 * par page, avec l'origine en haut à gauche (comme l'écran). Cela rend les
 * annotations indépendantes du zoom et de la taille d'affichage.
 */

export type Point = { x: number; y: number }

/** Rectangle normalisé, origine en haut à gauche. */
export type NormalizedRect = { x: number; y: number; w: number; h: number }

export type Stroke = {
  id: string
  /** Couleur hexadécimale, ex. "#111111". */
  color: string
  /** Épaisseur en points PDF (1/72 pouce). */
  width: number
  /** Polyligne normalisée. */
  points: Point[]
}

export type Signature = {
  id: string
  /** Image PNG en data URL (transparence conservée). */
  dataUrl: string
  /** Coin haut-gauche normalisé. */
  x: number
  y: number
  /** Taille normalisée. */
  w: number
  h: number
}

export type TextAnnotation = {
  id: string
  /** Contenu multiligne, `\n` entre les lignes. */
  text: string
  /** Coin haut-gauche normalisé (affiché). */
  x: number
  y: number
  /** Taille en points PDF. */
  size: number
  /** Couleur hexadécimale. */
  color: string
}

export type PageAnnotations = {
  strokes: Stroke[]
  signatures: Signature[]
  texts: TextAnnotation[]
}

/** Clé = index de page (0-based). */
export type Annotations = Record<number, PageAnnotations>

export type Tool = 'pencil' | 'signature' | 'text'

export type Rotation = 0 | 90 | 180 | 270

/**
 * Métadonnées d'une page, telles que renvoyées par le moteur PDF.
 * `widthPt` / `heightPt` sont les dimensions NON pivotées (points PDF).
 * La rotation est celle de la page (`/Rotate`).
 */
export type PdfPageInfo = {
  index: number
  widthPt: number
  heightPt: number
  rotation: Rotation
}

export type PencilOptions = {
  color: string
  /** Épaisseur en points PDF. */
  width: number
}

export const PENCIL_COLORS = ['#111111', '#1d4ed8', '#dc2626'] as const

export const PENCIL_WIDTHS = [1, 2, 4] as const

export const DEFAULT_PENCIL: PencilOptions = {
  color: PENCIL_COLORS[0],
  width: PENCIL_WIDTHS[1],
}

export type TextOptions = {
  /** Taille en points PDF. */
  size: number
  color: string
}

export const TEXT_SIZES = [10, 14, 20] as const

export const DEFAULT_TEXT: TextOptions = {
  size: 14,
  color: PENCIL_COLORS[0],
}

export function emptyPage(): PageAnnotations {
  return { strokes: [], signatures: [], texts: [] }
}

export function getPageAnnotations(
  annotations: Annotations,
  pageIndex: number,
): PageAnnotations {
  return annotations[pageIndex] ?? emptyPage()
}
