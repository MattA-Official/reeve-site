// Whether Reeve has launched. One switch for the whole site: app.config.ts reads it for the header,
// badges and prices, and nuxt.config.ts reads it (through dashboardSwitches) to turn the dashboard and
// open sign-up on in production, so the site never sends people to a dashboard that is still off.
export const launched = false

// The dashboard's two switches for a deploy, written as Worker variables by nuxt.config.ts. The dashboard
// runs on staging, and on production once Reeve has launched. An empty allowlist lets everyone sign in
// only on a launched production (maySignIn in layers/dashboard/server/utils/discord-auth.ts); staging,
// local and CI builds stay closed, so a lost variable never opens a test deploy.
export function dashboardSwitches(environment: string, isLaunched: boolean) {
  const live = environment === 'production' && isLaunched
  return {
    NUXT_DASHBOARD_ENABLED: environment === 'staging' || live ? 'true' : 'false',
    NUXT_DASHBOARD_OPEN_SIGN_UP: live ? 'true' : 'false',
  }
}
