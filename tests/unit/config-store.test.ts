import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { configVersions, serverHealth, servers } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { addWebsiteVersion, configHistory, forceLive, liveConfig, makeLive, recordDiscordVersion, recordHealth } from '../../server/utils/config-store'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const guild = '123456789012345678'
const person = '223456789012345678'
const files = (text: string) => ({ 'warden.toml': text })

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state: 'trial', createdAt: now, updatedAt: now })
})

describe('versions saved on the website', () => {
  it('are numbered in turn and go live only when made live', async () => {
    expect(await addWebsiteVersion(db, guild, files('one'), person, now)).toBe(1)
    expect(await liveConfig(db, guild)).toBeNull()
    await makeLive(db, guild, 1, null)
    expect(await liveConfig(db, guild)).toEqual({ version: 1, files: files('one') })

    expect(await addWebsiteVersion(db, guild, files('two'), person, now)).toBe(2)
    await makeLive(db, guild, 2, 1)
    expect(await liveConfig(db, guild)).toEqual({ version: 2, files: files('two') })
    expect((await configHistory(db, guild)).map(row => [row.version, row.live])).toEqual([[2, true], [1, false]])
  })
})

describe('versions saved with /config set', () => {
  it('go live when based on the live version', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    expect(await recordDiscordVersion(db, guild, { files: files('two'), source: 'discord' as const, savedBy: person, basedOn: 1, requestId: 'req-00001' }, now))
      .toEqual({ outcome: 'created', version: 2 })
    expect(await liveConfig(db, guild)).toEqual({ version: 2, files: files('two') })
  })

  it('can be the first version', async () => {
    expect(await recordDiscordVersion(db, guild, { files: files('one'), source: 'discord' as const, savedBy: person, basedOn: null, requestId: 'req-00001' }, now))
      .toEqual({ outcome: 'created', version: 1 })
  })

  it('are refused, writing nothing, when the website saved meanwhile', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    await addWebsiteVersion(db, guild, files('two'), person, now)
    await makeLive(db, guild, 2, 1)
    expect(await recordDiscordVersion(db, guild, { files: files('three'), source: 'discord' as const, savedBy: person, basedOn: 1, requestId: 'req-00001' }, now))
      .toEqual({ outcome: 'conflict', live: 2 })
    expect(await db.select().from(configVersions)).toHaveLength(2)
  })

  it('write once however often the same request is retried', async () => {
    const save = { files: files('one'), source: 'discord' as const, savedBy: person, basedOn: null, requestId: 'req-00001' }
    expect(await recordDiscordVersion(db, guild, save, now)).toEqual({ outcome: 'created', version: 1 })
    expect(await recordDiscordVersion(db, guild, save, now)).toEqual({ outcome: 'created', version: 1 })
    expect(await db.select().from(configVersions)).toHaveLength(1)
  })
})

describe('saves that cross', () => {
  const discord = (basedOn: number | null, requestId = 'req-00001') => ({ files: files('discord'), source: 'discord' as const, savedBy: person, basedOn, requestId })

  it('do not make a website version live over a /config set that landed during its check', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    expect(await recordDiscordVersion(db, guild, discord(1), now)).toEqual({ outcome: 'created', version: 2 })
    expect(await addWebsiteVersion(db, guild, files('three'), person, now)).toBe(3)
    expect(await makeLive(db, guild, 3, 1)).toBe(false)
    expect((await liveConfig(db, guild))?.version).toBe(2)
  })

  it('accept a /config set based on a website version the bot applied before it was made live', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    await addWebsiteVersion(db, guild, files('two'), person, now)
    expect(await recordDiscordVersion(db, guild, discord(2), now)).toEqual({ outcome: 'created', version: 3 })
    expect(await makeLive(db, guild, 2, 1)).toBe(false)
    expect((await liveConfig(db, guild))?.version).toBe(3)
  })

  it('still refuse a /config set based on an older version', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    await addWebsiteVersion(db, guild, files('two'), person, now)
    await makeLive(db, guild, 2, 1)
    await addWebsiteVersion(db, guild, files('three'), person, now)
    expect(await recordDiscordVersion(db, guild, discord(1), now)).toEqual({ outcome: 'conflict', live: 2 })
  })

  it('answer created to both copies of a retry sent at once', async () => {
    const answers = await Promise.all([recordDiscordVersion(db, guild, discord(null), now), recordDiscordVersion(db, guild, discord(null), now)])
    expect(answers).toEqual([{ outcome: 'created', version: 1 }, { outcome: 'created', version: 1 }])
  })

  it('give no number to the second of two website saves made at once', async () => {
    const numbers = await Promise.all([addWebsiteVersion(db, guild, files('a'), person, now), addWebsiteVersion(db, guild, files('b'), person, now)])
    expect(numbers.filter(n => n === null)).toHaveLength(1)
    expect(await db.select().from(configVersions)).toHaveLength(1)
  })

  it('can make the record follow the bot', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    await addWebsiteVersion(db, guild, files('two'), person, now)
    await forceLive(db, guild, 2)
    expect((await liveConfig(db, guild))?.version).toBe(2)
  })
})

describe('versions from a timed /config set running out', () => {
  it('are kept with the setting they restored and no member', async () => {
    await addWebsiteVersion(db, guild, files('one'), person, now)
    await makeLive(db, guild, 1, null)
    expect(await recordDiscordVersion(db, guild, { files: files('restored'), source: 'expiry', savedBy: null, key: 'llm.enabled', basedOn: 1, requestId: 'req-00002' }, now))
      .toEqual({ outcome: 'created', version: 2 })
    const [row] = await db.select().from(configVersions).where(eq(configVersions.version, 2))
    expect(row).toMatchObject({ savedFrom: 'expiry', savedBy: null, changedKey: 'llm.enabled', live: true })
  })
})

describe('health reports', () => {
  it('keep the latest per server', async () => {
    const report = { gatewayConnected: true, lastBatchAt: null, lastReviewAt: null, configVersion: 1, measuredAt: now }
    await recordHealth(db, guild, report, now)
    await recordHealth(db, guild, { ...report, gatewayConnected: false }, now)
    const rows = await db.select().from(serverHealth)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.gatewayConnected).toBe(false)
  })
})
