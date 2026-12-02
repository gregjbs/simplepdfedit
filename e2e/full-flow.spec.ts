import { expect, test, type Page } from '@playwright/test'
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
  await page.getByTestId('pdf-input').setInputFiles(`${FIXTURES}/${file}`)
  await expect(page.getByTestId('pdf-page').first()).toBeVisible()
}

async function drawStroke(page: Page, pageIndex = 0) {
  const canvas = page.locator(
    `[data-testid="drawing-canvas"][data-page-index="${pageIndex}"]`,
  )
  await expect(canvas).toBeVisible()

  const box = await canvas.boundingBox()
  if (!box) throw new Error('Canvas de dessin introuvable')

  const startX = box.x + 120
  const startY = box.y + 160
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 80, startY + 50, { steps: 8 })
  await page.mouse.move(startX + 160, startY + 20, { steps: 8 })
  await page.mouse.up()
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

  const pageIndex = Number(
    await signature.evaluate(
      (element) =>
        element
          .closest('[data-testid="pdf-page"]')
          ?.getAttribute('data-page-index') ?? '0',
    ),
  )

  const box = await signature.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    box!.x + box!.width / 2 + 50,
    box!.y + box!.height / 2 + 30,
    { steps: 6 },
  )
  await page.mouse.up()

  const { bytes } = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)

  expect(imageXObjectCount(exported, pageIndex)).toBeGreaterThan(0)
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
