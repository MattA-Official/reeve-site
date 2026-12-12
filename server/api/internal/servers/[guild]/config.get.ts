// The live config bundle, for a server worker that lost its copy (C4).
import { db } from 'hub:db'

export default defineEventHandler(async (event) => {
  const { guild } = await requireRuntime(event)
  const live = await liveConfig(db, guild)
  if (!live) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return live
})
