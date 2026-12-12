// Whether a browser sent this request on another site's behalf. Browsers say where a request came from
// (Sec-Fetch-Site, Origin): anything they mark as cross-site, or whose origin isn't this host, counts.
// Clients that aren't browsers send neither header and are left to each route's own checks.
export function isCrossSite(headers: { fetchSite?: string, origin?: string, host?: string }): boolean {
  if (headers.fetchSite && headers.fetchSite !== 'same-origin') return true
  if (headers.origin && headers.host) {
    try {
      return new URL(headers.origin).host !== headers.host
    }
    catch {
      return true
    }
  }
  return false
}

// Routes that change data but are called by other services, not browsers. Each must prove who is calling
// with a signature of its own (Stripe's signed webhooks, the runtime's signed header) before it does anything.
export const SIGNED_ROUTE_PREFIXES = ['/api/stripe/', '/api/internal/'] as const

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Whether the same-origin rule applies: every /api request that can change data, except the signed routes.
export function needsSameOrigin(method: string, path: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false
  if (!path.startsWith('/api/')) return false
  return !SIGNED_ROUTE_PREFIXES.some(prefix => path.startsWith(prefix))
}
