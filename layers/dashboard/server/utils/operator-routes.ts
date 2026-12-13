// Shared steps for the operator routes (C7).
import { createError } from 'nuxt/server'
import { db } from 'hub:db'
import { eq } from 'drizzle-orm'
import { servers } from '../../../../server/db/schema/control'
import type { OperatorAction } from '../../../../server/utils/operator-store'

// Every change needs a reason in words, kept in the audit log.
export function reasonFrom(body: unknown): string {
  const reason = (body as { reason?: unknown } | null)?.reason
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 500) throw createError({ status: 400, statusText: 'Give a reason' })
  return reason.trim()
}

// The server's state and suspension, or 404 when there is no such server.
export async function knownServer(guild: string): Promise<{ state: string, suspendedAt: Date | null }> {
  const [server] = await db.select({ state: servers.state, suspendedAt: servers.suspendedAt }).from(servers).where(eq(servers.id, guild))
  if (!server) throw createError({ status: 404, statusText: 'Not found' })
  return server
}

// Grants and exports make no sense for a server that is gone (and grants none once deletion has started).
export function refuseIfGone(state: string, alsoPending: boolean): void {
  if (state === 'deleted' || (alsoPending && state === 'pending_deletion')) throw createError({ status: 409, statusText: 'Server deleted or being deleted' })
}

export function actionBy(operatorId: string, reason: string): OperatorAction {
  return { operatorId, reason, now: new Date() }
}
