import { expect, test } from '@playwright/test'
import { startGame } from './helpers'

/**
 * `useModal` が実際に効いているかを実ブラウザで確かめる。
 * フォーカス移動・Escape・背景スクロール固定は、静的マークアップでは一切検証できない。
 */

test.beforeEach(async ({ page }) => {
  await startGame(page)
})

test('モーダルは開くと中へフォーカスが入り、Tab が外へ抜けない', async ({ page }) => {
  await page.getByRole('button', { name: '融資' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  const focusInsideDialog = () => dialog.evaluate((el) => el.contains(document.activeElement))
  expect(await focusInsideDialog()).toBe(true)

  // 端で巻き戻るので、何回押しても外に出ない
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press('Tab')
    expect(await focusInsideDialog()).toBe(true)
  }
  await page.keyboard.press('Shift+Tab')
  expect(await focusInsideDialog()).toBe(true)
})

test('Escape で閉じ、開く前のボタンへフォーカスが戻る', async ({ page }) => {
  const opener = page.getByRole('button', { name: '融資' })
  await opener.focus()
  await opener.click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.keyboard.press('Escape')

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('モーダルを開いている間は背後がスクロールしない', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  const overflow = () => page.evaluate(() => getComputedStyle(document.body).overflow)

  const before = await overflow()
  await page.getByRole('button', { name: '融資' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await overflow()).toBe('hidden')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // 閉じたら元に戻る（固定しっぱなしにしない）
  expect(await overflow()).toBe(before)
})

test('融資モーダルはレベル不足の理由を出し、操作を塞ぐ', async ({ page }) => {
  await page.getByRole('button', { name: '融資' }).click()
  const dialog = page.getByRole('dialog')

  // 創業直後は Lv.1 なので借りられない
  await expect(dialog).toContainText('会社レベル 2 以上でないと融資を受けられません')
  await expect(dialog.getByRole('button', { name: '借りる' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: '返済する' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: '上限まで' })).toBeDisabled()

  // 残債が無いので上部バーにバッジは出ない
  await page.keyboard.press('Escape')
  await expect(page.locator('.debt-badge')).toHaveCount(0)
})

test('融資モーダルは盤面の高さを変えない', async ({ page }) => {
  const before = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.getByRole('button', { name: '融資' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')

  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(before)
})

test('上場モーダルは未達条件と調達額を出す', async ({ page }) => {
  await page.getByRole('button', { name: '上場' }).click()
  const dialog = page.getByRole('dialog')

  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('株式公開（IPO）')
  await expect(dialog).toContainText('未達の条件')
  await expect(dialog).toContainText('会社レベル 1/5')
  await expect(dialog).toContainText('理論時価総額')
  await expect(dialog.getByRole('button', { name: '上場する' })).toBeDisabled()
})
