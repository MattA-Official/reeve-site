// One rule for every /api route that changes data: browsers may only send it from this site. Routes called
// by other services are listed in SIGNED_ROUTE_PREFIXES and check their own signatures instead.
export default defineEventHandler((event) => {
  const path = getRequestURL(event).pathname
  if (!needsSameOrigin(event.method, path)) return
  const crossSite = isCrossSite({
    fetchSite: getRequestHeader(event, 'sec-fetch-site'),
    origin: getRequestHeader(event, 'origin'),
    host: getRequestHeader(event, 'host'),
  })
  if (crossSite) throw createError({ statusCode: 403, statusMessage: 'Cross-site requests are not accepted' })
})
