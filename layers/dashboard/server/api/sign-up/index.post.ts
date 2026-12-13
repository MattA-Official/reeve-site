// Sign a server up (D5): checks with Discord that the person manages it, writes it as `onboarding`, and
// tells the runtime about it with a starter configuration, and answers with the link that adds the bot. The plan is checked but not stored: with payment stubbed there is
// no subscription to put it on.
import { createError, defineEventHandler, readBody, setResponseStatus, useRuntimeConfig } from 'nuxt/server'
import { db } from 'hub:db'
import { planSettings } from '../../../../../server/utils/meter-settings'
import { DRAFT_PLANS } from '../../../../../server/utils/plans'
import { callRuntime, controlLink } from '../../../../../server/utils/runtime'
import { installUrl, liveOrStarter, registerServer } from '../../../../../server/utils/sign-up'
import { guildParam, runtimeFailure } from '../../utils/config-routes'
import { manageableNow, requireAccount } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const body = await readBody(event).catch(() => null) as { guild?: unknown, plan?: unknown } | null
  const guildId = guildParam(body?.guild)
  const plans = planSettings() ?? DRAFT_PLANS
  if (typeof body?.plan !== 'string' || !plans.some(plan => plan.key === body.plan)) throw createError({ status: 400, statusText: 'Choose a plan' })
  const guild = (await manageableNow(event, account)).find(candidate => candidate.id === guildId)
  if (!guild) throw createError({ status: 403, statusText: 'You do not manage this server' })
  const clientId = (useRuntimeConfig().discord as { clientId?: string }).clientId
  if (!clientId) throw createError({ status: 503, statusText: 'Sign-up is not set up' })
  const answer = await registerServer(db, guild, account.userId, new Date())
  if (answer === 'taken' || answer === 'removed') {
    setResponseStatus(event, 409)
    return { error: answer }
  }
  // Provisioning is safe to repeat: it stores the live bundle, so a sign-up that failed here can be retried.
  const bundle = await liveOrStarter(db, guild.id, account.userId, new Date())
  const link = controlLink(event)
  try {
    const provisioned = await callRuntime(() => link.provision(guild.id, bundle))
    // Already provisioned (a retried sign-up, or a server set up by hand on staging). Site versions only go
    // up, so push the live bundle only when the bot runs nothing or an older version. When the bot is ahead,
    // a /config set landed that the site hasn't recorded yet: leave it alone.
    if (provisioned.already) {
      const running = provisioned.configVersion ?? null
      if (running === null || running < bundle.version) {
        const pushed = await callRuntime(() => link.pushConfig(guild.id, bundle, running))
        if (!pushed.applied) console.warn('sign-up: config push not applied', { guild: guild.id, reason: pushed.reason, current: pushed.current })
      }
      else if (running > bundle.version) {
        console.warn('sign-up: bot is ahead of the site', { guild: guild.id, running, site: bundle.version })
      }
    }
  }
  catch (error) {
    runtimeFailure(error)
  }
  setResponseStatus(event, answer === 'registered' ? 201 : 200)
  return { installUrl: installUrl(clientId, guild.id) }
})
