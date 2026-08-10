import { defineConfig, devices } from '@playwright/test'

/**
 * レイアウトの回帰テスト用。
 *
 * jsdom は CSS を読まずレイアウト計算もしないため、sticky・横スクロール・
 * 画面に収まるかといった「実際に触ると効く」不具合を検出できない。
 * ここだけは実ブラウザで測る。
 *
 * 開発サーバではなくビルド成果物（preview）に対して走らせる。
 * 出荷されるのはそちらであり、CSS の取り込まれ方が dev と異なるため。
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // ノートPCの標準的な作業領域。「1画面に収める」の基準をここに固定する
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
