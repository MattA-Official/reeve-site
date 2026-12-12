// The next lease of units for a server's bot, settling the last one (C5). Idempotent by
// x-reeve-request-id: a retry gets the same lease. Contract: hosting/c3-c4-contract.md, section 7.
import { db } from 'hub:db'

export default defineEventHandler(async (event) => {
  const { guild, body, requestId } = await requireRuntime(event)
  if (!requestId) throw createError({ statusCode: 400, statusMessage: 'Send x-reeve-request-id' })
  const settle = (body as { settle?: unknown } | null)?.settle
  let parsed: { id: string, unitsReturned: number } | undefined
  if (settle !== undefined && settle !== null) {
    const { id, unitsReturned } = settle as { id?: unknown, unitsReturned?: unknown }
    if (typeof id !== 'string' || id.length > 64 || !Number.isInteger(unitsReturned) || (unitsReturned as number) < 0) {
      throw createError({ statusCode: 400, statusMessage: 'settle' })
    }
    parsed = { id, unitsReturned: unitsReturned as number }
  }
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  try {
    return await issueLease(db, guild, { requestId, settle: parsed }, meterSettings(), new Date())
  }
  catch (error) {
    if (error instanceof MeterBusy) throw createError({ statusCode: 503, statusMessage: 'Try again' })
    throw error
  }
})
