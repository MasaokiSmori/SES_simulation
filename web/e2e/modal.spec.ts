import { expect, test } from '@playwright/test'
import { startGame } from './helpers'

/**
 * `useModal` が実際に効いているかを実ブラウザで確かめる。
 * フォーカス移動・Escape・背景スクロール固定は、静的マークアップでは一切検証できない。
 */

test.beforeEach(async ({ page }) => {
  await startGame(page)
})

test('採用モーダルは開くと中へフォーカスが入り、Tab が外へ抜けない', async ({ page }) => {
  await page.getByRole('button', { name: /採用候補/ }).click()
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
  const opener = page.getByRole('button', { name: /採用候補/ })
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
  await page.getByRole('button', { name: /採用候補/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await overflow()).toBe('hidden')

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // 閉じたら元に戻る（固定しっぱなしにしない）
  expect(await overflow()).toBe(before)
})
