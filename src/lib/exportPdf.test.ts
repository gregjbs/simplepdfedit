import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
  decodePDFRawStream,
  degrees,
} from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { Annotations, PdfPageInfo } from '../types'
import { buildFileName, exportPdf } from './exportPdf'

const PAGE_W = 595.28
const PAGE_H = 841.89

/**
 * PNG 1×1 valide, embarqué en dur pour que le test ne dépende ni du DOM ni
 * d'un fichier externe.
 */
const SIGNATURE_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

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

/** Nombre d'XObjects présents dans les ressources de la page. */
function imageXObjectCount(doc: PDFDocument, index: number): number {
  const resources = doc.getPage(index).node.Resources()
  if (!resources) return 0
  const xObjects = resources.lookup(PDFName.of('XObject'))
  return xObjects instanceof PDFDict ? xObjects.keys().length : 0
}

const sampleAnnotations: Annotations = {
  0: {
    signatures: [
      {
        id: 'sig-1',
        dataUrl: SIGNATURE_PNG,
        x: 0.2,
        y: 0.2,
        w: 0.25,
        h: 0.1,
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

  it('dessine un tracé à un seul point comme un disque plein', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [],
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

    const exported = await exportPdf(original, buildPages(), annotations)
    const reloaded = await PDFDocument.load(exported)
    const content = readContent(reloaded, 0)

    expect(content.length).toBeGreaterThan(0)
    // Remplissage seul : aucun opérateur de contour (`S`).
    expect(content).toMatch(/\bf\b/)
    expect(content).not.toMatch(/(^|\s)S(\s|$)/)
    expect(imageXObjectCount(reloaded, 0)).toBe(0)
  })

  it('utilise le noir pour une couleur invalide', async () => {
    const original = await buildOriginal()
    const annotations: Annotations = {
      0: {
        signatures: [],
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
