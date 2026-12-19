import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, adminAudit, lifecycleEvents, plans, serverManagers, servers, subscriptions } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { eraseAccount, eraseIdleAccounts, runningPlans } from '../../server/utils/account-erasure'
import { DRAFT_PLANS, syncPlans } from '../../server/utils/plans'
import { StripeError } from '../../server/utils/stripe'
import { FakeStripe } from '../fixtures/stripe/fake'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const guild = '123456789012345678'
const owner = '366652352125599744'
const manager = '466652352125599744'

let db: BatchDatabase
let stripe: FakeStripe

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await syncPlans(db, DRAFT_PLANS, now)
  stripe = new FakeStripe()
  const customer = await stripe.call<{ id: string }>({ method: 'POST', path: '/v1/customers' })
  await db.insert(accounts).values([
    { id: owner, createdAt: now, lastSeenAt: now, stripeCustomerId: customer.id },
    { id: manager, createdAt: now, lastSeenAt: now },
  ])
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state: 'active', ownerAccountId: owner, createdAt: now, updatedAt: now })
  await db.insert(serverManagers).values([
    { serverId: guild, accountId: owner, isOwner: true, checkedAt: now },
    { serverId: guild, accountId: manager, isOwner: false, checkedAt: now },
  ])
})

const customerOf = async (id: string) => (await db.select().from(accounts).where(eq(accounts.id, id)))[0]?.stripeCustomerId
async function subscribe(status: string) {
  const [plan] = await db.select().from(plans).where(eq(plans.key, 'small'))
  await db.insert(subscriptions).values({ serverId: guild, planId: plan!.id, stripeSubscriptionId: `sub_${status}`, stripeCustomerId: (await customerOf(owner))!, status, cancelAtPeriodEnd: false, updatedAt: now })
}

describe('erasing an account', () => {
  it('deletes the account, what it manages and its Stripe customer, and leaves the server', async () => {
    const customer = (await customerOf(owner))!
    await subscribe('canceled')
    await db.insert(lifecycleEvents).values({ serverId: guild, fromState: 'onboarding', toState: 'active', reason: 'signed up', actorType: 'owner', actorId: owner, at: now })
    expect(await eraseAccount(db, stripe.call, owner)).toBe('erased')
    // The server's records stay, without the person in them.
    expect((await db.select().from(lifecycleEvents))[0]).toMatchObject({ actorType: 'owner', actorId: null, reason: 'signed up' })
    expect((await db.select().from(subscriptions))[0]).toMatchObject({ status: 'canceled', stripeCustomerId: '' })
    expect(stripe.customers.has(customer)).toBe(false)
    expect(await db.select().from(accounts).where(eq(accounts.id, owner))).toHaveLength(0)
    expect(await db.select().from(serverManagers).where(eq(serverManagers.accountId, owner))).toHaveLength(0)
    const [server] = await db.select().from(servers).where(eq(servers.id, guild))
    expect(server).toMatchObject({ id: guild, ownerAccountId: null })
    // The other manager's access is theirs, not the erased account's.
    expect(await db.select().from(serverManagers).where(eq(serverManagers.accountId, manager))).toHaveLength(1)
  })

  it('refuses while the account pays for a running plan, and changes nothing', async () => {
    await subscribe('trialing')
    expect(await eraseAccount(db, stripe.call, owner)).toBe('live_plan')
    expect(await db.select().from(accounts).where(eq(accounts.id, owner))).toHaveLength(1)
    expect(stripe.customers.size).toBe(1)
  })

  it('lists the running plans that block it, with the day one set to end ends', async () => {
    expect(await runningPlans(db, owner)).toEqual([])
    await subscribe('active')
    expect(await runningPlans(db, owner)).toEqual([{ id: guild, name: expect.any(String), endsOn: null }])
    const end = new Date('2027-02-04T00:00:00Z')
    await db.update(subscriptions).set({ cancelAtPeriodEnd: true, currentPeriodEnd: end })
    expect((await runningPlans(db, owner))[0]?.endsOn).toEqual(end)
    expect(await eraseAccount(db, stripe.call, owner)).toBe('live_plan')
    // A manager who doesn't pay has nothing blocking them.
    expect(await runningPlans(db, manager)).toEqual([])
  })

  it('refuses to erase half when Stripe is not set up here', async () => {
    expect(await eraseAccount(db, null, owner)).toBe('stripe_unavailable')
    expect(await db.select().from(accounts).where(eq(accounts.id, owner))).toHaveLength(1)
    // An account that never paid needs no Stripe.
    expect(await eraseAccount(db, null, manager)).toBe('erased')
  })

  it('carries on when the customer is already gone at Stripe, and keeps the account when Stripe fails', async () => {
    stripe.customers.clear()
    expect(await eraseAccount(db, stripe.call, owner)).toBe('erased')

    await db.insert(accounts).values({ id: owner, createdAt: now, lastSeenAt: now, stripeCustomerId: 'cus_broken' })
    const failing = async () => {
      throw new StripeError(500, 'api_error', null, 'Stripe is down')
    }
    await expect(eraseAccount(db, failing, owner)).rejects.toBeInstanceOf(StripeError)
    expect(await db.select().from(accounts).where(eq(accounts.id, owner))).toHaveLength(1)
  })

  it('writes the audit row in the same batch, and none when it refuses', async () => {
    const record = (batch: BatchDatabase) => [batch.insert(adminAudit).values({ operatorId: manager, action: 'erase account', serverId: null, reason: 'asked by email', at: now })]
    await subscribe('active')
    expect(await eraseAccount(db, stripe.call, owner, record)).toBe('live_plan')
    expect(await db.select().from(adminAudit)).toHaveLength(0)
    await db.update(subscriptions).set({ status: 'canceled' })
    expect(await eraseAccount(db, stripe.call, owner, record)).toBe('erased')
    expect(await db.select().from(adminAudit)).toEqual([expect.objectContaining({ action: 'erase account', serverId: null, reason: 'asked by email' })])
  })

  it('answers for an account it does not know', async () => {
    expect(await eraseAccount(db, stripe.call, '999999999999999999')).toBe('no_account')
  })
})

describe('erasing idle accounts', () => {
  it('does nothing until a period is set', async () => {
    const later = new Date('2030-01-01T00:00:00Z')
    expect(await eraseIdleAccounts(db, stripe.call, 0, later)).toEqual({ erased: 0, kept: 0 })
    expect(await db.select().from(accounts)).toHaveLength(2)
  })

  it('erases accounts not signed in to for the period, and keeps one paying for a running plan', async () => {
    await subscribe('active')
    await db.update(accounts).set({ lastSeenAt: new Date('2025-01-01T00:00:00Z') })
    await db.insert(accounts).values({ id: '566652352125599744', createdAt: now, lastSeenAt: now })
    expect(await eraseIdleAccounts(db, stripe.call, 24, now)).toEqual({ erased: 1, kept: 1 })
    expect((await db.select({ id: accounts.id }).from(accounts)).map(row => row.id).sort()).toEqual([owner, '566652352125599744'].sort())
  })
})
