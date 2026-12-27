import { svelte } from '@sveltejs/vite-plugin-svelte'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import suites from './tests/suites.json' with { type: 'json' }
import vite from './vite.config'

export default defineConfig({
  test: {
    // Off by default, CI runs `npm run test:coverage`. `include` also counts files that no test loads.
    coverage: {
      include: ['src/**/*.{ts,svelte}', 'telemetry/index.ts'],
      reportsDirectory: 'tests/.results/coverage',
      reporter: ['text', ['text', { file: 'coverage.txt' }], 'html'],
      // A floor a few points under the CI numbers. It counts src/lo.ts, so it needs the LibreOffice engine (npm run fetch-lo). Raise it as coverage grows.
      thresholds: { statements: 89, branches: 81, functions: 85, lines: 91 },
    },
    // 1 project per suite in tests/suites.json, all in tests/<name>/.
    projects: Object.entries(suites).map(([name, suite]) => {
      const include = [`tests/${name}/**/*.test.ts`]
      if (!suite.browser) return { test: { name, environment: 'node', include } }
      return {
        plugins: [svelte()],
        // the tests run the swapped viewer libraries, as they ship
        resolve: vite.resolve,
        optimizeDeps: vite.optimizeDeps,
        // Same isolation as production, so AVIF threads and LibreOffice run the real path.
        server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
        test: {
          name,
          include,
          testTimeout: 30_000,
          browser: { enabled: true, headless: true, screenshotFailures: false, provider: playwright(), instances: [{ browser: 'chromium' as const }] },
          // Timing needs the machine to itself: after the other suites, 1 file at a time, and red only when slow 3 times in a row.
          ...(name === 'performance' && { sequence: { groupOrder: 1 }, fileParallelism: false, retry: 2 }),
        },
      }
    }),
  },
})
