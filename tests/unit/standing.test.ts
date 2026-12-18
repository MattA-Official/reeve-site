import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { describe, expect, it } from 'vitest'
import { SERVER_STATES, servers } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { serverStanding, standingOf } from '../../server/utils/standing'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-20T12:00:00Z')

describe('a server\'s standing for the runtime', () => {
  it('maps every state', () => {
    const seen = Object.fromEntries(SERVER_STATES.map(state => [state, standingOf(state)]))
    expect(seen).toEqual({
      onboarding: 'onboarding',
      trial: 'subscribed',
      active: 'subscribed',
      grace: 'subscribed',
      limited: 'subscribed',
      past_due: 'subscribed',
      cancelled: 'subscribed',
      pending_deletion: 'removing',
      deleted: 'removed',
    })
    expect(standingOf(undefined)).toBe('unknown')
  })

  it('reads the servers table', async () => {
    const client = createClient({ url: ':memory:' })
    for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
      for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
    }
    const db = drizzle(client) as unknown as BatchDatabase
    await db.insert(servers).values({ id: '123456789012345678', name: 'The Reading Room', state: 'trial', createdAt: now, updatedAt: now })
    expect(await serverStanding(db, '123456789012345678')).toBe('subscribed')
    expect(await serverStanding(db, '223456789012345678')).toBe('unknown')
  })
})
