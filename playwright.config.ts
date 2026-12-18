import { defineConfig, devices } from '@playwright/test'

const port = 4173

// Tests run against the built server in .output: the prerendered pages and the /api routes that ship.
// Desktop matches the 1440px boards; phone matches the 390px Phone boards.
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'on-first-retry',
    // Lets a machine with a preinstalled Chromium use it instead of downloading one.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: 'node .output/server/index.mjs',
    url: `http://127.0.0.1:${port}`,
    // The dashboard is on, as on staging, with a made-up Discord client: the tests never reach Discord.
    env: {
      NITRO_PORT: String(port),
      NITRO_HOST: '127.0.0.1',
      NUXT_APP_SECRET: 'e2e-only-secret-that-is-long-enough-to-seal',
      NUXT_DASHBOARD_ENABLED: 'true',
      NUXT_INTERNAL_LINK_SECRET: 'e2e-only-internal-link-secret-of-enough-length',
      NUXT_DISCORD_CLIENT_ID: '100000000000000000',
      NUXT_DISCORD_CLIENT_SECRET: 'e2e-not-a-secret',
      NUXT_DISCORD_REDIRECT_URI: `http://127.0.0.1:${port}/api/auth/callback`,
      // A made-up test key: the tests never reach Stripe. The webhook tests sign with this secret.
      NUXT_STRIPE_SECRET_KEY: 'sk_test_e2e-not-a-key',
      NUXT_STRIPE_WEBHOOK_SECRET: 'whsec_e2e-only',
    },
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // The API tests don't depend on the viewport, so they run once, well inside the rate limit.
    { name: 'phone', testIgnore: /-api\.spec/, use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
})
