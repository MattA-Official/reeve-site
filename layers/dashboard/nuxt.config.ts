// The owner dashboard for hosted Reeve (Warden's hosted build plan, parts C2 and D). Nuxt registers every
// folder in layers/ by itself, so this layer needs no `extends` in the root config.
//
// Everything here is off unless NUXT_DASHBOARD_ENABLED is true. Production stays off until the dashboard's
// pages, its privacy notice and the domain exist; staging turns it on.
export default defineNuxtConfig({
  runtimeConfig: {
    dashboard: {
      enabled: false,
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
    // Sign-in answers change with the session, so no cache may keep them.
    '/api/auth/**': { headers: { 'cache-control': 'no-store' } },
  },
})
