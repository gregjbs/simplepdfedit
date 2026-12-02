import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

const fixture = (name: string) => `public/fixtures/${name}`

async function loadFixture(page: Page, name: string) {
  // L'application est déjà montée : l'empty state sert de marqueur de départ.
  await expect(page.getByTestId('empty-state')).toBeVisible()
  await page.getByTestId('pdf-input').setInputFiles(fixture(name))
}

async function countNonWhitePixels(canvas: Locator): Promise<number> {
  return canvas.evaluate((element) => {
    const target = element as HTMLCanvasElement
    const context = target.getContext('2d')
    if (!context) return 0

    const { width, height } = target
    const data = context.getImageData(0, 0, width, height).data
    const stepX = Math.max(1, Math.floor(width / 80))
    const stepY = Math.max(1, Math.floor(height / 80))
    let nonWhite = 0

    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const offset = (y * width + x) * 4
        if (
          data[offset] < 245 ||
          data[offset + 1] < 245 ||
          data[offset + 2] < 245
        ) {
          nonWhite += 1
        }
      }
    }

    return nonWhite
  })
}

async function canvasSize(canvas: Locator) {
  return canvas.evaluate((element) => {
    const target = element as HTMLCanvasElement
    return { width: target.width, height: target.height }
  })
}

test('charge un PDF local et affiche les 3 pages', async ({ page }) => {
  await page.goto('/')

  await loadFixture(page, '3-pages.pdf')

  const pages = page.getByTestId('pdf-page')
  await expect(pages).toHaveCount(3)
  await expect(page.getByTestId('empty-state')).toHaveCount(0)
  await expect(page.locator('.pdf-page-error')).toHaveCount(0)

  for (let index = 0; index < 3; index++) {
    await expect(pages.nth(index)).toBeVisible()
    await expect(pages.nth(index).locator('canvas.pdf-canvas')).toBeVisible()
    await expect(pages.nth(index)).toHaveAttribute(
      'data-page-index',
      String(index),
    )
  }

  const firstCanvas = pages.first().locator('canvas.pdf-canvas')
  const size = await canvasSize(firstCanvas)

  expect(size.width).toBe(900)
  expect(size.height).toBeGreaterThan(1000)
  expect(size.height).toBeGreaterThan(size.width)

  await expect
    .poll(() => countNonWhitePixels(firstCanvas), { timeout: 10_000 })
    .toBeGreaterThan(20)
})

test('affiche une page /Rotate 90 en paysage', async ({ page }) => {
  await page.goto('/')

  await loadFixture(page, 'rotated.pdf')

  const pages = page.getByTestId('pdf-page')
  await expect(pages).toHaveCount(2)
  await expect(page.locator('.pdf-page-error')).toHaveCount(0)

  const firstPage = pages.first()
  await expect(firstPage).toBeVisible()

  const firstCanvas = firstPage.locator('canvas.pdf-canvas')
  const size = await canvasSize(firstCanvas)

  expect(size.width).toBe(900)
  expect(Math.abs(size.height - 636)).toBeLessThanOrEqual(2)

  const box = await firstPage.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(box!.height)

  await expect
    .poll(() => countNonWhitePixels(firstCanvas), { timeout: 10_000 })
    .toBeGreaterThan(20)
})

test('adapte la largeur des pages au redimensionnement', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  await loadFixture(page, '3-pages.pdf')

  const firstPage = page.getByTestId('pdf-page').first()
  const viewer = page.getByTestId('pdf-viewer')

  await expect
    .poll(async () => (await firstPage.boundingBox())?.width ?? 0)
    .toBe(900)

  await page.setViewportSize({ width: 700, height: 900 })

  await expect
    .poll(async () => {
      const pageBox = await firstPage.boundingBox()
      const viewerBox = await viewer.boundingBox()
      return pageBox && viewerBox
        ? Math.abs(pageBox.width - viewerBox.width) < 1
        : false
    })
    .toBe(true)

  await page.setViewportSize({ width: 300, height: 900 })

  await expect
    .poll(async () => (await firstPage.boundingBox())?.width ?? 0)
    .toBe(320)
})

test('affiche une erreur explicite pour un fichier qui n’est pas un PDF', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('empty-state')).toBeVisible()

  await page.getByTestId('pdf-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('ceci n’est pas un PDF'),
  })

  await expect(page.getByRole('alert')).toContainText(/pas un PDF/i)
  await expect(page.getByTestId('pdf-page')).toHaveCount(0)
})

test('affiche une erreur explicite pour un PDF corrompu', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('empty-state')).toBeVisible()

  await page.getByTestId('pdf-input').setInputFiles({
    name: 'broken.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nce fichier est corrompu'),
  })

  await expect(page.getByRole('alert')).toContainText(/pas un PDF valide/i)
  await expect(page.getByTestId('pdf-page')).toHaveCount(0)
})
