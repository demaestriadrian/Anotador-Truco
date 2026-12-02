import { defineConfig } from 'vitest/config'
import tsconfigPaths from 'vite-tsconfig-paths'
import solidPlugin from 'vite-plugin-solid'

// Tests del core y del store de presentación. Corren en node: nada de esto toca el DOM.
// Los del servidor (que necesitan el runtime de Cloudflare) tienen su propia config en worker/.
export default defineConfig({
  plugins: [tsconfigPaths(), solidPlugin({ hot: false })],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
})
