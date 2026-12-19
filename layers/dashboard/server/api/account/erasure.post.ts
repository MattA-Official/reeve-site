// Deletes the signed-in person's own dashboard account and their customer at Stripe
// (server/utils/account-erasure.ts), then signs them out. Refused while they pay for a running plan.
// Reeve stays in their servers: another manager can take a server on by signing it up again.
import { createError, defineEventHandler, setResponseStatus, useRuntimeConfig } from 'nuxt/server'
import { db } from 'hub:db'
import { eraseAccount } from '../../../../../server/utils/account-erasure'
import { StripeError } from '../../../../../server/utils/stripe'
import { billingStripe } from '../../../../../server/utils/stripe-config'
import { endDashboardSession, requireAccount } from '../../utils/dashboard-session'
import { revokeToken } from '../../utils/discord-auth'
import { guildCache } from '../../utils/guild-cache'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  let outcome
  try {
    outcome = await eraseAccount(db, billingStripe(), account.userId)
  }
  catch (error) {
    if (error instanceof StripeError) throw createError({ status: 502, statusText: 'Stripe did not respond. Nothing has changed', data: { error: 'stripe' } })
    throw error
  }
  if (outcome === 'live_plan') throw createError({ status: 409, statusText: 'You have a plan or free trial that is still running', data: { error: outcome } })
  if (outcome === 'stripe_unavailable') throw createError({ status: 503, statusText: 'Your account can\'t be deleted here yet', data: { error: outcome } })
  // Erased, or already gone: either way, sign out as sign-out does.
  guildCache.forget(account.userId)
  const { clientId, clientSecret } = useRuntimeConfig().discord
  if (clientId && clientSecret) await revokeToken({ clientId, clientSecret, token: account.accessToken })
  await endDashboardSession(event)
  setResponseStatus(event, 204)
  return null
})
