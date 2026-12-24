import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // The guard's tests (.claude/hooks) run with the app's, so `npm run verify` covers the harness too.
      include: ['src/**/*.test.{ts,tsx}', '.claude/hooks/**/*.test.ts'],
      // Vitest blanks stylesheets by default, `?raw` imports included; tests read these two as text. Only `?raw`: without
      // it, every test that renders Paddle Stack would process its stylesheet too, and take half as long again.
      css: { include: [/(global|stack)\.css\?raw/] },
      // Dummy values so modules importing lib/supabase.ts load. Tests must mock network calls.
      env: {
        VITE_SUPABASE_URL: 'http://localhost:55321',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
      },
    },
  }),
)
