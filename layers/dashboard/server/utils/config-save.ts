// Save and reload, shared by the Configuration tab and the Screening tab's mode switch: check with the
// bot, store the version, push it, and make it live once the bot has applied it. The person must have
// edited the version that is live: if someone saved since, 409 with the live version and the bot keeps
// what it has. Moving learned triage away from off also needs the server owner and the operators' switch
// (triage-mode.ts).
import { setResponseStatus } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/schema'
import { eq } from 'drizzle-orm'
import { db } from 'hub:db'
import { servers } from 'hub:db:schema'
import type { ConfigFiles } from '../../../../server/utils/config-bundle'
import { addWebsiteVersion, forceLive, liveConfig, makeLive } from '../../../../server/utils/config-store'
import { callRuntime, controlLink } from '../../../../server/utils/runtime'
import { triageGate, triageMode } from '../../../../server/utils/triage-mode'
import { runtimeFailure } from './config-routes'

export interface Saver {
  userId: string
  isOwner: boolean
}

export type SaveAnswer
  = | { version: number, replaced?: number | null }
    | { error: 'changed', live: number | null }
    | { error: 'invalid', errors: string[] }
    | { error: 'not_applied', version: number }
    | { error: 'triage_owner_only' | 'triage_not_allowed' | 'triage_unreadable' }

export async function saveConfig(event: RequestEvent, guild: string, by: Saver, files: ConfigFiles, basedOn: number | null): Promise<SaveAnswer> {
  const live = await liveConfig(db, guild)
  if ((live?.version ?? null) !== basedOn) return changed(event, guild)

  const link = controlLink(event)
  const checked = await callRuntime(() => link.check(guild, files)).catch(runtimeFailure)
  if (!checked.ok) {
    setResponseStatus(event, 422)
    return { error: 'invalid', errors: checked.errors }
  }

  const next = triageMode(files)
  if (next === null) {
    setResponseStatus(event, 422)
    return { error: 'triage_unreadable' }
  }
  // Live files the site can't read count as off, so the owner rule still holds.
  const previous = (live && triageMode(live.files)) ?? 'off'
  if (next !== 'off' && next !== previous) {
    const [server] = await db.select({ triageAllowed: servers.triageAllowed }).from(servers).where(eq(servers.id, guild))
    const gate = triageGate(previous, next, by.isOwner, server?.triageAllowed ?? false)
    if (gate !== 'ok') {
      setResponseStatus(event, 403)
      return { error: gate === 'owner_only' ? 'triage_owner_only' : 'triage_not_allowed' }
    }
  }

  const version = await addWebsiteVersion(db, guild, files, by.userId, new Date())
  if (version === null) return changed(event, guild)
  const pushed = await callRuntime(() => link.pushConfig(guild, { version, files }, basedOn)).catch(runtimeFailure)
  if (!pushed.applied) {
    if (pushed.reason === 'changed') return changed(event, guild)
    // Stored but not live: the bot kept the version it had.
    setResponseStatus(event, 422)
    return { error: 'not_applied', version }
  }
  if (!await makeLive(db, guild, version, basedOn)) {
    // A /config set landed between the check and here. Follow whatever the bot runs now.
    const status = await callRuntime(() => link.status(guild)).catch(runtimeFailure)
    if (status.configVersion !== version) return changed(event, guild)
    const replaced = (await liveConfig(db, guild))?.version ?? null
    await forceLive(db, guild, version)
    console.warn(`config: website version ${version} replaced version ${replaced} saved in Discord for ${guild}`)
    setResponseStatus(event, 201)
    return { version, replaced }
  }
  setResponseStatus(event, 201)
  return { version }
}

async function changed(event: RequestEvent, guild: string) {
  const live = await liveConfig(db, guild)
  setResponseStatus(event, 409)
  return { error: 'changed' as const, live: live?.version ?? null }
}
