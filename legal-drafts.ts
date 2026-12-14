// The legal pages are drafts for Matt and legal advice. Only staging and local or CI builds (not built
// for Cloudflare, and not in Workers Builds) include them; any other Cloudflare build, production included, leaves them out.
// Read by nuxt.config.ts (route, prerender) and content.config.ts (content), so both agree.
export const includeLegalDrafts = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.REEVE_ENVIRONMENT?.trim() === 'staging'
  || !((env.NITRO_PRESET?.startsWith('cloudflare') ?? false) || Boolean(env.WORKERS_CI))
