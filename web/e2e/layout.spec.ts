import { expect, test } from '@playwright/test'
import { horizontalOverflow, startGame } from './helpers'

/**
 * レイアウトの回帰テスト。
 *
 * ここに並ぶのは、いずれも過去に実際に壊した／指摘を受けた箇所である。
 * - `overflow-x: hidden` を足して `.turn-bar` の sticky を殺した
 * - `.employee-card` が縦積みになった
 * - 横スクロールが各セクション独立になっておらず、ページ全体が横に伸びた
 * 静的マークアップのテストでは構造上どれも検出できない。
 */

test.beforeEach(async ({ page }) => {
  await startGame(page)
})

test('ページ全体は横に溢れない（横スクロールは各帯の中だけ）', async ({ page }) => {
  expect(await horizontalOverflow(page)).toBe(0)
})

test('案件候補・進行中案件・社員がそれぞれ独立して横スクロールする', async ({ page }) => {
  const offers = page.getByRole('group', { name: '案件候補（横スクロール）' })
  const employees = page.getByRole('group', { name: '社員（横スクロール）' })

  // 帯の中身が見える幅を超えている＝スクロールする余地がある
  const overflowOf = (target: typeof offers) =>
    target.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(await overflowOf(offers)).toBeGreaterThan(0)
  expect(await overflowOf(employees)).toBeGreaterThan(0)

  // 片方を動かしても、もう片方とページ全体は動かない
  await offers.evaluate((el) => { el.scrollLeft = 200 })
  expect(await offers.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  expect(await employees.evaluate((el) => el.scrollLeft)).toBe(0)
  expect(await page.evaluate(() => window.scrollX)).toBe(0)
})

test('送りボタンで帯がスクロールする', async ({ page }) => {
  const offers = page.getByRole('group', { name: '案件候補（横スクロール）' })
  const section = page.locator('section.column').filter({ hasText: '案件候補' }).first()

  await section.getByRole('button', { name: '右へスクロール' }).click()
  await expect.poll(() => offers.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
})

test('上部バーはスクロールしても画面上部に残る', async ({ page }) => {
  // 縦に必ず溢れる高さにして sticky の効きを見る
  await page.setViewportSize({ width: 1440, height: 600 })
  await page.locator('.log-panel summary').click() // ログを開いて紙面を伸ばす

  await page.evaluate(() => window.scrollTo(0, 400))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)

  const box = await page.locator('.turn-bar').boundingBox()
  expect(box).not.toBeNull()
  // スクロール後も上端が画面内にある（sticky が効いていれば 0 付近で止まる）
  expect(box!.y).toBeLessThan(8)
  expect(box!.y).toBeGreaterThan(-1)
  await expect(page.getByRole('button', { name: /次の週へ/ })).toBeInViewport()
})

test('社員カードはアバターと本文が横に並ぶ', async ({ page }) => {
  const card = page.locator('.employee-card').first()
  const avatar = await card.locator('.avatar').boundingBox()
  const body = await card.locator('.employee-body').boundingBox()

  expect(avatar).not.toBeNull()
  expect(body).not.toBeNull()
  // 縦積みに戻っていないこと（本文がアバターの右にある）
  expect(body!.x).toBeGreaterThan(avatar!.x + avatar!.width - 1)
})

test('引っ越しの未達条件が上部バーの中に収まる', async ({ page }) => {
  const blockers = page.locator('.office-blockers')
  await expect(blockers).toBeVisible()
  await expect(blockers).toContainText('未達')

  // 文言を足したことで上部バーから溢れていないか
  const bar = await page.locator('.turn-bar').boundingBox()
  const box = await blockers.boundingBox()
  expect(box!.x + box!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 1)
})
