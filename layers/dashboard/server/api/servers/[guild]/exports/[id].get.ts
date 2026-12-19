// Download one of a server's exports (R11 part 2). The person's access is asked of Discord again now, not
// taken from the last minute's answer: an export holds the server's records, and someone who lost owner or
// Administrator since asking must not get it. Streamed from the runtime; never stored or logged here.
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { downloadable } from '../../../../../../../server/utils/export-jobs'
import { callRuntime, controlLink, RuntimeError } from '../../../../../../../server/utils/runtime'
import { guildParam } from '../../../../utils/config-routes'
import { requireManager } from '../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(id) || id < 1) throw createError({ status: 404, statusText: 'Not found' })
  await requireManager(event, guild, 'admin', { fresh: true })
  const row = await downloadable(db, guild, id, new Date())
  if (!row) throw createError({ status: 404, statusText: 'Not found' })
  let file: { body: ReadableStream, bytes: number }
  try {
    file = await callRuntime(() => controlLink(event).readExport(guild, row.objectKey))
  }
  catch (error) {
    if (error instanceof RuntimeError && error.kind === 'not_found') throw createError({ status: 404, statusText: 'Not found' })
    throw createError({ status: 503, statusText: 'The export can\'t be fetched just now' })
  }
  return new Response(file.body, {
    headers: {
      'content-type': 'application/zip',
      'content-length': String(file.bytes),
      'content-disposition': `attachment; filename="reeve-export-${guild}-${id}.zip"`,
      'cache-control': 'no-store',
    },
  })
})
