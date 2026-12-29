/**
 * Vitest settings for this package's own build helpers. They run in Node, not
 * jsdom. Only appLayout.ts is held to the 100% gate the app packages use; the
 * plugins are covered in part here and in the shell's federation.spec.ts.
 */
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['*.spec.ts'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      include: ['appLayout.ts', 'federation.ts', 'vite.ts'],
      thresholds: {
        'appLayout.ts': { lines: 100, functions: 100, branches: 100, statements: 100 },
      },
    },
  },
})
