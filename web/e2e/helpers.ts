import type { Page } from '@playwright/test'

/**
 * タイトル画面を抜けて盤面を出す。
 * 新規ゲームはチュートリアルを自動で開くため、閉じるところまでを一手に含める。
 */
export const startGame = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新規ゲーム' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click()
  await page.locator('.game-grid').waitFor()
}

/** ページ全体が横に溢れていないか。溢れていれば超過ピクセル数を返す */
export const horizontalOverflow = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth - root.clientWidth
  })
