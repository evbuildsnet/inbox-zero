import assert from 'node:assert/strict'
import { test } from 'node:test'
import { _electron as electron } from 'playwright-core'

test('triage by keyboard across accounts and undo before an archive commits', async () => {
  const app = await electron.launch({ args: ['.', '--sample'] })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(5000)
    await page.getByText('Sample data', { exact: true }).waitFor()
    const rows = page.getByRole('option')
    const selected = page.getByRole('option', { selected: true })
    const initial = await rows.count()
    await page.keyboard.press('j')
    await page.keyboard.press('Enter')
    await page.getByText(/Can you approve the onboarding/).waitFor()
    await page.keyboard.press('h')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page
      .getByText(/Snoozed until/)
      .first()
      .waitFor()
    await page.keyboard.press('Escape')
    await rows.first().waitFor()
    assert.equal(await rows.count(), initial - 1)

    await page.keyboard.press('1')
    await page.getByRole('heading', { name: 'iCloud' }).waitFor()
    const current = await selected.getAttribute('data-key')
    assert.ok(current?.startsWith('icloud/'))
    const count = await rows.count()
    await page.keyboard.press('e')
    await page.getByRole('button', { name: /Undo/ }).waitFor()
    assert.equal(await rows.count(), count - 1)
    await page.keyboard.press('z')
    await page.getByRole('button', { name: /Undo/ }).waitFor({ state: 'hidden' })
    assert.equal(await selected.getAttribute('data-key'), current)
    await page.keyboard.press('0')
    await page.getByRole('heading', { name: 'All Inboxes' }).waitFor()
    assert.equal(await rows.count(), initial - 1)
  } finally {
    await app.close()
  }
})
