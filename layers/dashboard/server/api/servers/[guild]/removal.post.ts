// Remove Reeve from a server: stops its bot and starts the 30 days before its data is deleted (D4). Only for
// a server with nothing to pay for; a plan is cancelled first.
import { defineEventHandler, getRouterParam, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { requestRemoval } from '../../../../../../server/utils/owner-data'
import { callRuntime, controlLink } from '../../../../../../server/utils/runtime'
import { guildParam, runtimeFailure } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account } = await requireManager(event, guild, 'admin')
  const link = controlLink(event)
  let answer
  try {
    answer = await requestRemoval(db, guild, account.userId, new Date(), () => callRuntime(() => link.suspend(guild)))
  }
  catch (error) {
    runtimeFailure(error)
  }
  if ('started' in answer) {
    setResponseStatus(event, 202)
    return { deletesOn: answer.started }
  }
  setResponseStatus(event, 409)
  return answer.refused === 'paid_time_left' ? { error: answer.refused, until: answer.until } : { error: answer.refused }
})
