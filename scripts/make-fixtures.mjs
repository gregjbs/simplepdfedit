/**
 * Génère les fixtures utilisées par les tests E2E :
 *   public/fixtures/3-pages.pdf    — PDF A4 de 3 pages
 *   public/fixtures/rotated.pdf    — PDF 2 pages dont une pivotée à 90°
 *   public/fixtures/signature.png  — image de signature avec transparence
 *
 * Aucune dépendance externe hormis pdf-lib.
 * Usage : npm run fixtures
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, '..', 'public', 'fixtures')
mkdirSync(outDir, { recursive: true })

/* -------------------------------------------------------------------------- */
/* Encodeur PNG minimal (RGBA, 8 bits)                                         */
/* -------------------------------------------------------------------------- */

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(width, height, pixelAt) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  let offset = 0
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0 // filtre « None »
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelAt(x, y)
      raw[offset++] = r
      raw[offset++] = g
      raw[offset++] = b
      raw[offset++] = a
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0 // compression
  ihdr[11] = 0 // filter
  ihdr[12] = 0 // interlace

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  let t = lengthSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

function makeSignaturePng() {
  const width = 480
  const height = 180
  const strokes = [
    { width: 12, points: [[40, 120], [95, 50], [155, 100], [215, 45], [285, 115], [345, 65], [410, 120]] },
    { width: 7, points: [[60, 142], [180, 136], [300, 145], [430, 132]] },
  ]

  return encodePng(width, height, (x, y) => {
    for (const stroke of strokes) {
      for (let i = 0; i < stroke.points.length - 1; i++) {
        const [ax, ay] = stroke.points[i]
        const [bx, by] = stroke.points[i + 1]
        if (distanceToSegment(x, y, ax, ay, bx, by) <= stroke.width / 2) {
          return [26, 35, 126, 255]
        }
      }
    }
    return [0, 0, 0, 0]
  })
}

/* -------------------------------------------------------------------------- */
/* PDF de test                                                                 */
/* -------------------------------------------------------------------------- */

async function makePdf(path, pageCount, { rotatePage } = {}) {
  const doc = await PDFDocument.create()
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const A4 = [595.28, 841.89]

  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage(A4)
    page.drawText(`Page ${i}`, {
      x: 56,
      y: 760,
      size: 32,
      font: bold,
      color: rgb(0.1, 0.12, 0.15),
    })
    page.drawText('SimpleTimPDF — document de test', {
      x: 56,
      y: 732,
      size: 12,
      font: regular,
      color: rgb(0.42, 0.45, 0.5),
    })
    page.drawRectangle({
      x: 56,
      y: 640,
      width: 483,
      height: 64,
      borderColor: rgb(0.85, 0.87, 0.9),
      borderWidth: 1,
    })
    page.drawText('Zone libre pour tester le crayon et la signature.', {
      x: 72,
      y: 668,
      size: 11,
      font: regular,
      color: rgb(0.55, 0.58, 0.62),
    })
    page.drawText(`Date : 2026 — Page ${i}/${pageCount}`, {
      x: 56,
      y: 40,
      size: 10,
      font: regular,
      color: rgb(0.6, 0.62, 0.66),
    })
  }

  if (rotatePage) {
    doc.getPage(rotatePage - 1).setRotation(degrees(90))
  }

  writeFileSync(path, await doc.save())
}

/* -------------------------------------------------------------------------- */

await makePdf(join(outDir, '3-pages.pdf'), 3)
await makePdf(join(outDir, 'rotated.pdf'), 2, { rotatePage: 1 })
writeFileSync(join(outDir, 'signature.png'), makeSignaturePng())

console.log(`Fixtures générées dans ${outDir}`)
