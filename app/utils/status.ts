// The status page's sums (hosted build plan O2): a bar per day for the last 60 days and a summary per
// component, from the hand-kept log in content/en-GB/status/status.json.

export const STATUS_COMPONENTS = ['discord', 'screening', 'review', 'website', 'payments'] as const
export type StatusComponent = typeof STATUS_COMPONENTS[number]
export type ComponentState = 'working' | 'paused'

export interface Incident {
  id: string
  // When it started and ended (ISO 8601). No end while it is still going on.
  start: string
  end?: string | null
  // The components it paused. Empty for maintenance that interrupted nothing.
  components: StatusComponent[]
  title: string
  // Empty while it is still going on.
  outcome?: 'resolved' | 'completed' | null
  body: string
}

export interface StatusLog {
  updatedAt: string
  components: Record<StatusComponent, ComponentState>
  incidents: Incident[]
}

export const STATUS_DAYS = 60
const DAY_MS = 24 * 60 * 60 * 1000

const dayStart = (time: number) => Math.floor(time / DAY_MS) * DAY_MS

// The incidents within the window ending at `until`, newest first.
export function recentIncidents(log: StatusLog, until = Date.parse(log.updatedAt)): Incident[] {
  const from = dayStart(until) - (STATUS_DAYS - 1) * DAY_MS
  return log.incidents
    .filter(incident => (incident.end ? Date.parse(incident.end) : until) >= from && Date.parse(incident.start) <= until)
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start))
}

// One entry per UTC day, oldest first, ending on the day of `until`: true where the component was paused.
export function pausedDays(log: StatusLog, component: StatusComponent, until = Date.parse(log.updatedAt)): boolean[] {
  const last = dayStart(until)
  const spans = recentIncidents(log, until)
    .filter(incident => incident.components.includes(component))
    .map(incident => [Date.parse(incident.start), incident.end ? Date.parse(incident.end) : until] as const)
  return Array.from({ length: STATUS_DAYS }, (_, i) => {
    const day = last - (STATUS_DAYS - 1 - i) * DAY_MS
    return spans.some(([start, end]) => start < day + DAY_MS && end >= day)
  })
}

export type Duration = { unit: 'minutes' | 'hours' | 'days', n: number }

// A pause's length in the largest whole unit that fits, at least one minute.
export function durationOf(incident: Incident, until: number): Duration {
  const ms = Math.max(0, (incident.end ? Date.parse(incident.end) : until) - Date.parse(incident.start))
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 120) return { unit: 'minutes', n: minutes }
  const hours = Math.round(minutes / 60)
  if (hours < 48) return { unit: 'hours', n: hours }
  return { unit: 'days', n: Math.round(hours / 24) }
}

export type Summary = { kind: 'none' } | { kind: 'once', duration: Duration } | { kind: 'many', count: number }

export function summaryFor(log: StatusLog, component: StatusComponent, until = Date.parse(log.updatedAt)): Summary {
  const pauses = recentIncidents(log, until).filter(incident => incident.components.includes(component))
  if (pauses.length === 0) return { kind: 'none' }
  if (pauses.length === 1) return { kind: 'once', duration: durationOf(pauses[0]!, until) }
  return { kind: 'many', count: pauses.length }
}

// Paused if any component the page shows is paused now.
export function allWorking(log: StatusLog, shown: readonly StatusComponent[]): boolean {
  return shown.every(component => log.components[component] === 'working')
}
