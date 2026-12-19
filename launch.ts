// Whether Reeve has launched. One switch for the whole site: app.config.ts reads it for the header,
// badges and prices, and nuxt.config.ts reads it to turn the dashboard and open sign-up on in production,
// so the site never sends people to a dashboard that is still off.
export const launched = false
