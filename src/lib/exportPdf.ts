import {
  LineCapStyle,
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib'
import type { Color, PDFFont, PDFImage, PDFPage } from 'pdf-lib'
import type {
  Annotations,
  PdfPageInfo,
  Rotation,
  Signature,
  Stroke,
  TextAnnotation,
} from '../types'
import {
  displayPointToPdf,
  displayRectToImagePlacement,
} from './rotation'
import { sanitizeTextForPdf, splitTextLines } from './text'

/** Caractères interdits dans un nom de fichier (Windows). */
const DANGEROUS_FILENAME_CHARS = /[<>:"/\\|?*]/g

function sanitizeBaseName(base: string): string {
  // Remplace les caractères de contrôle (U+0000–U+001F et U+007F) sans
  // utiliser de regex de contrôle (règle de lint).
  const withoutControls = Array.from(base, (char) => {
    const code = char.charCodeAt(0)
    return code < 0x20 || code === 0x7f ? '_' : char
  }).join('')

  return withoutControls
    .replace(DANGEROUS_FILENAME_CHARS, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '')
}

/** Décode une data URL PNG en octets, sans dépendre du DOM. */
function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) {
    throw new Error('Signature invalide : data URL sans contenu')
  }

  const metadata = dataUrl.slice(0, comma)
  if (!metadata.toLowerCase().includes(';base64')) {
    throw new Error('Signature invalide : data URL non base64')
  }

  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

/** Convertit une couleur hexadécimale (#rgb ou #rrggbb) en couleur PDF. */
function parseColor(color: string): Color {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return rgb(0, 0, 0)

  const hex =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((char) => char + char)
          .join('')
      : match[1]

  const value = Number.parseInt(hex, 16)
  return rgb(
    ((value >> 16) & 0xff) / 255,
    ((value >> 8) & 0xff) / 255,
    (value & 0xff) / 255,
  )
}

/**
 * Construit un path SVG à partir des points du tracé.
 *
 * `drawSvgPath` inverse l'axe Y (scale(1, -1)) et est ancré en (0, H) :
 * un point PDF (X, Y) devient donc la coordonnée de path (X, H - Y).
 */
function strokeToSvgPath(stroke: Stroke, page: PdfPageInfo): string {
  return stroke.points
    .map((point, index) => {
      const pdfPoint = displayPointToPdf(point, page)
      const pathY = page.heightPt - pdfPoint.y
      return `${index === 0 ? 'M' : 'L'} ${pdfPoint.x} ${pathY}`
    })
    .join(' ')
}

function drawStroke(pdfPage: PDFPage, stroke: Stroke, page: PdfPageInfo): void {
  if (stroke.points.length === 0) return

  const color = parseColor(stroke.color)

  if (stroke.points.length === 1) {
    const center = displayPointToPdf(stroke.points[0], page)
    pdfPage.drawCircle({
      x: center.x,
      y: center.y,
      size: stroke.width / 2,
      color,
    })
    return
  }

  pdfPage.drawSvgPath(strokeToSvgPath(stroke, page), {
    x: 0,
    y: page.heightPt,
    borderColor: color,
    borderWidth: stroke.width,
    borderLineCap: LineCapStyle.Round,
  })
}

async function drawSignature(
  pdfDoc: PDFDocument,
  pdfPage: PDFPage,
  signature: Signature,
  page: PdfPageInfo,
  imageCache: Map<string, PDFImage>,
): Promise<void> {
  let image = imageCache.get(signature.dataUrl)
  if (!image) {
    image = await pdfDoc.embedPng(dataUrlToBytes(signature.dataUrl))
    imageCache.set(signature.dataUrl, image)
  }

  const placement = displayRectToImagePlacement(
    { x: signature.x, y: signature.y, w: signature.w, h: signature.h },
    page,
  )

  pdfPage.drawImage(image, {
    x: placement.x,
    y: placement.y,
    width: placement.width,
    height: placement.height,
    rotate: degrees(placement.rotationDeg),
  })
}

/**
 * Dimensions AFFICHÉES de la page en points PDF : largeur et hauteur sont
 * échangées pour les rotations d'un quart de tour.
 */
function displayedSize(page: PdfPageInfo): { widthPt: number; heightPt: number } {
  return page.rotation === 90 || page.rotation === 270
    ? { widthPt: page.heightPt, heightPt: page.widthPt }
    : { widthPt: page.widthPt, heightPt: page.heightPt }
}

/**
 * Grave un texte multiligne. Chaque ligne est ancrée à sa base, décalée de
 * `0,9 × taille` sous le coin haut-gauche puis de `1,2 × taille` par ligne.
 * L'angle compense la rotation de la page pour que le texte reste droit à
 * l'écran.
 */
function drawText(
  pdfPage: PDFPage,
  text: TextAnnotation,
  page: PdfPageInfo,
): void {
  const lines = splitTextLines(text.text)
  if (lines.length === 0) return

  const displayed = displayedSize(page)
  if (displayed.widthPt <= 0 || displayed.heightPt <= 0) return

  const color = parseColor(text.color)

  lines.forEach((rawLine, index) => {
    // Une ligne vide conserve son index (donc son interligne) mais n'est
    // pas dessinée.
    if (rawLine.trim().length === 0) return

    const line = sanitizeTextForPdf(rawLine)
    if (line.length === 0) return

    const displayX = text.x * displayed.widthPt
    const displayY =
      text.y * displayed.heightPt + (0.9 + index * 1.2) * text.size

    const u = displayX / displayed.widthPt
    const v = displayY / displayed.heightPt

    const anchor = displayPointToPdf({ x: u, y: v }, page)
    const p2 = displayPointToPdf({ x: u + 0.001, y: v }, page)
    const angle = Math.atan2(p2.y - anchor.y, p2.x - anchor.x)

    pdfPage.drawText(line, {
      x: anchor.x,
      y: anchor.y,
      size: text.size,
      color,
      rotate: degrees((angle * 180) / Math.PI),
    })
  })
}

function hasVisibleText(texts: TextAnnotation[]): boolean {
  return texts.some((text) =>
    splitTextLines(text.text).some((line) => line.trim().length > 0),
  )
}

/** Normalise un angle PDF quelconque vers le type `Rotation`. */
function normalizeRotation(angle: number): Rotation {
  const normalized = ((angle % 360) + 360) % 360
  switch (normalized) {
    case 90:
      return 90
    case 180:
      return 180
    case 270:
      return 270
    default:
      return 0
  }
}

/** Retrouve les métadonnées d'une page ; reconstruit un repli si absentes. */
function resolvePageInfo(
  pages: PdfPageInfo[],
  index: number,
  pdfPage: PDFPage,
): PdfPageInfo {
  const known = pages.find((page) => page.index === index)
  if (known) return known

  const { width, height } = pdfPage.getSize()
  return {
    index,
    widthPt: width,
    heightPt: height,
    rotation: normalizeRotation(pdfPage.getRotation().angle),
  }
}

/**
 * Grave les annotations dans le PDF original et renvoie les nouveaux octets.
 *
 * Les signatures sont dessinées avant les tracés (elles restent dessous),
 * chaque page est transformée depuis l'espace affiché vers l'espace PDF en
 * tenant compte de sa rotation. Les pages sans annotation ne sont pas touchées.
 */
export async function exportPdf(
  original: Uint8Array,
  pages: PdfPageInfo[],
  annotations: Annotations,
): Promise<Uint8Array> {
  // Copie défensive indépendante du type d'entrée (Uint8Array ou Buffer) :
  // `Buffer.prototype.slice` renvoie une vue partagée, pas une copie.
  const pdfDoc = await PDFDocument.load(new Uint8Array(original))
  const pdfPages = pdfDoc.getPages()
  const imageCache = new Map<string, PDFImage>()
  let font: PDFFont | null = null

  for (const [key, pageAnnotations] of Object.entries(annotations)) {
    const index = Number(key)
    if (!Number.isInteger(index) || index < 0 || index >= pdfPages.length) {
      continue
    }

    const { signatures, strokes, texts } = pageAnnotations
    if (signatures.length === 0 && strokes.length === 0 && texts.length === 0) {
      continue
    }

    const pdfPage = pdfPages[index]
    const page = resolvePageInfo(pages, index, pdfPage)

    for (const signature of signatures) {
      await drawSignature(pdfDoc, pdfPage, signature, page, imageCache)
    }
    for (const stroke of strokes) {
      drawStroke(pdfPage, stroke, page)
    }

    if (hasVisibleText(texts)) {
      font ??= await pdfDoc.embedFont(StandardFonts.Helvetica)
      // Une seule police par page : `drawText` réutilise la police par défaut.
      pdfPage.setFont(font)
      for (const text of texts) {
        drawText(pdfPage, text, page)
      }
    }
  }

  return pdfDoc.save()
}

/**
 * `<base sans extension>-modifie.pdf`, avec une base nettoyée.
 * Une base vide retombe sur « document ».
 */
export function buildFileName(originalName: string): string {
  const normalizedPath = originalName.replace(/\\/g, '/')
  const fileName = normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1)
  const dotIndex = fileName.lastIndexOf('.')
  const withoutExtension = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName

  const cleaned = sanitizeBaseName(withoutExtension)

  return `${cleaned || 'document'}-modifie.pdf`
}
