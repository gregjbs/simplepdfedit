/// <reference types="node" />
import { Buffer } from 'node:buffer'
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
  decodePDFRawStream,
  degrees,
  rgb,
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type {
  Annotations,
  PageAnnotations,
  PdfPageInfo,
  Point,
  Rotation,
} from '../types'
import { buildFileName, exportPdf } from './exportPdf'

const PAGE_W = 595.28
const PAGE_H = 841.89
const SMALL_W = 200
const SMALL_H = 100

/** Rectangle de référence de la spécification, en normalisé affiché. */
const REF_RECT = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }

/**
 * PNG 1×1 valide, embarqué en dur pour que le test ne dépende ni du DOM ni
 * d'un fichier externe.
 */
const SIGNATURE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number }
type PathPoint = Point & { op: 'm' | 'l' | 'c' }

function buildPages(): PdfPageInfo[] {
  return [
    { index: 0, widthPt: PAGE_W, heightPt: PAGE_H, rotation: 0 },
    { index: 1, widthPt: PAGE_W, heightPt: PAGE_H, rotation: 90 },
  ]
}

/** PDF A4 de 2 pages, la seconde pivotée à 90°. */
async function buildOriginal(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.addPage([PAGE_W, PAGE_H])
  const rotated = doc.addPage([PAGE_W, PAGE_H])
  rotated.setRotation(degrees(90))
  return doc.save()
}

function singlePage(
  rotation: Rotation,
  width = SMALL_W,
  height = SMALL_H,
): PdfPageInfo[] {
  return [{ index: 0, widthPt: width, heightPt: height, rotation }]
}

/** PDF d'une page 200 × 100 avec la rotation demandée. */
async function buildSinglePageOriginal(
  rotation: Rotation,
  width = SMALL_W,
  height = SMALL_H,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([width, height])
  page.setRotation(degrees(rotation))
  return doc.save()
}

function strokeOnly(
  points: Point[],
  color = '#111111',
  width = 2,
): Annotations {
  return {
    0: {
      signatures: [],
      strokes: [{ id: 'stroke', color, width, points }],
      texts: [],
    },
  }
}

function signatureOnly(rect = REF_RECT): Annotations {
  return {
    0: {
      signatures: [{ id: 'sig', dataUrl: SIGNATURE_PNG, ...rect }],
      strokes: [],
      texts: [],
    },
  }
}

/** Empreinte déterministe (FNV-1a 32 bits) pour vérifier la non-mutation. */
function fingerprint(bytes: Uint8Array): string {
  let hash = 2166136261
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i]
    hash = Math.imul(hash, 16777619)
  }
  return `${bytes.length}:${(hash >>> 0).toString(16)}`
}

/**
 * Concatène et décompresse les flux de contenu d'une page rechargée depuis
 * les octets exportés (pas de DOM, uniquement pdf-lib).
 */
function readContent(doc: PDFDocument, index: number): string {
  const contents = doc.getPage(index).node.Contents()
  if (!contents) return ''

  const refs = contents instanceof PDFArray ? contents.asArray() : [contents]
  const decoder = new TextDecoder()
  let text = ''

  for (const ref of refs) {
    const stream = doc.context.lookup(ref)
    if (stream instanceof PDFRawStream) {
      text += decoder.decode(decodePDFRawStream(stream).decode())
    } else if (stream instanceof PDFStream) {
      text += decoder.decode(stream.getContents())
    }
  }

  return text
}

/** Références des XObjects déclarés dans les ressources d'une page. */
function xObjectRefs(doc: PDFDocument, index: number): string[] {
  const resources = doc.getPage(index).node.Resources()
  if (!resources) return []
  const xObjects = resources.lookup(PDFName.of('XObject'))
  if (!(xObjects instanceof PDFDict)) return []
  return xObjects.values().map((value) => value.toString())
}

/** Nombre d'XObjects présents dans les ressources de la page. */
function imageXObjectCount(doc: PDFDocument, index: number): number {
  return xObjectRefs(doc, index).length
}

function contentLines(content: string): string[] {
  return content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

/** Extrait les opérateurs de tracé (`m`, `l`, `c`) du flux de contenu. */
function readPathPoints(content: string): PathPoint[] {
  const points: PathPoint[] = []

  for (const line of contentLines(content)) {
    const tokens = line.split(/\s+/)
    const op = tokens[tokens.length - 1]

    if ((op === 'm' || op === 'l') && tokens.length === 3) {
      points.push({ op, x: Number(tokens[0]), y: Number(tokens[1]) })
    } else if (op === 'c' && tokens.length === 7) {
      // Courbe de Bézier : trois couples de coordonnées (2 contrôles + fin).
      for (let index = 0; index < 6; index += 2) {
        points.push({
          op: 'c',
          x: Number(tokens[index]),
          y: Number(tokens[index + 1]),
        })
      }
    }
  }

  return points
}

function parseMatrix(line: string): Matrix | null {
  const tokens = line.split(/\s+/)
  if (tokens.length !== 7 || tokens[6] !== 'cm') return null

  const values = tokens.slice(0, 6).map(Number)
  if (values.some((value) => !Number.isFinite(value))) return null

  const [a, b, c, d, e, f] = values
  return { a, b, c, d, e, f }
}

/** Composition `left × right` (points en vecteurs colonnes). */
function multiplyMatrices(left: Matrix, right: Matrix): Matrix {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  }
}

function applyMatrix(matrix: Matrix, point: Point): Point {
  return {
    x: matrix.a * point.x + matrix.c * point.y + matrix.e,
    y: matrix.b * point.x + matrix.d * point.y + matrix.f,
  }
}

/**
 * Matrice résultante de chaque bloc `q ... /Image Do ... Q` : composition,
 * dans l'ordre du flux, des opérateurs `cm` rencontrés avant le `Do`.
 */
function readImageMatrices(content: string): Matrix[] {
  const lines = contentLines(content)
  const matrices: Matrix[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!/^\/\S+ Do$/.test(line)) continue

    const parts: Matrix[] = []
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (lines[cursor] === 'q') break
      const matrix = parseMatrix(lines[cursor])
      if (matrix) parts.push(matrix)
    }

    let composite: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    for (let cursor = parts.length - 1; cursor >= 0; cursor -= 1) {
      composite = multiplyMatrices(composite, parts[cursor])
    }
    matrices.push(composite)
  }

  return matrices
}

/** Coins PDF de l'image, obtenus en appliquant la matrice au carré unité. */
function matrixCorners(matrix: Matrix): Point[] {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ].map((point) => applyMatrix(matrix, point))
}

const sampleAnnotations: Annotations = {
  0: {
    signatures: [
      {
        id: 'sig-1',
        dataUrl: SIGNATURE_PNG,
        ...REF_RECT,
      },
    ],
    strokes: [
      {
        id: 'stroke-1',
        color: '#1d4ed8',
        width: 2,
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.3, y: 0.2 },
          { x: 0.5, y: 0.15 },
        ],
      },
    ],
    texts: [],
  },
}

describe('exportPdf', () => {
  it('aplatit signature et tracé, préserve pages et rotation, sans muter l’entrée', async () => {
    const original = await buildOriginal()
    const snapshot = original.slice()
    const before = fingerprint(original)

    const exported = await exportPdf(original, buildPages(), sampleAnnotations)

    expect(exported.length).toBeGreaterThan(0)
    expect(original).toEqual(snapshot)
    expect(fingerprint(original)).toBe(before)

    const reloaded = await PDFDocument.load(exported)
    expect(reloaded.getPageCount()).toBe(2)
    expect(reloaded.getPage(0).getRotation().angle).toBe(0)
    expect(reloaded.getPage(1).getRotation().angle).toBe(90)

    const content = readContent(reloaded, 0)
    expect(content.length).toBeGreaterThan(0)
    expect(content).toContain('Do')
    expect(content).toContain(' m')
    expect(content).toContain(' l')
    expect(content).toContain('S')
    expect(imageXObjectCount(reloaded, 0)).toBe(1)
    // Ordre d'empilement : la signature (Do) précède le tracé (couleur RG).
    expect(content.indexOf('Do')).toBeLessThan(content.indexOf(' RG'))

    // Page sans annotation : intacte.
    expect(readContent(reloaded, 1)).toBe('')
    expect(imageXObjectCount(reloaded, 1)).toBe(0)
  })

  it('gère une page pivotée annotée et ignore les pages sans clé', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      1: {
        signatures: [],
        texts: [],
        strokes: [
          {
            id: 'stroke-rotated',
            color: '#dc2626',
            width: 4,
            points: [
              { x: 0.2, y: 0.2 },
              { x: 0.6, y: 0.5 },
            ],
          },
        ],
      },
    }

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)

    expect(reloaded.getPageCount()).toBe(2)
    expect(reloaded.getPage(1).getRotation().angle).toBe(90)
    expect(readContent(reloaded, 0)).toBe('')
    expect(imageXObjectCount(reloaded, 0)).toBe(0)

    const content = readContent(reloaded, 1)
    expect(content.length).toBeGreaterThan(0)
    expect(content).toContain(' m')
    expect(content).toContain(' l')
    expect(content).toContain('S')
  })

  it('est un no-op avec des annotations vides', async () => {
    const original = await buildOriginal()
    const exported = await exportPdf(original, buildPages(), {})
    const reloaded = await PDFDocument.load(exported)

    expect(reloaded.getPageCount()).toBe(2)
    expect(reloaded.getPage(1).getRotation().angle).toBe(90)
    expect(readContent(reloaded, 0)).toBe('')
    expect(readContent(reloaded, 1)).toBe('')
    expect(imageXObjectCount(reloaded, 0)).toBe(0)
    expect(imageXObjectCount(reloaded, 1)).toBe(0)
  })

  it('dessine un tracé à un seul point comme un disque plein 4 × 4', async () => {
    const original = await buildSinglePageOriginal(0)
    const annotations: Annotations = {
      0: {
        signatures: [],
        texts: [],
        strokes: [
          {
            id: 'dot',
            color: '#111111',
            width: 4,
            points: [{ x: 0.5, y: 0.5 }],
          },
        ],
      },
    }

    const exported = await exportPdf(original, singlePage(0), annotations)
    const reloaded = await PDFDocument.load(exported)
    const content = readContent(reloaded, 0)
    const points = readPathPoints(content)

    expect(points.length).toBeGreaterThan(0)

    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)

    expect(maxX - minX).toBeCloseTo(4, 6)
    expect(maxY - minY).toBeCloseTo(4, 6)
    // R0, point (0.5, 0.5) sur 200 × 100 -> centre path (100, 50).
    expect((minX + maxX) / 2).toBeCloseTo(100, 6)
    expect((minY + maxY) / 2).toBeCloseTo(50, 6)

    // Remplissage seul : aucun opérateur de contour (`S`).
    expect(content).toMatch(/^\s*f\s*$/m)
    expect(content).not.toMatch(/^\s*S\s*$/m)
    expect(imageXObjectCount(reloaded, 0)).toBe(0)
  })

  it('utilise le noir pour une couleur invalide', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [],
        texts: [],
        strokes: [
          {
            id: 'bad-color',
            color: 'rouge-fluo',
            width: 2,
            points: [
              { x: 0.1, y: 0.1 },
              { x: 0.2, y: 0.2 },
            ],
          },
        ],
      },
    }

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)
    const content = readContent(reloaded, 0)

    expect(content).toContain('0 0 0 RG')
  })

  it('accepte une couleur hexadécimale courte', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [],
        texts: [],
        strokes: [
          {
            id: 'short-color',
            color: '#00f',
            width: 1,
            points: [
              { x: 0.1, y: 0.1 },
              { x: 0.2, y: 0.2 },
            ],
          },
        ],
      },
    }

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)

    expect(readContent(reloaded, 0)).toContain('0 0 1 RG')
  })
})

describe('coordonnées exactes du contenu exporté', () => {
  const STROKE_POINTS: Point[] = [
    { x: 0.125, y: 0.125 },
    { x: 0.375, y: 0.25 },
    { x: 0.625, y: 0.5 },
  ]

  /**
   * Coordonnées de path attendues (X, H - Y) après transformation PDF.
   * Formules : R0 (uW, (1-v)H) ; R90 (vW, uH) ; R180 ((1-u)W, vH) ;
   * R270 ((1-v)W, (1-u)H).
   */
  const EXPECTED_PATH: Record<Rotation, Point[]> = {
    0: [
      { x: 25, y: 12.5 },
      { x: 75, y: 25 },
      { x: 125, y: 50 },
    ],
    90: [
      { x: 25, y: 87.5 },
      { x: 50, y: 62.5 },
      { x: 100, y: 37.5 },
    ],
    180: [
      { x: 175, y: 87.5 },
      { x: 125, y: 75 },
      { x: 75, y: 50 },
    ],
    270: [
      { x: 175, y: 12.5 },
      { x: 150, y: 37.5 },
      { x: 100, y: 62.5 },
    ],
  }

  /** Coins PDF (BL, BR, TL, TR) de l'image du carré unité. */
  const EXPECTED_IMAGE_CORNERS: Record<Rotation, Point[]> = {
    0: [
      { x: 50, y: 25 },
      { x: 150, y: 25 },
      { x: 50, y: 75 },
      { x: 150, y: 75 },
    ],
    90: [
      { x: 150, y: 25 },
      { x: 150, y: 75 },
      { x: 50, y: 25 },
      { x: 50, y: 75 },
    ],
    180: [
      { x: 150, y: 75 },
      { x: 50, y: 75 },
      { x: 150, y: 25 },
      { x: 50, y: 25 },
    ],
    270: [
      { x: 50, y: 75 },
      { x: 50, y: 25 },
      { x: 150, y: 75 },
      { x: 150, y: 25 },
    ],
  }

  it.each([0, 90, 180, 270] as Rotation[])(
    'assortit les coordonnées exactes du tracé (R%i)',
    async (rotation) => {
      const original = await buildSinglePageOriginal(rotation)
      const exported = await exportPdf(
        original,
        singlePage(rotation),
        strokeOnly(STROKE_POINTS),
      )
      const reloaded = await PDFDocument.load(exported)
      const content = readContent(reloaded, 0)
      const points = readPathPoints(content)

      expect(points.map((point) => point.op)).toEqual(['m', 'l', 'l'])

      EXPECTED_PATH[rotation].forEach((expected, index) => {
        expect(points[index].x).toBeCloseTo(expected.x, 6)
        expect(points[index].y).toBeCloseTo(expected.y, 6)
      })

      // Un tracé multi-points ne doit jamais être rempli.
      expect(content).not.toMatch(/^\s*f\s*$/m)
    },
  )

  it.each([0, 90, 180, 270] as Rotation[])(
    'assortit la matrice et les 4 coins de la signature (R%i)',
    async (rotation) => {
      const original = await buildSinglePageOriginal(rotation)
      const exported = await exportPdf(
        original,
        singlePage(rotation),
        signatureOnly(),
      )
      const reloaded = await PDFDocument.load(exported)
      const matrices = readImageMatrices(readContent(reloaded, 0))

      expect(matrices).toHaveLength(1)
      expect(imageXObjectCount(reloaded, 0)).toBe(1)

      const corners = matrixCorners(matrices[0])
      EXPECTED_IMAGE_CORNERS[rotation].forEach((expected, index) => {
        expect(corners[index].x).toBeCloseTo(expected.x, 6)
        expect(corners[index].y).toBeCloseTo(expected.y, 6)
      })
    },
  )
})

describe('cache des images', () => {
  it('embarque une seule image pour deux signatures partageant la dataUrl', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [
          { id: 'sig-a', dataUrl: SIGNATURE_PNG, x: 0.1, y: 0.1, w: 0.2, h: 0.1 },
        ],
        strokes: [],
        texts: [],
      },
      1: {
        signatures: [
          { id: 'sig-b', dataUrl: SIGNATURE_PNG, x: 0.2, y: 0.2, w: 0.2, h: 0.1 },
        ],
        strokes: [],
        texts: [],
      },
    }

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)

    const references = [
      ...xObjectRefs(reloaded, 0),
      ...xObjectRefs(reloaded, 1),
    ]

    expect(references).toHaveLength(2)
    // Même référence d'objet image des deux côtés : un seul embed réel.
    expect(new Set(references).size).toBe(1)
  })
})

describe('cas limites', () => {
  it.each<[string, string]>([
    ['sans virgule', 'pas-une-data-url'],
    ['non base64', 'data:image/png,abc'],
    ['PNG corrompu', 'data:image/png;base64,bm90IGEgcG5n'],
  ])('rejette une dataUrl invalide (%s)', async (_label, dataUrl) => {
    const original = await buildSinglePageOriginal(0)
    const annotations: Annotations = {
      0: {
        signatures: [
          { id: 'bad', dataUrl, x: 0.1, y: 0.1, w: 0.2, h: 0.1 },
        ],
        strokes: [],
        texts: [],
      },
    }

    await expect(
      exportPdf(original, singlePage(0), annotations),
    ).rejects.toThrow()
  })

  it('reconstruit les métadonnées absentes depuis le PDF (fallback R180)', async () => {
    const original = await buildSinglePageOriginal(180)
    const exported = await exportPdf(
      original,
      [],
      strokeOnly([
        { x: 0.25, y: 0.25 },
        { x: 0.5, y: 0.5 },
      ]),
    )
    const reloaded = await PDFDocument.load(exported)
    const points = readPathPoints(readContent(reloaded, 0))

    expect(points.map((point) => point.op)).toEqual(['m', 'l'])
    // R180 : (0.25,0.25) -> PDF (150,25), path Y = H - Y = 75.
    expect(points[0].x).toBeCloseTo(150, 6)
    expect(points[0].y).toBeCloseTo(75, 6)
    // R180 : (0.5,0.5) -> PDF (100,50), path Y = H - Y = 50.
    expect(points[1].x).toBeCloseTo(100, 6)
    expect(points[1].y).toBeCloseTo(50, 6)
  })

  it('ignore les clés hors plage ou non entières', async () => {
    const original = await buildSinglePageOriginal(0)
    const pageAnnotations: PageAnnotations = {
      signatures: [],
      texts: [],
      strokes: [
        {
          id: 'ignored',
          color: '#111111',
          width: 2,
          points: [
            { x: 0.1, y: 0.1 },
            { x: 0.2, y: 0.2 },
          ],
        },
      ],
    }
    const annotations = {
      '1': pageAnnotations,
      '-1': pageAnnotations,
      '1.5': pageAnnotations,
      abc: pageAnnotations,
    } as unknown as Annotations

    const exported = await exportPdf(original, singlePage(0), annotations)
    const reloaded = await PDFDocument.load(exported)

    expect(readContent(reloaded, 0)).toBe('')
    expect(imageXObjectCount(reloaded, 0)).toBe(0)
  })

  it('préserve le contenu original de la page', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([SMALL_W, SMALL_H])
    page.drawRectangle({
      x: 10,
      y: 10,
      width: 50,
      height: 30,
      color: rgb(1, 0, 0),
    })
    const original = await doc.save()

    const exported = await exportPdf(
      original,
      singlePage(0),
      strokeOnly([
        { x: 0.125, y: 0.125 },
        { x: 0.375, y: 0.25 },
      ]),
    )
    const reloaded = await PDFDocument.load(exported)
    const content = readContent(reloaded, 0)

    // Opérateurs du rectangle original toujours présents.
    expect(content).toContain('1 0 0 rg')
    expect(content).toContain('50 30 l')
    expect(content).toMatch(/^\s*f\s*$/m)
    // Et le nouveau tracé est bien ajouté.
    expect(content).toMatch(/^\s*S\s*$/m)
  })

  it('accepte une entrée Buffer sans la muter', async () => {
    const original = await buildOriginal()
    const buffer = Buffer.from(original)
    const snapshot = Buffer.from(buffer)

    const exported = await exportPdf(buffer, buildPages(), sampleAnnotations)

    expect(buffer.equals(snapshot)).toBe(true)
    expect(exported.length).toBeGreaterThan(0)

    const reloaded = await PDFDocument.load(exported)
    expect(reloaded.getPageCount()).toBe(2)
    expect(reloaded.getPage(1).getRotation().angle).toBe(90)
  })
})

describe('textes exportés', () => {
  type TextPlacement = {
    text: string
    x: number
    y: number
    size: number
    angle: number
    color: { r: number; g: number; b: number }
  }

  function textOnly(
    texts: Array<{
      text: string
      x?: number
      y?: number
      size?: number
      color?: string
    }>,
  ): Annotations {
    return {
      0: {
        signatures: [],
        strokes: [],
        texts: texts.map((entry, index) => ({
          id: `text-${index}`,
          text: entry.text,
          x: entry.x ?? 0.25,
          y: entry.y ?? 0.25,
          size: entry.size ?? 14,
          color: entry.color ?? '#111111',
        })),
      },
    }
  }

  function decodeWinAnsi(hex: string): string {
    const bytes = new Uint8Array(
      (hex.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)),
    )
    return new TextDecoder('windows-1252').decode(bytes)
  }

  /** Extrait chaque bloc BT…ET du flux (texte, position, taille, rotation). */
  function readTextPlacements(content: string): TextPlacement[] {
    const placements: TextPlacement[] = []
    const blocks = content.match(/BT[\s\S]*?ET/g) ?? []

    for (const block of blocks) {
      const matrix = /([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/.exec(
        block,
      )
      const font = /\/\S+ ([-\d.]+) Tf/.exec(block)
      const fill = /([-\d.]+) ([-\d.]+) ([-\d.]+) rg/.exec(block)
      const hex = /<([0-9a-fA-F]*)> Tj/.exec(block)
      if (!matrix || !font || !fill || !hex) continue

      const [a, b] = [Number(matrix[1]), Number(matrix[2])]
      placements.push({
        text: decodeWinAnsi(hex[1]),
        x: Number(matrix[5]),
        y: Number(matrix[6]),
        size: Number(font[1]),
        angle: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
        color: {
          r: Number(fill[1]),
          g: Number(fill[2]),
          b: Number(fill[3]),
        },
      })
    }

    return placements
  }

  function fontCount(doc: PDFDocument, index: number): number {
    const resources = doc.getPage(index).node.Resources()
    const fonts = resources?.lookup(PDFName.of('Font'))
    if (!(fonts instanceof PDFDict)) return 0
    return fonts.keys().length
  }

  it.each([0, 90, 180, 270] as Rotation[])(
    'grave le texte, la police et la couleur (R%i)',
    async (rotation) => {
      const original = await buildSinglePageOriginal(rotation)
      const exported = await exportPdf(
        original,
        singlePage(rotation),
        textOnly([{ text: 'Bonjour', color: '#1d4ed8' }]),
      )
      const reloaded = await PDFDocument.load(exported)
      const content = readContent(reloaded, 0)
      const placements = readTextPlacements(content)

      expect(placements).toHaveLength(1)
      expect(placements[0].text).toBe('Bonjour')
      expect(placements[0].size).toBe(14)
      expect(placements[0].angle).toBeCloseTo(rotation, 4)
      expect(placements[0].color.b).toBeCloseTo(216 / 255, 6)
      expect(fontCount(reloaded, 0)).toBe(1)
      expect(content).toContain('/Helvetica')
      expect(readContent(reloaded, 0)).toContain('Tj')
    },
  )

  it('ancre la première ligne à 0,9 taille sous le coin haut-gauche (R0)', async () => {
    const original = await buildSinglePageOriginal(0)
    const exported = await exportPdf(
      original,
      singlePage(0),
      textOnly([{ text: 'Bonjour' }]),
    )
    const reloaded = await PDFDocument.load(exported)
    const [placement] = readTextPlacements(readContent(reloaded, 0))

    // x = 0,25 × 200 = 50 ; y = (0,25 × 100 + 0,9 × 14) = 37,6 affiché,
    // soit 100 − 37,6 = 62,4 en coordonnées PDF.
    expect(placement.x).toBeCloseTo(50, 6)
    expect(placement.y).toBeCloseTo(62.4, 6)
  })

  it('assortit les ancres des quatre rotations', async () => {
    const expected: Record<Rotation, { x: number; y: number; angle: number }> = {
      0: { x: 50, y: 62.4, angle: 0 },
      90: { x: 62.6, y: 25, angle: 90 },
      180: { x: 150, y: 37.6, angle: 180 },
      270: { x: 137.4, y: 75, angle: 270 },
    }

    for (const rotation of [0, 90, 180, 270] as Rotation[]) {
      const original = await buildSinglePageOriginal(rotation)
      const exported = await exportPdf(
        original,
        singlePage(rotation),
        textOnly([{ text: 'Bonjour' }]),
      )
      const reloaded = await PDFDocument.load(exported)
      const [placement] = readTextPlacements(readContent(reloaded, 0))

      expect(placement.x).toBeCloseTo(expected[rotation].x, 6)
      expect(placement.y).toBeCloseTo(expected[rotation].y, 6)
      expect(placement.angle).toBeCloseTo(expected[rotation].angle, 4)
    }
  })

  it('conserve l’espacement des lignes vides', async () => {
    const original = await buildSinglePageOriginal(0)
    const exported = await exportPdf(
      original,
      singlePage(0),
      textOnly([
        { text: 'Première ligne\n\nDeuxième ligne', y: 0.2, size: 20 },
      ]),
    )
    const reloaded = await PDFDocument.load(exported)
    const placements = readTextPlacements(readContent(reloaded, 0))

    expect(placements.map((placement) => placement.text)).toEqual([
      'Première ligne',
      'Deuxième ligne',
    ])
    expect(placements[0].size).toBe(20)
    // Ligne vide conservée : deux interlignes de 1,2 × 20 = 48 points.
    expect(placements[0].y - placements[1].y).toBeCloseTo(48, 6)
    expect(fontCount(reloaded, 0)).toBe(1)
  })

  it('conserve le saut vertical d’une ligne vide entre deux lignes', async () => {
    const original = await buildSinglePageOriginal(0)
    const exported = await exportPdf(
      original,
      singlePage(0),
      textOnly([{ text: 'Ligne 1\n\nLigne 3', y: 0.2, size: 14 }]),
    )
    const reloaded = await PDFDocument.load(exported)
    const placements = readTextPlacements(readContent(reloaded, 0))

    expect(placements.map((placement) => placement.text)).toEqual([
      'Ligne 1',
      'Ligne 3',
    ])
    // 2 × 1,2 × 14 = 33,6 points entre la première et la troisième ligne.
    expect(placements[0].y - placements[1].y).toBeCloseTo(33.6, 6)
  })

  it('sanitise les caractères non encodables en WinAnsi', async () => {
    const original = await buildSinglePageOriginal(0)
    const exported = await exportPdf(
      original,
      singlePage(0),
      textOnly([{ text: 'Salut 😀 你好' }]),
    )
    const reloaded = await PDFDocument.load(exported)
    const [placement] = readTextPlacements(readContent(reloaded, 0))

    expect(placement.text).toBe('Salut ? ??')
  })

  it('ignore un texte vide ou composé d’espaces', async () => {
    const original = await buildSinglePageOriginal(0)
    const exported = await exportPdf(
      original,
      singlePage(0),
      textOnly([{ text: '' }, { text: '   \n  ' }]),
    )
    const reloaded = await PDFDocument.load(exported)

    expect(readContent(reloaded, 0)).toBe('')
    expect(fontCount(reloaded, 0)).toBe(0)
  })

  it('dessine les textes après les tracés et les signatures', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [
          { id: 'sig', dataUrl: SIGNATURE_PNG, ...REF_RECT },
        ],
        strokes: [
          {
            id: 'stroke',
            color: '#111111',
            width: 2,
            points: [
              { x: 0.1, y: 0.1 },
              { x: 0.2, y: 0.2 },
            ],
          },
        ],
        texts: [
          { id: 'text', text: 'Après', x: 0.3, y: 0.3, size: 14, color: '#111111' },
        ],
      },
    }

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)
    const content = readContent(reloaded, 0)

    expect(content.indexOf('Do')).toBeGreaterThanOrEqual(0)
    expect(content.indexOf('Do')).toBeLessThan(content.indexOf(' Tj'))
    expect(content.indexOf(' m')).toBeLessThan(content.indexOf(' Tj'))
  })

  it('n’altère pas les annotations d’entrée', async () => {
    const original = await buildSinglePageOriginal(0)
    const annotations = textOnly([{ text: 'Bonjour' }])
    const snapshot = JSON.parse(JSON.stringify(annotations))

    await exportPdf(original, singlePage(0), annotations)

    expect(annotations).toEqual(snapshot)
  })
})

describe('buildFileName', () => {
  it('ajoute le suffixe et conserve un nom simple', () => {
    expect(buildFileName('facture.pdf')).toBe('facture-modifie.pdf')
    expect(buildFileName('rapport')).toBe('rapport-modifie.pdf')
  })

  it('ne garde que le nom de base des chemins', () => {
    expect(buildFileName('/tmp/documents/facture.pdf')).toBe('facture-modifie.pdf')
    expect(buildFileName('C:\\Users\\greg\\scan.final.PDF')).toBe('scan.final-modifie.pdf')
    expect(buildFileName('a/b/c')).toBe('c-modifie.pdf')
  })

  it('remplace les caractères dangereux', () => {
    expect(buildFileName('facture<2026>?.pdf')).toBe('facture_2026__-modifie.pdf')
  })

  it('retombe sur « document » pour une base vide', () => {
    expect(buildFileName('')).toBe('document-modifie.pdf')
    expect(buildFileName('/tmp/')).toBe('document-modifie.pdf')
    expect(buildFileName('   .pdf')).toBe('document-modifie.pdf')
    expect(buildFileName('   ')).toBe('document-modifie.pdf')
  })
})
