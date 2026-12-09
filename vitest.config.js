import { defineConfig } from 'vitest/config'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'

// Tests run inside the Workers runtime (Miniflare) with a real local D1 and
// the migrations applied fresh (test/setup.js).
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './test/wrangler.test.jsonc' },
      miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations('./migrations') } },
    }),
  ],
  // The Builder's machine is slower than GitHub's (prime#41): room for that.
  test: { setupFiles: ['./test/setup.js'], include: ['test/**/*.test.js'], testTimeout: 20_000 },
}))
