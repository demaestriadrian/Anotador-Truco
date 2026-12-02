import { cloudflareTest } from '@cloudflare/vitest-plugin'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

// Corre los tests dentro del runtime de Cloudflare, con Durable Objects de verdad.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    tsconfigPaths(),
    cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })
  ],
  test: { include: ['test/**/*.test.ts'] }
})
