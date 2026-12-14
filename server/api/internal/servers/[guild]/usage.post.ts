// A server's totals for one hour, per source (C5), with learned triage's counts and the runtime's own
// Workers AI counts (S7). Each row replaces that hour's total, so a report sent again changes nothing.
// Counts only, never content.
import { db } from 'hub:db'
import { parseUsageReport } from '../../../../utils/usage-report'

export default defineEventHandler(async (event) => {
  const { guild, body, requestId } = await requireRuntime(event)
  if (!requestId) throw createError({ statusCode: 400, statusMessage: 'Send x-reeve-request-id' })
  const report = parseUsageReport(body, Date.now())
  if ('problem' in report) throw createError({ statusCode: 400, statusMessage: report.problem })
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  await recordUsage(db, guild, report.hour, report.rows, report.runtime)
  setResponseStatus(event, 204)
  return null
})
