import { expect, test } from '@playwright/test'

test('la coquille de l’application s’affiche', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByText('SimpleTimPDF')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Annoter un PDF' })).toBeVisible()
  await expect(page.getByTestId('empty-state')).toBeVisible()
})
