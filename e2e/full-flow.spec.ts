import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import {
  imageXObjectCount,
  pageContent,
  strokeOperatorCount,
} from './helpers/pdf'

const FIXTURES = 'public/fixtures'

async function openPdf(page: Page, file: string) {
  await page.goto('/')
  // Attendre que l'application soit réellement montée avant le choix du
  // fichier : un rechargement à froid de Vite annulerait la sélection.
  await expect(page.getByTestId('empty-state')).toBeVisible()
  await page.getByTestId('pdf-input').setInputFiles(`${FIXTURES}/${file}`)
  await expect(page.getByTestId('pdf-page').first()).toBeVisible()
}

async function drawStroke(page: Page, pageIndex = 0, yOffset = 160) {
  const canvas = page.locator(
    `[data-testid="drawing-canvas"][data-page-index="${pageIndex}"]`,
  )
  await expect(canvas).toBeVisible()

  const box = await canvas.boundingBox()
  if (!box) throw new Error('Canvas de dessin introuvable')

  const startX = box.x + 120
  const startY = box.y + yOffset
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 80, startY + 50, { steps: 8 })
  await page.mouse.move(startX + 160, startY + 20, { steps: 8 })
  await page.mouse.up()
}

async function signatureAspect(signature: Locator) {
  return signature.evaluate((element) => {
    const image = element as HTMLImageElement
    const rect = image.getBoundingClientRect()
    return {
      displayed: rect.width / rect.height,
      natural: image.naturalWidth / image.naturalHeight,
    }
  })
}

async function exportPdfBytes(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger' }).click(),
  ])

  expect(download.suggestedFilename()).toMatch(/-modifie\.pdf$/)
  const path = await download.path()
  expect(path).not.toBeNull()

  const bytes = await readFile(path!)
  return {
    bytes: new Uint8Array(bytes),
    suggestedFilename: download.suggestedFilename(),
  }
}

async function originalDoc(file: string) {
  return PDFDocument.load(await readFile(`${FIXTURES}/${file}`))
}

test('annonce le document chargé', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await expect(page.getByTestId('ready-status')).toContainText(
    'Document chargé, 3 pages',
  )
})

test('un fichier invalide ne détruit ni le document ni les annotations', async ({
  page,
}) => {
  await openPdf(page, '3-pages.pdf')
  await drawStroke(page)

  await page.getByTestId('pdf-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('ceci n’est pas un PDF'),
  })

  await expect(page.getByRole('alert')).toContainText(/pas un PDF/i)
  await expect(page.getByTestId('pdf-page')).toHaveCount(3)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')

  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)) + 1,
  )
})

test('un PDF corrompu ne détruit ni le document ni les annotations', async ({
  page,
}) => {
  await openPdf(page, '3-pages.pdf')
  await drawStroke(page)

  await page.getByTestId('pdf-input').setInputFiles({
    name: 'broken.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nce fichier est corrompu'),
  })

  await expect(page.getByRole('alert')).toContainText(/pas un PDF valide/i)
  await expect(page.getByTestId('pdf-page')).toHaveCount(3)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')

  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)) + 1,
  )
})

test('dessine un trait bleu et le grave dans le PDF exporté', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await page.getByRole('button', { name: 'Couleur bleue' }).click()
  await drawStroke(page)
  await expect(page.getByRole('button', { name: 'Annuler' })).toBeEnabled()

  const { bytes, suggestedFilename } = await exportPdfBytes(page)
  expect(suggestedFilename).toBe('3-pages-modifie.pdf')

  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')

  expect(exported.getPageCount()).toBe(3)
  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)) + 1,
  )
  // Composante bleue de #1d4ed8 (216/255).
  expect(pageContent(exported, 0)).toMatch(/0\.847/)
})

test('insère une signature, la déplace et l’exporte en image', async ({
  page,
}) => {
  await openPdf(page, '3-pages.pdf')

  await page
    .getByTestId('signature-input')
    .setInputFiles(`${FIXTURES}/signature.png`)

  const signature = page.getByTestId('signature')
  await expect(signature).toHaveCount(1)
  await expect(signature).toBeVisible()

  // Le ratio affiché doit être celui de l'image source (page A4 non carrée).
  const aspect = await signatureAspect(signature)
  expect(Math.abs(aspect.displayed - aspect.natural)).toBeLessThan(0.05)

  const pageIndex = Number(
    await signature.evaluate(
      (element) =>
        element
          .closest('[data-testid="pdf-page"]')
          ?.getAttribute('data-page-index') ?? '0',
    ),
  )

  await signature.scrollIntoViewIfNeeded()
  const before = await signature.boundingBox()
  expect(before).not.toBeNull()
  await page.mouse.move(
    before!.x + before!.width / 2,
    before!.y + before!.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    before!.x + before!.width / 2 + 50,
    before!.y + before!.height / 2 + 30,
    { steps: 6 },
  )
  await page.mouse.up()

  const after = await signature.boundingBox()
  expect(after!.x).toBeGreaterThan(before!.x)
  expect(after!.y).toBeGreaterThan(before!.y)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)

  expect(imageXObjectCount(exported, pageIndex)).toBeGreaterThan(0)
})

test('redimensionne puis supprime une signature', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await page
    .getByTestId('signature-input')
    .setInputFiles(`${FIXTURES}/signature.png`)

  const signature = page.getByTestId('signature')
  await expect(signature).toHaveCount(1)

  await signature.scrollIntoViewIfNeeded()
  const before = await signature.boundingBox()
  expect(before).not.toBeNull()

  const handle = page.getByTestId('signature-resize')
  await expect(handle).toBeVisible()
  await handle.scrollIntoViewIfNeeded()
  const handleBox = await handle.boundingBox()
  expect(handleBox).not.toBeNull()

  await page.mouse.move(
    handleBox!.x + handleBox!.width / 2,
    handleBox!.y + handleBox!.height / 2,
  )
  await page.mouse.down()
  await page.mouse.move(
    handleBox!.x + handleBox!.width / 2 + 60,
    handleBox!.y + handleBox!.height / 2 + 25,
    { steps: 6 },
  )
  await page.mouse.up()

  const after = await signature.boundingBox()
  expect(after!.width).toBeGreaterThan(before!.width)

  await page.getByTestId('signature-remove').click()
  await expect(signature).toHaveCount(0)
})

test('insère une signature non déformée sur une page pivotée', async ({
  page,
}) => {
  await openPdf(page, 'rotated.pdf')

  await page
    .getByTestId('signature-input')
    .setInputFiles(`${FIXTURES}/signature.png`)

  const signature = page.getByTestId('signature')
  await expect(signature).toHaveCount(1)

  const aspect = await signatureAspect(signature)
  expect(Math.abs(aspect.displayed - aspect.natural)).toBeLessThan(0.05)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)

  expect(exported.getPage(0).getRotation().angle).toBe(90)
  expect(imageXObjectCount(exported, 0)).toBeGreaterThan(0)
})

test('applique les couleurs et les épaisseurs choisies', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await page.getByRole('button', { name: 'Couleur rouge' }).click()
  await page.getByRole('button', { name: 'Épaisseur 4' }).click()
  await drawStroke(page, 0, 160)

  await page.getByRole('button', { name: 'Couleur bleue' }).click()
  await page.getByRole('button', { name: 'Épaisseur 1' }).click()
  await drawStroke(page, 0, 320)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')
  const content = pageContent(exported, 0)

  expect(strokeOperatorCount(content)).toBe(
    strokeOperatorCount(pageContent(original, 0)) + 2,
  )
  // #dc2626 (rouge) et #1d4ed8 (bleu).
  expect(content).toMatch(/0\.862/)
  expect(content).toMatch(/0\.847/)
})

test('reste utilisable sur un écran mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPdf(page, '3-pages.pdf')

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
  await expect(
    page.getByRole('button', { name: 'Télécharger' }),
  ).toBeVisible()
})

test('annuler retire le trait avant l’export', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await drawStroke(page)
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByRole('button', { name: 'Annuler' })).toBeDisabled()

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')

  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)),
  )
})

test('effacer la page supprime les annotations', async ({ page }) => {
  await openPdf(page, '3-pages.pdf')

  await drawStroke(page)
  await page.getByRole('button', { name: 'Effacer la page' }).click()

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('3-pages.pdf')

  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)),
  )
})

test('exporte une page pivotée à 90° sans perdre la rotation', async ({
  page,
}) => {
  await openPdf(page, 'rotated.pdf')

  const firstPage = page.getByTestId('pdf-page').first()
  const box = await firstPage.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(box!.height)

  await drawStroke(page, 0)

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const original = await originalDoc('rotated.pdf')

  expect(exported.getPageCount()).toBe(2)
  expect(exported.getPage(0).getRotation().angle).toBe(90)
  expect(strokeOperatorCount(pageContent(exported, 0))).toBe(
    strokeOperatorCount(pageContent(original, 0)) + 1,
  )
})
