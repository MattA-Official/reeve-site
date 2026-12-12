// Checks that a /api/internal request comes from the runtime, and reads its body. Every internal route
// calls this first and does nothing before it returns.
import type { H3Event } from 'h3'
import { REQUEST_ID, REQUEST_ID_HEADER, SIGNATURE_HEADER, SNOWFLAKE, verifySignature } from './internal-link'

// Bundles are small text files; anything bigger is refused before it is hashed.
const MAX_BODY_BYTES = 512 * 1024

export async function requireRuntime(event: H3Event): Promise<{ guild: string, body: unknown, requestId?: string }> {
  const secret = String(useRuntimeConfig(event).internalLinkSecret ?? '')
  // The signature covers the path, not a query, so no internal route takes one.
  const url = getRequestURL(event)
  if (url.search) throw createError({ statusCode: 400, statusMessage: 'No query' })
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_BODY_BYTES) throw createError({ statusCode: 413, statusMessage: 'Too large' })
  // GET has no body, and h3 refuses to read one.
  const raw = event.method === 'GET' ? '' : ((await readRawBody(event, 'utf8')) ?? '')
  if (raw.length > MAX_BODY_BYTES) throw createError({ statusCode: 413, statusMessage: 'Too large' })
  const signed = await verifySignature(secret, getRequestHeader(event, SIGNATURE_HEADER), {
    method: event.method,
    path: url.pathname,
    body: raw,
  }, Date.now())
  // Nothing about why: a caller without the secret learns nothing.
  if (!signed) throw createError({ statusCode: 401, statusMessage: 'Unauthorised' })

  const guild = getRouterParam(event, 'guild') ?? ''
  if (!SNOWFLAKE.test(guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  let body: unknown = null
  if (raw) {
    try {
      body = JSON.parse(raw)
    }
    catch {
      throw createError({ statusCode: 400, statusMessage: 'Send JSON' })
    }
  }
  const requestId = getRequestHeader(event, REQUEST_ID_HEADER)
  if (requestId !== undefined && !REQUEST_ID.test(requestId)) throw createError({ statusCode: 400, statusMessage: 'Bad request ID' })
  return { guild, body, requestId }
}
