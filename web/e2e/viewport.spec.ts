import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { startGame } from './helpers'

/** ページ全体の縦の溢れ幅（0 なら1画面に収まっている） */
const verticalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)

/**
 * 空の盤面で測っても意味がない。進行中案件の帯は受注した時点で
 * 78px から 342px へ伸びるため、収まるかどうかはそこで決まる。
 */
const acceptProjects = async (page: Page, count: number) => {
  for (let i = 0; i < count; i += 1) {
    await page.locator('.card-list').first().getByRole('button', { name: /受注する/ }).first().click()
  }
}

test('受注前の盤面が1画面に収まる', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)

  expect(await verticalOverflow(page)).toBe(0)
})

test('案件が動き出しても1画面に収まる', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)
  await acceptProjects(page, 3)

  expect(await verticalOverflow(page)).toBe(0)
})

test('広い画面では4つの帯が2×2に並ぶ', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)

  const box = async (selector: string) => (await page.locator(selector).boundingBox())!
  const offers = await box('section.column >> nth=0')
  const projects = await box('section.column >> nth=1')
  const employees = await box('.employees-column')
  const candidates = await box('.candidates-column')
  const log = await box('.log-panel')

  // 上段：案件候補 | 進行中案件
  expect(offers.y).toBeCloseTo(projects.y, 0)
  expect(projects.x).toBeGreaterThan(offers.x + offers.width - 1)
  // 下段：社員 | 採用候補
  expect(employees.y).toBeCloseTo(candidates.y, 0)
  expect(candidates.x).toBeGreaterThan(employees.x + employees.width - 1)
  expect(employees.y).toBeGreaterThan(offers.y)
  // ログだけ全幅
  expect(log.width).toBeGreaterThan(employees.width * 1.8)
  expect(log.y).toBeGreaterThan(employees.y)
})

test('狭い画面では縦積みに戻る', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 })
  await startGame(page)

  const offers = page.locator('section.column').nth(0)
  const projects = page.locator('section.column').nth(1)
  const [a, b] = await Promise.all([offers.boundingBox(), projects.boundingBox()])

  expect(b!.y).toBeGreaterThan(a!.y)
  expect(b!.x).toBeCloseTo(a!.x, 0)
})

test('「売上 / 利益」が省略記号に潰れない', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)
  await acceptProjects(page, 3)

  const cell = page.locator('.stat-wrap strong')
  // 6分割のセルで nowrap のままだと利益が "..." に化ける
  const clipped = await cell.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
  expect(clipped).toBe(false)
  await expect(cell).toContainText('/')
})
