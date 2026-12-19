// The owner dashboard for hosted Reeve (Warden's hosted build plan, parts C2 and D). Nuxt registers every
// folder in layers/ by itself, so this layer needs no `extends` in the root config.
//
// Everything here is off unless NUXT_DASHBOARD_ENABLED is true. Production stays off until the dashboard's
// pages, its privacy notice and the domain exist; staging turns it on.
export default defineNuxtConfig({
  runtimeConfig: {
    dashboard: {
      enabled: false,
      // Discord user IDs allowed to sign in, comma-separated (NUXT_DASHBOARD_ALLOWED_USERS). When set,
      // nobody else is let in or recorded. When empty, everyone may sign in only if openSignUp is true.
      allowedUsers: '',
      // Whether an empty allowlist lets everyone sign in (NUXT_DASHBOARD_OPEN_SIGN_UP). The build sets it
      // on a launched production only (launch.ts), so staging, local and CI stay closed. See maySignIn.
      openSignUp: false,
      // Discord user IDs of Reeve's own operators (NUXT_DASHBOARD_OPERATORS), who may use /api/operator.
      // Each must also be able to sign in. Everyone else gets 404 there.
      operators: '',
    },
    // A Discord application's OAuth2 client. Set with NUXT_DISCORD_CLIENT_ID, NUXT_DISCORD_CLIENT_SECRET and
    // NUXT_DISCORD_REDIRECT_URI. The redirect is the full URL of /api/auth/callback on this deploy, and must
    // be listed under the application's OAuth2 redirects. The secret is a Worker secret, never a variable.
    discord: {
      clientId: '',
      clientSecret: '',
      redirectUri: '',
    },
  },

  routeRules: {
    // The Configuration tab runs Warden's own config checks as WebAssembly (Warden ADR 0041), loaded from
    // this site. Compiling it needs 'wasm-unsafe-eval'; plain eval stays blocked. The rest is the default.
    '/dashboard/configuration': {
      security: {
        headers: {
          contentSecurityPolicy: {
            'script-src': ['\'self\'', 'https:', '\'unsafe-inline\'', '\'strict-dynamic\'', '\'nonce-{{nonce}}\'', '\'wasm-unsafe-eval\''],
          },
        },
      },
    },
    // Sign-in answers change with the session, so no cache may keep them.
    '/api/auth/**': { headers: { 'cache-control': 'no-store' } },
    // Starting sign-in and the callback (which calls Discord) are rate limited by IP like the beta form.
    // Checking the session is not: pages check it on every load, and sharing its bucket would lock a
    // visitor out of signing in. Cloudflare's own header is used on Workers; X-Forwarded-For can be forged.
    // Operator admin (C7): never cached, and rate limited by IP.
    '/api/operator/**': {
      headers: { 'cache-control': 'no-store' },
      security: {
        rateLimiter: {
          tokensPerInterval: 120,
          interval: 600_000,
          ipHeader: process.env.NITRO_PRESET?.startsWith('cloudflare') ? 'cf-connecting-ip' : undefined,
        },
      },
    },
    ...Object.fromEntries(['/api/auth/discord', '/api/auth/callback', '/api/auth/sign-out', '/api/account/erasure'].map(route => [route, {
      headers: { 'cache-control': 'no-store' },
      security: {
        rateLimiter: {
          tokensPerInterval: 20,
          interval: 600_000,
          ipHeader: process.env.NITRO_PRESET?.startsWith('cloudflare') ? 'cf-connecting-ip' : undefined,
        },
      },
    }])),
    // Making channels (the Setup section's "Create the missing channels") is a Discord write the bot
    // doesn't rate limit, so it has its own, tighter bucket: one Setup run is at most 17 channels. This is
    // best effort: nuxt-security counts per IP in each Worker isolate's memory, not per server. A per-server
    // cap in the runtime is tracked as follow-up work.
    '/api/servers/*/config/channel': {
      headers: { 'cache-control': 'no-store' },
      security: {
        rateLimiter: {
          tokensPerInterval: 40,
          interval: 600_000,
          ipHeader: process.env.NITRO_PRESET?.startsWith('cloudflare') ? 'cf-connecting-ip' : undefined,
        },
      },
    },
    // Each call asks Discord for the person's servers and may start a bot to check a config, or (sign-up)
    // provision one. The person's own account (its running plans, and deleting it) is per person too.
    ...Object.fromEntries(['/api/servers/**', '/api/sign-up', '/api/sign-up/**', '/api/account'].map(route => [route, {
      headers: { 'cache-control': 'no-store' },
      security: {
        rateLimiter: {
          tokensPerInterval: 60,
          interval: 600_000,
          ipHeader: process.env.NITRO_PRESET?.startsWith('cloudflare') ? 'cf-connecting-ip' : undefined,
        },
      },
    }])),
  },
})
