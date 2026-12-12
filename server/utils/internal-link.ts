// The runtime's calls to /api/internal/** (hosted build plan C3; contract in the project's
// hosting/c3-c4-contract.md). They arrive by service binding, but the site is public, so each one is also
// signed with INTERNAL_LINK_SECRET, a Worker secret shared with the runtime:
//
//   x-reeve-signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of `${t}.${METHOD}.${path}.${sha256hex(body)}`>
//
// A signature more than five minutes from now is refused, so a captured request can't be replayed later.

export const SIGNATURE_HEADER = 'x-reeve-signature'
export const REQUEST_ID_HEADER = 'x-reeve-request-id'
export const MAX_SKEW_SECONDS = 300

const encoder = new TextEncoder()

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(body: string): Promise<string> {
  const data = encoder.encode(body)
  return hex(await crypto.subtle.digest('SHA-256', data))
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)))
}

// Compares without stopping at the first difference.
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return difference === 0
}

export interface SignedRequest {
  method: string
  path: string
  body: string
}

// The header value for a request, as the runtime makes it. Here for tests and for the site's own calls.
export async function signRequest(secret: string, request: SignedRequest, now: number): Promise<string> {
  const t = Math.floor(now / 1000)
  const message = `${t}.${request.method.toUpperCase()}.${request.path}.${await sha256Hex(request.body)}`
  return `t=${t},v1=${await hmacHex(secret, message)}`
}

// Whether the header is a valid, recent signature of this request. Any problem is just false: the caller
// answers 401 without saying why.
export async function verifySignature(secret: string, header: string | undefined, request: SignedRequest, now: number): Promise<boolean> {
  if (!secret || secret.length < 32 || !header) return false
  const parts = new Map(header.split(',').map((part) => {
    const index = part.indexOf('=')
    return [part.slice(0, index).trim(), part.slice(index + 1).trim()] as const
  }))
  const t = Number(parts.get('t'))
  const given = parts.get('v1')
  if (!Number.isInteger(t) || !given || !/^[0-9a-f]{64}$/.test(given)) return false
  if (Math.abs(Math.floor(now / 1000) - t) > MAX_SKEW_SECONDS) return false
  const expected = (await signRequest(secret, request, t * 1000)).split('v1=')[1] ?? ''
  return sameText(expected, given)
}

// A Discord guild ID, as the routes take it.
export const SNOWFLAKE = /^[1-9]\d{16,19}$/

// A runtime request ID: what makes a retried call idempotent.
export const REQUEST_ID = /^[\w-]{8,64}$/
