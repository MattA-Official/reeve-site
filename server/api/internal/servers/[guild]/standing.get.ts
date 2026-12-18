// Whether a server Reeve has just joined has a trial or a subscription (Warden build plan R9).
import { db } from 'hub:db'

export default defineEventHandler(async (event) => {
  const { guild } = await requireRuntime(event)
  return { standing: await serverStanding(db, guild) }
})
