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

test('待機中の技術者はカードの枠が変わる', async ({ page }) => {
  const idle = page.locator('.employee-card.idle').first()
  const busy = page.locator('.employee-card:not(.idle)').first() // 営業（案件へ配置できない）

  await expect(idle).toBeVisible()
  const style = (target: typeof idle) => target.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { border: cs.borderLeftColor, width: cs.borderLeftWidth, bg: cs.backgroundColor, box: Math.round(el.getBoundingClientRect().width) }
  })
  const [a, b] = await Promise.all([style(idle), style(busy)])

  // 実際に色が違う（CSSが当たっていないと同じ値になる）
  expect(a.border).not.toBe(b.border)
  expect(a.bg).not.toBe(b.bg)
  // border-box なので左帯を足してもカード幅は変わらない
  expect(a.box).toBe(b.box)
  await expect(idle.locator('.idle-badge')).toHaveText('待機中')
})

test('残債バッジを足しても上部バーが崩れない', async ({ page }) => {
  // 実際に借りるにはレベル2が要るため、CSS の耐性だけをここで見る
  // （バッジが正しい条件で描画されることは App.test.tsx が担保している）
  await page.locator('.turn-foot').evaluate((foot) => {
    const badge = document.createElement('span')
    badge.className = 'debt-badge'
    badge.textContent = '残債 ¥12,345,678'
    foot.querySelector('.header-actions')?.prepend(badge)
  })

  const bar = await page.locator('.turn-bar').boundingBox()
  const badge = await page.locator('.debt-badge').boundingBox()

  // バーの内側に収まり、ページ全体を横に押し広げない
  expect(badge!.x + badge!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 1)
  expect(await horizontalOverflow(page)).toBe(0)
  // 折り返して背が伸びていない（1行に収まる）
  expect(badge!.height).toBeLessThan(34)
})

test('入金待ちバッジを足しても上部バーが崩れない', async ({ page }) => {
  // 実際に出すにはイベント抽選が要るため、CSS の耐性だけをここで見る
  await page.locator('.turn-foot .header-actions').evaluate((actions) => {
    const badge = document.createElement('span')
    badge.className = 'receivable-badge'
    badge.textContent = '入金待ち ¥1,800,000 第24週'
    actions.prepend(badge)
    const debt = document.createElement('span')
    debt.className = 'debt-badge'
    debt.textContent = '残債 ¥12,345,678'
    actions.prepend(debt)
  })

  const bar = await page.locator('.turn-bar').boundingBox()
  const badge = await page.locator('.receivable-badge').boundingBox()

  // 2つ同時に出ても収まる
  expect(badge!.x + badge!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 1)
  expect(await horizontalOverflow(page)).toBe(0)
  expect(badge!.height).toBeLessThan(34)
})

test('採用候補も独立した横スクロール帯になっている', async ({ page }) => {
  const candidates = page.getByRole('group', { name: '採用候補（横スクロール）' })
  const employees = page.getByRole('group', { name: '社員（横スクロール）' })
  const section = page.locator('.candidates-column')

  await expect(section.getByRole('heading', { level: 2 })).toHaveText('採用候補')
  await expect(section).toContainText('3人 ・ 席 10/15')
  await expect(section.getByRole('button', { name: '右へスクロール' })).toBeVisible()

  // 動かしても社員帯とページは動かない
  await candidates.evaluate((el) => { el.scrollLeft = 150 })
  expect(await candidates.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  expect(await employees.evaluate((el) => el.scrollLeft)).toBe(0)
  expect(await horizontalOverflow(page)).toBe(0)
})

test('株価の列を足しても上部バーの高さが変わらない', async ({ page }) => {
  // 上場には Lv5 が要るため、7列になったときの CSS 耐性をここで見る
  const before = await page.locator('.stat-grid').evaluate((el) => Math.round(el.getBoundingClientRect().height))

  await page.locator('.stat-grid').evaluate((grid) => {
    grid.classList.add('listed')
    const cell = document.createElement('div')
    cell.className = 'stat-wrap'
    cell.innerHTML = '<span>株価 / 公開価格比</span><strong class="stock-up">¥8,536 / 1.24倍</strong>'
    grid.appendChild(cell)
  })

  const after = await page.locator('.stat-grid').evaluate((el) => Math.round(el.getBoundingClientRect().height))
  expect(after).toBe(before)
  expect(await horizontalOverflow(page)).toBe(0)
})
