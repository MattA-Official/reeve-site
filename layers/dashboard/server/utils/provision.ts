// Tells the runtime about a newly signed-up server with its live configuration (or the starter), and gives
// the link that adds the bot (D5). Safe to repeat: a server already provisioned keeps what it runs unless
// the site holds a newer version.
import { createError, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/schema'
import { db } from 'hub:db'
import { callRuntime, controlLink } from '../../../../server/utils/runtime'
import { installUrl, liveOrStarter } from '../../../../server/utils/sign-up'
import { runtimeFailure } from './config-routes'

export function discordClientId(): string {
  const clientId = (useRuntimeConfig().discord as { clientId?: string }).clientId
  if (!clientId) throw createError({ status: 503, statusText: 'Sign-up is not set up' })
  return clientId
}

export async function provisionAndLink(event: RequestEvent, guild: string, accountId: string): Promise<string> {
  const clientId = discordClientId()
  const bundle = await liveOrStarter(db, guild, accountId, new Date())
  const link = controlLink(event)
  try {
    const provisioned = await callRuntime(() => link.provision(guild, bundle))
    // Already provisioned (a retried sign-up, or a server set up by hand on staging). Site versions only go
    // up, so push the live bundle only when the bot runs nothing or an older version. When the bot is ahead,
    // a /config set landed that the site hasn't recorded yet: leave it alone.
    if (provisioned.already) {
      const running = provisioned.configVersion ?? null
      if (running === null || running < bundle.version) {
        const pushed = await callRuntime(() => link.pushConfig(guild, bundle, running))
        if (!pushed.applied) console.warn('sign-up: config push not applied', { guild, reason: pushed.reason, current: pushed.current })
      }
      else if (running > bundle.version) {
        console.warn('sign-up: bot is ahead of the site', { guild, running, site: bundle.version })
      }
    }
  }
  catch (error) {
    runtimeFailure(error)
  }
  return installUrl(clientId, guild)
}
