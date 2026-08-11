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

  // 技術的負債のセルも .stat-wrap になったため、売上のセルを見出しで特定する
  const cell = page.locator('.stat-grid > div').filter({ hasText: '売上 / 利益' }).locator('strong')
  // 6分割のセルで nowrap のままだと利益が "..." に化ける
  const clipped = await cell.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
  expect(clipped).toBe(false)
  await expect(cell).toContainText('/')
})

test('社員を配置しても社内改善に回しても1画面に収まる', async ({ page }) => {
  // 受注しただけの盤面しか測っておらず、実際に配置すると192px溢れていた
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)
  await acceptProjects(page, 3)

  const project = page.locator('.project-card').filter({ hasText: '受注済' }).first()
  await project.locator('summary').filter({ hasText: '技術者を配置' }).click()
  for (let i = 0; i < 3; i += 1) await project.locator('.assignment-buttons button').first().click()
  await project.locator('summary').filter({ hasText: '技術者を配置' }).click()
  expect(await verticalOverflow(page)).toBe(0)

  const card = page.locator('.employee-card').nth(5)
  await card.locator('summary').click()
  await card.getByRole('button', { name: /社内改善へ/ }).click()
  await card.locator('summary').click()
  await expect(card.locator('.refactor-badge').first()).toBeVisible()

  expect(await verticalOverflow(page)).toBe(0)
})

test('技術的負債の値が途中で改行されない', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startGame(page)
  const card = page.locator('.employee-card').nth(0)
  await card.locator('summary').click()
  await card.getByRole('button', { name: /社内改善へ/ }).click()

  // `.stat-grid span` の display:block が値の span にも効き、3行に割れていた
  const strongHeight = await page.locator('.stat-grid').evaluate((grid) => {
    const cell = [...grid.children].find((child) => child.textContent?.includes('技術的負債'))!
    return Math.round(cell.querySelector('strong')!.getBoundingClientRect().height)
  })

  expect(strongHeight).toBeLessThan(24)
})
