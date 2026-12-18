// Checks the Stripe-Signature header on a webhook (hosted build plan B3), as Stripe documents it: an HMAC
// SHA-256 of `<timestamp>.<raw body>` with the endpoint's signing secret, in one or more `v1=` entries, and
// a timestamp no more than five minutes old, so a captured delivery can't be replayed later.
const encoder = new TextEncoder()

export const SIGNATURE_TOLERANCE_SECONDS = 300

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)))
  return [...signature].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

// Compares in time that doesn't depend on where the strings first differ.
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let difference = 0
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return difference === 0
}

export async function verifyStripeSignature(payload: string, header: string | undefined | null, secret: string, nowMs: number, toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS): Promise<boolean> {
  if (!header || !secret) return false
  let timestamp: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = part.split('=', 2).map(each => each.trim())
    if (key === 't' && value && /^\d+$/.test(value)) timestamp = Number(value)
    else if (key === 'v1' && value) signatures.push(value)
  }
  if (timestamp === null || !signatures.length) return false
  if (Math.abs(nowMs / 1000 - timestamp) > toleranceSeconds) return false
  const expected = await hmacHex(secret, `${timestamp}.${payload}`)
  return signatures.some(signature => sameText(signature, expected))
}

// Builds a header the way Stripe does. For tests and the local webhook fixtures only.
export async function signStripePayload(payload: string, secret: string, timestampSeconds: number): Promise<string> {
  return `t=${timestampSeconds},v1=${await hmacHex(secret, `${timestampSeconds}.${payload}`)}`
}
