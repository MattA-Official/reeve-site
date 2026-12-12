// Shared steps for the operator routes (C7).
import { createError } from 'nuxt/server'
import { db } from 'hub:db'
import { serverExists } from '../../../../server/utils/config-store'
import type { OperatorAction } from '../../../../server/utils/operator-store'

// Every change needs a reason in words, kept in the audit log.
export function reasonFrom(body: unknown): string {
  const reason = (body as { reason?: unknown } | null)?.reason
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 500) throw createError({ status: 400, statusText: 'Give a reason' })
  return reason.trim()
}

export async function knownServer(guild: string): Promise<void> {
  if (!await serverExists(db, guild)) throw createError({ status: 404, statusText: 'Not found' })
}

export function actionBy(operatorId: string, reason: string): OperatorAction {
  return { operatorId, reason, now: new Date() }
}
