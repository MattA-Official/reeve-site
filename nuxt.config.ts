import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { includeLegalDrafts } from './legal-drafts'
import { launched } from './launch'
import tokens from './design/citation/tokens.json'

// https://nuxt.com/docs/api/configuration/nuxt-config
// The domain is not decided yet. `.invalid` is reserved and can never resolve,
// so nothing built with the fallback can be mistaken for the real site.
// Set NUXT_PUBLIC_SITE_URL once the domain is chosen. An empty value counts as unset.
const configuredUrl = process.env.NUXT_PUBLIC_SITE_URL?.trim()
const siteUrl = configuredUrl || 'https://reeve.invalid'
const onCloudflare = process.env.NITRO_PRESET?.startsWith('cloudflare') ?? false
const purgeSchedule = '0 3 * * *'
const healthSchedule = '*/5 * * * *'
// The browser's toolbar colour on phones: the page ground, read from the Citation tokens.
const pageGround = tokens.color.tokens.find(token => token.name === 'bg')?.value
// Workers Builds deploys each pull request with `wrangler preview`, which refuses to run
// without a `previews` block. Nitro's Wrangler types predate the key, so it is spread in
// from here rather than written in the object literal.
const workerPreviews = { previews: {} }
// Which deploy this is: staging or production on Cloudflare (set on each Workers Builds trigger), or
// nothing locally and in CI. Plain variables are written into the Worker's config, because `wrangler
// deploy` replaces any set by hand. Secrets (NUXT_APP_SECRET, NUXT_DISCORD_CLIENT_SECRET) are set on the
// Worker and survive deploys.
const environment = process.env.REEVE_ENVIRONMENT?.trim() || ''
const runtimeService = process.env.REEVE_RUNTIME_SERVICE?.trim() || ''
// Legal drafts: staging, local and CI builds only (legal-drafts.ts).
const legalDrafts = includeLegalDrafts()
const workerVars = {
  REEVE_ENVIRONMENT: environment,
  // The dashboard and Discord sign-in run on staging, and on production once Reeve has launched (launch.ts),
  // so the launched site's Add to Discord and Sign in links always reach a dashboard that is on.
  NUXT_DASHBOARD_ENABLED: environment === 'staging' || (environment === 'production' && launched) ? 'true' : 'false',
  // An empty allowlist lets everyone sign in on production only (maySignIn in discord-auth.ts).
  NUXT_DASHBOARD_OPEN_SIGN_UP: environment === 'production' ? 'true' : 'false',
  // Who may sign in (layers/dashboard/nuxt.config.ts). Given as a comma-separated build variable and
  // written as a JSON array of strings: Nitro parses variables, and a lone ID would otherwise arrive as a
  // number too large to hold exactly.
  NUXT_DASHBOARD_ALLOWED_USERS: JSON.stringify((process.env.NUXT_DASHBOARD_ALLOWED_USERS ?? '').split(',').map(id => id.trim()).filter(Boolean)),
  NUXT_DASHBOARD_OPERATORS: JSON.stringify((process.env.NUXT_DASHBOARD_OPERATORS ?? '').split(',').map(id => id.trim()).filter(Boolean)),
  NUXT_DISCORD_CLIENT_ID: process.env.NUXT_DISCORD_CLIENT_ID?.trim() || '',
  NUXT_DISCORD_REDIRECT_URI: process.env.NUXT_DISCORD_REDIRECT_URI?.trim() || '',
}

export default defineNuxtConfig({

  modules: [
    '@nuxt/content',
    '@nuxt/fonts',
    '@nuxtjs/i18n',
    '@nuxtjs/seo',
    'nuxt-llms',
    'nuxt-security',
    '@nuxt/eslint',
    '@nuxt/test-utils/module',
    '@nuxt/a11y',
    '@nuxt/hints',
    '@nuxthub/core',
  ],

  devtools: { enabled: true },

  app: {
    head: {
      // Citation is dark only, so the browser's own scrollbars and controls are dark too.
      meta: [
        { name: 'color-scheme', content: 'dark' },
        ...(pageGround ? [{ name: 'theme-color', content: pageGround }] : []),
      ],
      // A static icon, so browsers don't ask the server for /favicon.ico on every page (each ask counts against
      // the rate limit, which the browser tests reached).
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  css: ['~/assets/css/tokens.css', '~/assets/css/citation.css', '~/assets/css/site.css'],

  site: {
    url: siteUrl,
    name: 'Reeve',
    defaultLocale: 'en-GB',
    // Only a build for the real domain may be indexed.
    indexable: Boolean(configuredUrl),
  },

  content: {
    experimental: {
      // Node 22.5+ ships SQLite, so no native add-on is needed.
      sqliteConnector: 'native',
    },
  },

  runtimeConfig: {
    // Signs the runtime's calls to /api/internal (server/utils/internal-link.ts). A Worker secret,
    // NUXT_INTERNAL_LINK_SECRET; without it every internal route answers 401.
    internalLinkSecret: '',
    // Operator health alerts (O1, server/tasks/health/check.ts): a Discord webhook URL in a private staff
    // channel, as the Worker secret NUXT_OPERATOR_ALERT_WEBHOOK. Unset, alerts are recorded but not sent.
    operatorAlertWebhook: '',
    // Names the deploy in each alert's heading.
    operatorAlertEnvironment: environment,
    // The usage meter's draft figures (server/utils/meter-settings.ts): NUXT_METERING_LEASE_UNITS and
    // NUXT_METERING_PAYG_PENCE_PER100K.
    // Billing in Stripe (server/utils/billing.ts, stripe-webhook.ts). Worker secrets: NUXT_STRIPE_SECRET_KEY
    // (a test key everywhere but production, which keyAllowed enforces) and NUXT_STRIPE_WEBHOOK_SECRET, the
    // endpoint's signing secret. NUXT_STRIPE_PORTAL_CONFIGURATION names a portal configuration; empty uses
    // the account's default. With no key, sign-up keeps its stand-in payment step and Billing says payment
    // isn't open.
    stripe: {
      secretKey: '',
      webhookSecret: '',
      portalConfiguration: '',
      environment,
    },
    // Dashboard accounts nobody has signed in to for this many months are erased by lifecycle:daily
    // (server/utils/account-erasure.ts), Stripe customer included. 0 keeps them until asked, as the privacy
    // page says now: NUXT_ACCOUNT_RETENTION_MONTHS, once a period is chosen and the page says it.
    accountRetentionMonths: 0,
    metering: {
      leaseUnits: 10_000,
      paygPencePer100k: 300,
      // Empty means the drafts in server/utils/plans.ts. NUXT_METERING_PLANS, a JSON array, overrides them.
      plans: [],
    },
    public: {
      // Where the beta form posts (server/api/beta.post.ts).
      betaEndpoint: '/api/beta',
      // Whether the legal drafts are in this build (legal-drafts.ts), so pages link to them only when they exist.
      legalDrafts,
    },
  },

  // A handful of sign-up requests per IP address every ten minutes (nuxt-security lets six through before
  // answering 429). The address is counted in memory for that
  // window only and never stored or logged. On Workers each instance keeps its own count, so this slows
  // abuse rather than stopping it. Cloudflare's own header is used there, because X-Forwarded-For can be forged.
  routeRules: {
    // The owner dashboard (layers/dashboard) renders in the browser from its /api routes: the prerender
    // writes only an empty shell, kept out of search.
    '/dashboard': { ssr: false, robots: false },
    '/dashboard/**': { ssr: false, robots: false },
    // Legal documents are drafts for Matt and legal advice: prerendered for review, unlinked, and kept
    // out of search and the sitemap until they are final.
    '/legal/**': { robots: false, sitemap: false },
    // The support page names no contact yet (app.config reeve.support), so it stays out of search and the
    // sitemap. llms-full.txt and /support.md still carry it, saying no contact is published yet. Remove this
    // when a support server or email is set.
    '/support': { robots: false, sitemap: false },
    '/api/beta': {
      security: {
        rateLimiter: {
          tokensPerInterval: 5,
          interval: 600_000,
          ipHeader: onCloudflare ? 'cf-connecting-ip' : undefined,
        },
      },
    },
  },

  compatibilityDate: '2026-11-12',

  // Every page is prerendered; only /api routes run on the server.
  nitro: {
    prerender: {
      crawlLinks: true,
      routes: ['/', '/docs', '/dashboard', '/dashboard/add', '/dashboard/billing', '/dashboard/configuration', '/dashboard/data', '/dashboard/operator', '/dashboard/screening', '/dashboard/status', ...(legalDrafts ? ['/legal/sub-processors', '/legal/member-privacy-notice', '/legal/terms', '/legal/data-processing-agreement'] : [])],
    },
    experimental: { tasks: true },
    // Retention for beta sign-up requests, daily at 03:00 UTC.
    // The lifecycle check runs at the same time (server/tasks/lifecycle/daily.ts).
    // The operator health check runs every five minutes (server/tasks/health/check.ts).
    scheduledTasks: { [purgeSchedule]: ['beta:purge', 'lifecycle:daily'], [healthSchedule]: ['health:check', 'exports:build'] },
    // Nitro runs the task when the Worker's Cron Trigger fires, but doesn't declare the trigger itself.
    cloudflare: {
      wrangler: {
        ...workerPreviews,
        triggers: { crons: [purgeSchedule, healthSchedule] },
        vars: workerVars,
        // The runtime's ControlLink entrypoint (C3). Only once the runtime Worker exists and exports it, or
        // the deploy fails: set REEVE_RUNTIME_SERVICE on the build to its Worker name.
        ...(runtimeService ? { services: [{ binding: 'RUNTIME', service: runtimeService, entrypoint: 'ControlLink' }] } : {}),
        // Request logs and timings in Workers Logs, on staging only, while the dashboard's speed is diagnosed.
        // Turn off by 2027-01-15. Cloudflare redacts the cookie header (checked 13 Dec 2026), but the logs hold
        // URLs (server IDs, the one-use OAuth code on the callback), IP address and city for 7 days, which is
        // fine for allowlisted staging testers and not for production without the privacy page saying so.
        ...(environment === 'staging' ? { observability: { enabled: true } } : {}),
        // Workers Builds deploys under the Worker's own name; this names local builds the same way.
        ...(environment ? { name: environment === 'production' ? 'reeve-site' : `reeve-site-${environment}` } : {}),
      },
    },
  },

  // NuxtHub: a local SQLite file in development and CI; Cloudflare D1 when built with
  // NITRO_PRESET=cloudflare_module and NUXT_HUB_D1_DATABASE_ID set.
  hub: {
    db: {
      dialect: 'sqlite',
      connection: { databaseId: process.env.NUXT_HUB_D1_DATABASE_ID },
    },
  },

  typescript: {
    strict: true,
  },
  hooks: {
    // nuxt-ai-ready keeps sitemap.md in a build cache, so a build after a staging build on the same
    // machine would list the draft pages. Production starts that cache afresh.
    ready(nuxt) {
      if (!legalDrafts) rmSync(join(nuxt.options.buildDir, 'cache', 'ai-ready'), { recursive: true, force: true })
    },
    'pages:extend'(pages) {
      if (legalDrafts) return
      const keep = pages.filter(page => !page.path.startsWith('/legal'))
      pages.splice(0, pages.length, ...keep)
    },
  },

  eslint: {
    config: {
      stylistic: true,
    },
  },

  fonts: {
    families: [
      { name: 'Atkinson Hyperlegible', provider: 'google', weights: [400, 700] },
      { name: 'Spline Sans Mono', provider: 'google', weights: [400, 500] },
    ],
  },

  i18n: {
    defaultLocale: 'en-GB',
    strategy: 'prefix_except_default',
    baseUrl: siteUrl,
    // No language detection: it sets the i18n_redirected cookie on every visitor, and the site promises
    // to set no cookies (see the privacy notes in reeve-site#10). Turn it on with a cookie-free setting,
    // and a privacy review, when a second locale arrives.
    detectBrowserLanguage: false,
    locales: [
      { code: 'en-GB', language: 'en-GB', name: 'English (UK)', file: 'en-GB.json' },
    ],
  },

  llms: {
    domain: siteUrl,
    title: 'Reeve',
    description: 'Moderation for a single Discord community: cases, reports, tickets and appeals, with AI that may only take small actions a person can undo.',
  },

  // OG images are switched on when the page designs are built.
  ogImage: {
    enabled: false,
  },

  security: {
    headers: {
      contentSecurityPolicy: {
        // Fonts are self-hosted and there are no third-party styles.
        'style-src': ['\'self\'', '\'unsafe-inline\''],
        'font-src': ['\'self\'', 'data:'],
      },
    },
    // Nuxt 4.6 builds with oxc, which ignores this option's esbuild setting.
    removeLoggers: false,
  },

  sitemap: {
    zeroRuntime: true,
  },
})
