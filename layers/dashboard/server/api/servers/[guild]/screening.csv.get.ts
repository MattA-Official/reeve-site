// The Screening tab's usage rows as a CSV download (?days= 1, 7 or 31). Counts only.
import { createError, defineEventHandler, getQuery, getRouterParam } from 'nuxt/server'
import { callRuntime, controlLink } from '../../../../../../server/utils/runtime'
import { ledgerCsv, spanFrom, spanRange } from '../../../../../../server/utils/screening'
import { guildParam, runtimeFailure } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const span = spanFrom(getQuery(event).days ?? '7')
  if (span === null) throw createError({ status: 400, statusText: 'days' })
  await requireManager(event, guild)
  const { from, to } = spanRange(span, new Date())
  const link = controlLink(event)
  const counts = await callRuntime(() => link.screening(guild, from, to)).catch(runtimeFailure)
  event.res.headers.set('content-type', 'text/csv; charset=utf-8')
  event.res.headers.set('content-disposition', `attachment; filename="reeve-screening-usage-${guild}-${from}-to-${to}.csv"`)
  event.res.headers.set('cache-control', 'no-store')
  return ledgerCsv(counts.ledger)
})
