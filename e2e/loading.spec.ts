import { expect, test } from '@playwright/test'

const fixture = (name: string) => `public/fixtures/${name}`

test('charge un PDF local et affiche les 3 pages', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('pdf-input').setInputFiles(fixture('3-pages.pdf'))

  const pages = page.getByTestId('pdf-page')
  await expect(pages).toHaveCount(3)
  await expect(page.getByTestId('empty-state')).toHaveCount(0)

  for (let index = 0; index < 3; index++) {
    await expect(pages.nth(index)).toBeVisible()
    await expect(pages.nth(index).locator('canvas.pdf-canvas')).toBeVisible()
    await expect(pages.nth(index)).toHaveAttribute(
      'data-page-index',
      String(index),
    )
  }

  const canvasSize = await pages
    .first()
    .locator('canvas.pdf-canvas')
    .evaluate((canvas) => {
      const element = canvas as HTMLCanvasElement
      return {
        width: element.width,
        height: element.height,
        cssWidth: element.getBoundingClientRect().width,
        cssHeight: element.getBoundingClientRect().height,
      }
    })

  expect(canvasSize.width).toBeGreaterThan(0)
  expect(canvasSize.height).toBeGreaterThan(0)
  expect(canvasSize.cssWidth).toBeGreaterThan(0)
  expect(canvasSize.cssHeight).toBeGreaterThan(0)
})

test('affiche une page /Rotate 90 en paysage', async ({ page }) => {
  await page.goto('/')

  await page.getByTestId('pdf-input').setInputFiles(fixture('rotated.pdf'))

  const pages = page.getByTestId('pdf-page')
  await expect(pages).toHaveCount(2)

  const firstPage = pages.first()
  await expect(firstPage).toBeVisible()

  await expect
    .poll(async () => {
      const box = await firstPage.boundingBox()
      return box ? box.width > box.height : false
    })
    .toBe(true)

  const box = await firstPage.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(box!.height)
})

test('affiche une erreur explicite pour un fichier qui n’est pas un PDF', async ({
  page,
}) => {
  await page.goto('/')

  await page.getByTestId('pdf-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('ceci n’est pas un PDF'),
  })

  await expect(page.getByRole('alert')).toContainText(/pas un PDF/i)
  await expect(page.getByTestId('pdf-page')).toHaveCount(0)
})
