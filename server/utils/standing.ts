// What the runtime needs to know when Reeve joins a server (Warden build plan R9): whether the server has
// a trial or a subscription. Without one, the runtime posts set-up instructions with a link to the
// dashboard and, once billing is live, leaves after a grace period. Only the state, never a person.
import { eq } from 'drizzle-orm'
import type { ServerState } from '../db/schema/control'
import { servers } from '../db/schema/control'
import type { BatchDatabase } from './config-store'

// `unknown`: nobody has signed it up. `onboarding`: signed up, no trial or subscription yet. `subscribed`:
// a trial or a subscription, in any state where the bot runs. `removed`: removed from Reeve.
export type Standing = 'unknown' | 'onboarding' | 'subscribed' | 'removed'

const SUBSCRIBED: readonly ServerState[] = ['trial', 'active', 'grace', 'limited', 'past_due', 'cancelled']

export function standingOf(state: ServerState | undefined): Standing {
  if (state === undefined) return 'unknown'
  if (state === 'onboarding') return 'onboarding'
  if (state === 'pending_deletion' || state === 'deleted') return 'removed'
  return SUBSCRIBED.includes(state) ? 'subscribed' : 'unknown'
}

export async function serverStanding(db: BatchDatabase, guild: string): Promise<Standing> {
  const [row] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  return standingOf(row?.state)
}
