import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import {
  extractPageText,
  pageContent,
  textOperatorCount,
} from './helpers/pdf'

const FIXTURES = 'public/fixtures'

async function openPdf(page: Page, file = '3-pages.pdf') {
  await page.goto('/')
  await expect(page.getByTestId('empty-state')).toBeVisible()
  await page.getByTestId('pdf-input').setInputFiles(`${FIXTURES}/${file}`)
  await expect(page.getByTestId('pdf-page').first()).toBeVisible()
}

async function selectTextTool(page: Page) {
  await page.getByRole('button', { name: 'Texte', exact: true }).click()
  await expect(page.getByTestId('text-layer').first()).toBeVisible()
}

async function createText(page: Page, offsetX = 80, offsetY = 100) {
  const layer = page.getByTestId('text-layer').first()
  const box = await layer.boundingBox()
  if (!box) throw new Error('Calque de texte introuvable')

  await page.mouse.click(box.x + offsetX, box.y + offsetY)
  const editor = page.getByTestId('text-editor')
  await expect(editor).toBeVisible()
  return editor
}

async function exportPdfBytes(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger' }).click(),
  ])

  expect(download.suggestedFilename()).toMatch(/-modifie\.pdf$/)
  const path = await download.path()
  expect(path).not.toBeNull()

  return new Uint8Array(await readFile(path!))
}

/** Nombre de commandes de texte déjà présentes dans le PDF source. */
async function originalTextCount(file = '3-pages.pdf', pageIndex = 0) {
  const doc = await PDFDocument.load(await readFile(`${FIXTURES}/${file}`))
  return textOperatorCount(pageContent(doc, pageIndex))
}

function angleOf(transform: number[]): number {
  return (
    ((Math.atan2(transform[1], transform[0]) * 180) / Math.PI + 360) % 360
  )
}

test('crée un texte multiligne, le règle, le déplace et l’exporte', async ({
  page,
}) => {
  await openPdf(page)
  await selectTextTool(page)

  const editor = await createText(page)
  await expect(editor).toBeFocused()
  await page.keyboard.type('Bonjour')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Monde')
  await page.keyboard.press('Escape')

  await expect(page.getByTestId('text-editor')).toHaveCount(0)
  const textBox = page.getByTestId('text-box').first()
  await expect(textBox).toHaveText(/Bonjour\s+Monde/)
  // La boîte est un groupe neutre, pas un bouton contenant un textarea.
  await expect(page.getByRole('group', { name: 'Texte 1' })).toBeVisible()

  // Le bouton de suppression est à l'intérieur de la boîte (non clippé).
  const removePlacement = await page
    .getByTestId('text-remove')
    .evaluate((element) => {
      const style = getComputedStyle(element)
      return {
        top: style.top,
        right: style.right,
        width: style.width,
        height: style.height,
      }
    })
  expect(removePlacement).toEqual({
    top: '2px',
    right: '2px',
    width: '24px',
    height: '24px',
  })

  const initialFontSize = await textBox.evaluate(
    (element) => parseFloat(getComputedStyle(element).fontSize),
  )

  await page.getByRole('button', { name: 'Taille 20' }).click()
  await page.getByRole('button', { name: 'Couleur rouge' }).click()

  const updatedFontSize = await textBox.evaluate(
    (element) => parseFloat(getComputedStyle(element).fontSize),
  )
  expect(updatedFontSize).toBeGreaterThan(initialFontSize)
  await expect(textBox).toHaveCSS('color', 'rgb(220, 38, 38)')

  const before = await textBox.boundingBox()
  expect(before).not.toBeNull()
  await page.mouse.move(before!.x + 5, before!.y + 5)
  await page.mouse.down()
  await page.mouse.move(before!.x + 45, before!.y + 25, { steps: 6 })
  await page.mouse.up()

  const after = await textBox.boundingBox()
  expect(after!.x).toBeGreaterThan(before!.x)
  expect(after!.y).toBeGreaterThan(before!.y)

  const bytes = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  const content = pageContent(exported, 0)

  expect(textOperatorCount(content)).toBe((await originalTextCount()) + 2)
  expect(content).toContain('/Helvetica')
  // #dc2626 : composante rouge 220/255 ≈ 0,8627.
  expect(content).toMatch(/0\.8627/)

  const items = await extractPageText(bytes, 0)
  const added = items.filter((item) => /Bonjour|Monde/.test(item.str))
  expect(added.map((item) => item.str).join(' ')).toContain('Bonjour')
  expect(added.map((item) => item.str).join(' ')).toContain('Monde')
  expect(added.every((item) => item.transform[0] > 0.99)).toBe(true)
})

test('sélectionne un texte au style non courant sans écraser sa couleur', async ({
  page,
}) => {
  await openPdf(page)
  await selectTextTool(page)

  // A : 14 pt / noir (réglages par défaut).
  await createText(page, 60, 80)
  await page.keyboard.type('Alpha')
  await page.keyboard.press('Escape')

  // Sans sélection, passe les réglages par défaut à 20 pt / rouge.
  await page.getByRole('button', { name: 'Crayon' }).click()
  await page.getByRole('button', { name: 'Texte', exact: true }).click()
  await page.getByRole('button', { name: 'Taille 20' }).click()
  await page.getByRole('button', { name: 'Couleur rouge' }).click()

  // B : 20 pt / rouge.
  await createText(page, 220, 160)
  await page.keyboard.type('Beta')
  await page.keyboard.press('Escape')

  // Sélectionne A : les contrôles doivent afficher son style 14 pt / noir.
  const alpha = page.getByTestId('text-box').filter({ hasText: 'Alpha' })
  await alpha.click()
  await expect(page.getByRole('button', { name: 'Taille 14' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('button', { name: 'Taille 20' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(
    page.getByRole('button', { name: 'Couleur noire' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: 'Couleur rouge' }),
  ).toHaveAttribute('aria-pressed', 'false')
  await expect(alpha).toHaveCSS('color', 'rgb(17, 17, 17)')

  const before = await alpha.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  )

  // Change seulement la taille : la couleur noire de A doit survivre.
  await page.getByRole('button', { name: 'Taille 20' }).click()

  const after = await alpha.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  )
  expect(after).toBeGreaterThan(before)
  await expect(alpha).toHaveCSS('color', 'rgb(17, 17, 17)')

  // B reste rouge et inchangé.
  const beta = page.getByTestId('text-box').filter({ hasText: 'Beta' })
  await expect(beta).toHaveCSS('color', 'rgb(220, 38, 38)')
})

test('édite, supprime, annule et efface un texte', async ({ page }) => {
  await openPdf(page)
  await selectTextTool(page)

  await createText(page)
  await page.keyboard.type('Premier texte')
  await page.keyboard.press('Escape')

  const textBox = page.getByTestId('text-box').first()
  await expect(textBox).toContainText('Premier texte')

  await textBox.dblclick()
  const edit = page.getByTestId('text-editor')
  await expect(edit).toHaveValue('Premier texte')
  await edit.fill('Texte modifié')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('text-box').first()).toContainText(
    'Texte modifié',
  )

  await page.getByTestId('text-remove').click()
  await expect(page.getByTestId('text-box')).toHaveCount(0)

  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByTestId('text-box')).toHaveCount(1)

  await page.getByRole('button', { name: 'Effacer la page' }).click()
  await expect(page.getByTestId('text-box')).toHaveCount(0)

  const bytes = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)
  expect(textOperatorCount(pageContent(exported, 0))).toBe(
    await originalTextCount(),
  )
})

test('supprime un texte vide à la validation', async ({ page }) => {
  await openPdf(page)
  await selectTextTool(page)

  const editor = await createText(page)
  await editor.fill('   ')
  await page.keyboard.press('Escape')

  await expect(page.getByTestId('text-box')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Annuler' })).toBeEnabled()
})

test('exporte un texte sur une page pivotée à 90° sans perdre la rotation', async ({
  page,
}) => {
  await openPdf(page, 'rotated.pdf')
  await selectTextTool(page)

  await createText(page)
  await page.keyboard.type('Rotation')
  await page.keyboard.press('Escape')

  const bytes = await exportPdfBytes(page)
  const exported = await PDFDocument.load(bytes)

  expect(exported.getPage(0).getRotation().angle).toBe(90)
  expect(textOperatorCount(pageContent(exported, 0))).toBe(
    (await originalTextCount('rotated.pdf')) + 1,
  )

  const items = await extractPageText(bytes, 0)
  const added = items.find((item) => item.str.includes('Rotation'))
  expect(added).toBeDefined()
  expect(angleOf(added!.transform)).toBeCloseTo(90, 0)
})

test('conserve les accents français dans le PDF exporté', async ({ page }) => {
  await openPdf(page)
  await selectTextTool(page)

  await createText(page)
  await page.keyboard.type('Été à l’hôpital')
  await page.keyboard.press('Escape')

  const bytes = await exportPdfBytes(page)
  const items = await extractPageText(bytes, 0)

  expect(items.map((item) => item.str).join(' ')).toContain(
    'Été à l’hôpital',
  )
})

test('reste utilisable sur un écran mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPdf(page)
  await selectTextTool(page)

  await createText(page, 40, 60)
  await page.keyboard.type('Mobile')
  await page.keyboard.press('Escape')

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
  await expect(page.getByTestId('text-box')).toHaveCount(1)
  await expect(
    page.getByRole('button', { name: 'Télécharger' }),
  ).toBeVisible()
})
