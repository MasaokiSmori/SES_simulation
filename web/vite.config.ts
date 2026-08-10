// `test` を型に含めるため、vite ではなく vitest 側の defineConfig を使う
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // e2e/ は Playwright が実ブラウザで走らせる。vitest が拾うと落ちる
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
