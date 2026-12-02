import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

/**
 * Outils de relecture d'un PDF exporté, utilisés par les tests E2E.
 * Permet de vérifier que les annotations sont réellement gravées, sans
 * comparaison de pixels.
 */

type DecodedStream = {
  decode?: () => Uint8Array
  bytes?: Uint8Array
}

function decodeStream(stream: PDFRawStream): string {
  const decoded = decodePDFRawStream(stream) as unknown as DecodedStream
  const bytes =
    typeof decoded.decode === 'function' ? decoded.decode() : decoded.bytes
  return bytes ? new TextDecoder('latin1').decode(bytes) : ''
}

/** Concatène le contenu décodé des flux d'une page. */
export function pageContent(doc: PDFDocument, pageIndex: number): string {
  const page = doc.getPage(pageIndex)
  const contents = page.node.Contents()
  const refs: PDFRef[] = []

  if (contents instanceof PDFArray) {
    for (let index = 0; index < contents.size(); index += 1) {
      const entry = contents.get(index)
      if (entry instanceof PDFRef) refs.push(entry)
    }
  } else if (contents instanceof PDFRef) {
    refs.push(contents)
  }

  return refs
    .map((ref) => {
      const object = doc.context.lookup(ref)
      return object instanceof PDFRawStream ? decodeStream(object) : ''
    })
    .join('\n')
}

/** Nombre d'opérateurs PDF de tracé (`S`). */
export function strokeOperatorCount(content: string): number {
  return (content.match(/(?:^|\s)S(?:\s|$)/g) ?? []).length
}

/** Nombre d'objets image référencés dans les ressources de la page. */
export function imageXObjectCount(doc: PDFDocument, pageIndex: number): number {
  const resources = doc.getPage(pageIndex).node.Resources()
  const xObjects = resources?.lookup(PDFName.of('XObject'))
  if (!(xObjects instanceof PDFDict)) return 0
  return xObjects.keys().length
}

/** Nombre de commandes de texte (`Tj`/`TJ`) dans le contenu décodé. */
export function textOperatorCount(content: string): number {
  return (content.match(/(?:^|\s)(?:Tj|TJ)(?:\s|$)/g) ?? []).length
}

export type ExtractedText = {
  str: string
  /** Matrice de texte [a, b, c, d, e, f]. */
  transform: number[]
}

/**
 * Extrait le texte d'une page avec pdf.js, en mémoire et sans worker.
 * Sert aux E2E pour vérifier le contenu réellement lisible du PDF exporté.
 */
export async function extractPageText(
  bytes: Uint8Array,
  pageIndex: number,
): Promise<ExtractedText[]> {
  const task = getDocument({
    data: bytes,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  })
  const doc = await task.promise

  try {
    const page = await doc.getPage(pageIndex + 1)
    const content = await page.getTextContent()
    return content.items
      .filter(
        (item): item is typeof item & { str: string; transform: number[] } =>
          'str' in item && typeof item.str === 'string',
      )
      .map((item) => ({ str: item.str, transform: item.transform }))
  } finally {
    await task.destroy()
  }
}
