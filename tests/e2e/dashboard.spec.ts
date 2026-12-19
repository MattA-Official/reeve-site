import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// The dashboard pages render in the browser from /api. Signing in needs Discord, so these tests answer the
// dashboard's own API calls in the browser; the routes themselves have their own tests.

const guild = '123456789012345678'
const other = '223456789012345678'
const hourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString()

const servers = [
  { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, plan: 'small' },
  { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null, plan: null },
]

function overviewFor(id: string) {
  const now = new Date().toISOString()
  if (id === other) {
    return {
      server: { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null },
      plan: null, graceEndsAt: null, limitedFrom: null,
      period: { start: now, end: '2027-02-04T00:00:00.000Z', allowance: 0, allowanceUsed: 0, screening: { screened: 0, checks: 0 } },
      packsLeft: 0, health: null,
    }
  }
  return {
    server: { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240 },
    plan: { key: 'small', memberLimit: 5000, monthlyPricePence: 1100, status: 'active', trialEndsAt: null, currentPeriodEnd: '2027-02-04T00:00:00.000Z', cancelAtPeriodEnd: false },
    graceEndsAt: '2027-02-10T00:00:00.000Z', limitedFrom: null,
    period: { start: now, end: '2027-02-04T00:00:00.000Z', allowance: 250000, allowanceUsed: 205000, screening: { screened: 205000, checks: 11000 } },
    packsLeft: 5000,
    health: { gatewayConnected: true, lastBatchAt: hourAgo(), lastReviewAt: null, measuredAt: now },
  }
}

async function signedIn(page: Page) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  await page.route(/\/api\/servers\/(\d+)\/overview$/, (route) => {
    const id = /servers\/(\d+)\/overview/.exec(route.request().url())![1]!
    return route.fulfill({ json: overviewFor(id) })
  })
}

test('signed out, the dashboard asks the person to sign in with Discord', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview')
  const signIn = page.getByRole('link', { name: 'Sign in with Discord' })
  await expect(signIn).toHaveAttribute('href', '/api/auth/discord?returnTo=%2Fdashboard')
  await expect(page.getByRole('navigation', { name: 'Dashboard' })).toHaveCount(0)
})

test('the dashboard is kept out of search', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('the overview shows the plan, this period\'s screened messages and screening', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard')
  await expect(page.getByText('Signed in with Discord as Matt')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Community', exact: true })).toBeVisible()
  await expect(page.getByText('£11 a month, plus VAT where it applies · renews 4 February 2027', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: '205,000 of 250,000 used' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'About 82 per cent used' })).toBeVisible()
  await expect(page.getByText(/^205,000 messages screened, 11,000 of them checked more closely at no extra cost\. Resets on 4 February 2027\. Packs left: 5,000 messages\. If the allowance, packs and any pay-as-you-go budget all run out/)).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Working' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'The Reading Room has passed 5,000 members' })).toBeVisible()
  await expect(page.getByText(/your screened-message allowance is Community Plus's/)).toBeVisible()
  await expect(page.locator('main').getByRole('status')).toHaveText('Showing The Reading Room.')
})

test('the server switcher changes server, and the choice follows to Status', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard')
  const switcher = page.getByRole('button', { name: /^server / })
  await expect(switcher).toHaveAccessibleName('server The Reading Room')
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await switcher.click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('group', { name: 'Choose a server' }).getByRole('button', { name: /Night Owls/ }).click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await expect(switcher).toBeFocused()
  await expect(switcher).toHaveAccessibleName('server Night Owls')
  await expect(page).toHaveURL(new RegExp(`/dashboard\\?server=${other}$`))
  await expect(page.getByRole('heading', { level: 2, name: 'No plan yet' })).toBeVisible()

  const tabs = page.getByRole('navigation', { name: 'Dashboard' })
  await expect(tabs.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Status' }).click()
  await expect(page).toHaveURL(new RegExp(`/dashboard/status\\?server=${other}$`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Status')
  await expect(page.getByText('Reeve hasn\'t reported from this server yet.')).toBeVisible()
})

test('Status lists the connection, screening and review in words', async ({ page }) => {
  await signedIn(page)
  await page.goto(`/dashboard/status?server=${guild}`)
  const rows = page.getByRole('list').filter({ hasText: 'Discord connection' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Reeve is connected to The Reading Room.')
  await expect(rows.nth(0)).toContainText('connected')
  await expect(rows.nth(1)).toContainText('Message screening')
  await expect(rows.nth(2)).toContainText('No review yet.')
  await expect(page.getByRole('link', { name: 'Status for all of Reeve' })).toHaveAttribute('href', '/status')
})

// The section list is a nav on a wide screen and a select on a phone (the -Config-Phone board).
const SECTION_KEYS: Record<string, string> = { 'Setup': 'setup', 'Staff': 'staff', 'Channels': 'channels', 'Logging': 'logging', 'Tickets': 'tickets', 'Reports': 'reports', 'Appeals': 'appeals', 'Retention': 'retention', 'AI': 'ai', 'Rules': 'rules', 'AutoMod': 'automod', 'TOML and sharing': 'toml', 'History': 'history' }
async function openSection(page: Page, name: string) {
  // On a phone the option's text may end with its badge, so it's picked by value.
  if ((page.viewportSize()?.width ?? 1440) < 860) await page.getByLabel('Section', { exact: true }).selectOption(SECTION_KEYS[name]!)
  // A section's name may be followed by its badge, such as "2 to fix".
  else await page.getByRole('navigation', { name: 'Configuration sections' }).getByRole('button', { name: new RegExp(`^${name}( |$)`) }).click()
}

const channelsAndRoles = {
  channels: [
    { id: '400000000000000001', name: 'tickets', kind: 'text', parent: null, position: 1 },
    { id: '400000000000000002', name: 'mod-log', kind: 'text', parent: null, position: 2 },
    { id: '400000000000000003', name: 'reports', kind: 'forum', parent: null, position: 3 },
  ],
  roles: [{ id: '500000000000000001', name: 'Moderators', position: 2, managed: false }],
}

test('Configuration keeps the files in TOML and sharing, checks with the bot and saves after a review', async ({ page }) => {
  await signedIn(page)
  const live = { version: 4, files: { 'warden.toml': '# warden.toml\n[logging]\nmessage_store_days = 14\n', 'rules/public.toml': '# public rules\n', 'rules/internal.toml': '# internal rules\n', 'rules/ethics.md': '# ethics\n' } }
  await page.route(/\/api\/servers\/\d+\/config$/, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { live, history: [] } })
    const body = route.request().postDataJSON() as { files: Record<string, string>, basedOn: number }
    expect(body.basedOn).toBe(4)
    expect(Object.keys(body.files).sort()).toEqual(['rules/ethics.md', 'rules/internal.toml', 'rules/public.toml', 'warden.toml'])
    expect(body.files['warden.toml']).toContain('message_store_days = 21')
    return route.fulfill({ status: 201, json: { version: 5 } })
  })
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  let checks = 0
  await page.route(/\/api\/servers\/\d+\/config\/check$/, route => route.fulfill({
    json: checks++ === 0 ? { ok: false, errors: ['logging.message_store_days must be 7 to 30 days'] } : { ok: true },
  }))

  await page.goto(`/dashboard/configuration?server=${guild}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Configuration')
  await expect(page.getByText('No unsaved changes')).toBeVisible()
  await openSection(page, 'TOML and sharing')
  const tabs = page.getByRole('tablist', { name: 'Configuration files' }).getByRole('tab')
  await expect(tabs).toHaveText(['warden.toml', 'automod.toml', 'rules/public.toml', 'rules/internal.toml', 'rules/ethics.md'])
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
  const editor = page.getByRole('textbox', { name: 'warden.toml' })
  await expect(editor).toHaveValue(/message_store_days = 14/)

  // Arrow keys move between files.
  await tabs.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.nth(1)).toBeFocused()
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('textbox', { name: 'automod.toml' })).toHaveValue('')
  await expect(page.getByText('This file is empty, so it isn\'t used. Leave it empty if you don\'t need it.')).toBeVisible()
  await tabs.first().click()

  await editor.fill('# warden.toml\n[logging]\nmessage_store_days = 60\n')
  await expect(page.getByText('1 unsaved change')).toBeVisible()
  await page.getByRole('button', { name: 'Check with Discord' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Nothing was saved' })).toBeVisible()
  await expect(page.getByText('logging.message_store_days must be 7 to 30 days')).toBeVisible()

  // The problems stay in view while they are fixed, marked as from the last check.
  await editor.fill('# warden.toml\n[logging]\nmessage_store_days = 21\n')
  await expect(page.getByText('logging.message_store_days must be 7 to 30 days')).toBeVisible()
  await expect(page.getByText('These are from your last check')).toBeVisible()
  await page.getByRole('button', { name: 'Check with Discord' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'No problems found' })).toBeVisible()

  await page.getByRole('button', { name: 'Review and save' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Review 1 change' })).toBeFocused()
  await expect(page.getByText('logging.message_store_days changed from 14 to 21')).toBeVisible()
  await page.getByText('Show the changes as TOML').click()
  const diff = page.getByRole('region', { name: 'Changes to warden.toml' })
  await expect(diff).toBeVisible()
  await expect(diff).toContainText('Removed: message_store_days = 14')
  await expect(diff).toContainText('Added: message_store_days = 21')
  await page.getByRole('button', { name: 'Save and apply' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Saved and reloaded' })).toBeVisible()
  await expect(page.getByText(/^Saved on \d{1,2} \w+ \d{4}, \d{2}:\d{2}\. Reeve keeps this version and records that Matt saved it\.$/)).toBeVisible()
  await expect(page.getByText('No unsaved changes')).toBeVisible()
})

test('Configuration picks channels by name and writes their IDs into warden.toml', async ({ page }) => {
  await signedIn(page)
  const toml = '# Reeve\n[guild]\nid = 123456789012345678\n\n[channels]\n# Each ticket is a thread here.\ntickets = 0\n'
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.goto(`/dashboard/configuration?server=${guild}`)

  // Setup says what's still missing before the bot can start.
  await expect(page.getByRole('heading', { level: 2, name: 'Before the bot can start' })).toBeVisible()
  await expect(page.getByText('0 of 13 are set.', { exact: false })).toBeVisible()

  await openSection(page, 'Channels')
  const tickets = page.getByRole('combobox', { name: 'Tickets channel' })
  await expect(tickets.getByRole('option')).toHaveText(['Not set', '#tickets', '#mod-log'])
  await tickets.selectOption({ label: '#tickets' })
  await expect(page.getByText('1 unsaved change')).toBeVisible()

  // The edit keeps the file's comments: the form writes one key in place.
  await openSection(page, 'TOML and sharing')
  const editor = page.getByRole('textbox', { name: 'warden.toml' })
  // The channel's name goes beside its ID, so the file makes sense when copied to another server.
  await expect(editor).toHaveValue(/# Each ticket is a thread here\.\ntickets = 400000000000000001 {2}# #tickets\n/)

  await page.getByRole('button', { name: 'Review and save' }).click()
  await expect(page.getByText('Tickets channel changed from not set to #tickets')).toBeVisible()
})

test('Configuration reuses a channel an earlier Setup run made, rather than making it twice', async ({ page }) => {
  await signedIn(page)
  const others = ['reports_forum', 'appeals_forum', 'concerns_forum', 'automod_review', 'llm_actions', 'log_messages', 'log_members', 'log_moderation', 'log_server', 'log_voice', 'log_automod', 'rules']
  const toml = `[channels]\ntickets = 0\n${others.map((key, i) => `${key} = ${400000000000000100 + i}`).join('\n')}\n`
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  let created = 0
  await page.route(/\/api\/servers\/\d+\/config\/channel$/, (route) => {
    created++
    return route.fulfill({ json: { created: false, reason: 'discord' } })
  })
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await page.getByRole('button', { name: 'Create the missing channel' }).click()
  await expect(page.getByRole('heading', { level: 2, name: /^Create 1 channel in/ })).toBeFocused()
  await page.getByRole('button', { name: 'Create 1 channel' }).click()
  await expect(page.getByText('#tickets already exists, so Reeve used it as it is.', { exact: false })).toBeVisible()
  expect(created).toBe(0)
  await expect(page.getByText('1 unsaved change')).toBeVisible()
})

test('Configuration stops creating channels at the day\'s limit and says so', async ({ page }) => {
  await signedIn(page)
  const keys = ['tickets', 'reports_forum', 'appeals_forum', 'concerns_forum', 'automod_review', 'llm_actions', 'log_messages', 'log_members', 'log_moderation', 'log_server', 'rules']
  const toml = `[channels]\n${keys.map((key, i) => `${key} = ${400000000000000100 + i}`).join('\n')}\nlog_voice = 0\nlog_automod = 0\n\n[staff.roles.mods]\nroles = [500000000000000001]\npreset = "moderator"\n`
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  let asked = 0
  await page.route(/\/api\/servers\/\d+\/config\/channel$/, (route) => {
    asked++
    return route.fulfill({ json: { created: false, reason: 'limit', limit: 30 } })
  })
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await page.getByRole('button', { name: 'Create the 2 missing channels' }).click()
  await page.getByRole('button', { name: 'Create 2 channels' }).click()
  await expect(page.getByText(/It makes at most 30 setup channels for a server in 24 hours\. Try again later, or create the channel in Discord and choose it here\./)).toBeVisible()
  expect(asked).toBe(1)
})

test('Configuration says what each feature needs and creates a channel from its row', async ({ page }) => {
  await signedIn(page)
  const toml = '[llm]\nenabled = true\n[llm.triage]\nmode = "shadow"\n\n[tickets.categories.help]\nadmin_only = false\n\n[channels]\ntickets = 400000000000000001\n\n[staff.roles.mods]\nroles = [500000000000000001]\npreset = "admin"\n'
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.route(/\/api\/servers\/\d+\/config\/check$/, route => route.fulfill({ json: { ok: true } }))
  await page.route(/\/api\/servers\/\d+\/config\/channel$/, (route) => {
    const body = route.request().postDataJSON() as { kind: string, name: string }
    expect(body).toMatchObject({ kind: 'forum', name: 'ai-admin-review' })
    return route.fulfill({ json: { created: true, channel: { id: '400000000000000009', name: 'ai-admin-review' } } })
  })
  await page.goto(`/dashboard/configuration?server=${guild}`)

  const features = page.getByRole('list', { name: 'What each feature needs' })
  await expect(features.getByRole('listitem').nth(0)).toContainText('AI screening is on. It also needs an admin-only forum for its admin cards.')
  await expect(features.getByRole('listitem').nth(1)).toContainText('1 ticket category. It also needs: Ticket queue.')
  await expect(features.getByRole('listitem').nth(2)).toContainText('Reports about staff go to their own admin-only forum, which isn\'t set yet, so a save is refused.')

  // Creating from a feature's item returns focus to that card when the panel closes.
  await page.getByRole('button', { name: 'Create the staff reports forum' }).click()
  await expect(page.getByRole('heading', { level: 2, name: /^Create 1 channel in/ })).toBeFocused()
  await page.getByRole('button', { name: 'Close the panel' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Before you turn on a feature' })).toBeFocused()

  // A channel's row says whether the bot has checked it, and offers to create one that isn't set.
  await openSection(page, 'Channels')
  const ticketsSelect = page.getByRole('combobox', { name: 'Tickets channel' })
  await expect(ticketsSelect).toHaveAccessibleDescription(/Not checked yet/)
  await page.getByRole('button', { name: 'Check with Discord' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'No problems found' })).toBeVisible()
  await expect(ticketsSelect).toHaveAccessibleDescription(/Checked/)
  await expect(page.getByRole('combobox', { name: 'Appeals forum' })).toHaveAccessibleDescription(/Missing/)

  await page.getByRole('button', { name: 'Create the channel for AI admin forum' }).click()
  await expect(page.getByRole('heading', { level: 2, name: /^Create 1 channel in/ })).toBeFocused()
  await page.getByRole('button', { name: 'Create 1 channel' }).click()
  await expect(page.getByText('Created #ai-admin-review. Review and save to use it.')).toBeVisible()
  await page.getByRole('button', { name: 'Close the panel' }).click()
  await expect(page.getByRole('combobox', { name: /^AI admin/ })).toBeFocused()
  await expect(page.getByRole('combobox', { name: /^AI admin/ })).toHaveValue('400000000000000009')
})

test('Configuration sets plain settings, shows defaults and edits ticket categories', async ({ page }) => {
  await signedIn(page)
  const toml = '[reports]\n# Where staff reports go.\nstaff_reports = "own_forum"\n\n[tickets.categories.general]\nlabel = "General help"\nhandled_by = ["mods"]\nclaimable_by = ["mods"]\nllm_enabled = true\nsend_transcript = true\nquestions = [{ id = "topic", label = "What do you need?", style = "paragraph", required = true }]\n\n[staff.roles.mods]\nroles = []\npreset = "moderator"\n'
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.goto(`/dashboard/configuration?server=${guild}`)

  await openSection(page, 'Reports')
  await expect(page.getByText('Not set, so Reeve uses the default: 10.').first()).toBeVisible()
  await page.getByRole('radio', { name: /^The reports forum/ }).check()
  const rate = page.getByRole('spinbutton', { name: 'Reports per member each hour' })
  await rate.fill('5')
  await rate.blur()

  await openSection(page, 'Retention')
  const years = page.getByRole('spinbutton', { name: 'Years the moderation record is kept' })
  await years.fill('3')
  await years.blur()

  await openSection(page, 'Logging')
  const voice = page.getByRole('switch', { name: 'Voice log' })
  await expect(voice).toHaveAttribute('aria-checked', 'true')
  await voice.click()
  await expect(voice).toHaveAttribute('aria-checked', 'false')

  await openSection(page, 'Tickets')
  await expect(page.getByRole('heading', { level: 2, name: 'General help' })).toBeVisible()
  await expect(page.getByText('This category asks 1 questions.', { exact: false })).toBeVisible()
  await page.getByRole('switch', { name: 'Members can open it' }).click()
  await page.getByLabel('Add a category').fill('appeals_help')
  await page.getByRole('button', { name: 'Add the category' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'appeals_help' })).toBeFocused()

  await openSection(page, 'TOML and sharing')
  const editor = page.getByRole('textbox', { name: 'warden.toml' })
  await expect(editor).toHaveValue(/# Where staff reports go\.\nstaff_reports = "same_forum"\n/)
  await expect(editor).toHaveValue(/rate_limit_per_hour = 5/)
  await expect(editor).toHaveValue(/records_years = 3/)
  await expect(editor).toHaveValue(/log_voice\.enabled = false|\[logging\.log_voice\]\nenabled = false/)
  await expect(editor).toHaveValue(/open = false/)
  await expect(editor).toHaveValue(/\[tickets\.categories\.appeals_help\]\nlabel = "appeals_help"/)
  // Warden needs these on every category, so a new one gets them.
  await expect(editor).toHaveValue(/\[tickets\.categories\.appeals_help\](?:\n[^\n]+)*\ndescription = ""/)
  await expect(editor).toHaveValue(/\[tickets\.categories\.appeals_help\](?:\n[^\n]+)*\nretention_days = 365/)
  await expect(editor).toHaveValue(/questions = \[\{ id = "details", label = "What do you need help with\?", style = "paragraph", required = true \}\]/)
})

test('Configuration edits AutoMod rules and adds one', async ({ page }) => {
  await signedIn(page)
  const toml = '[channels]\nlog_automod = 400000000000000002\n'
  const publicRules = '[rule."3"]\ntitle = "Be respectful"\ntext = "No harassment."\n'
  const internalRules = '[rule."3.1"]\ntitle = "Slurs"\nguidance = "Slurs."\nllm_enabled = true\n'
  const automod = '[automod]\nexempt_staff = true\n\n[[rule]]\nmanaged_key = "slurs"\ntrigger = "keyword_preset"\npresets = ["slurs"]\nrule_refs = ["3"]\nactions = [{ type = "block_message" }]\n'
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'automod.toml': automod, 'rules/public.toml': publicRules, 'rules/internal.toml': internalRules, 'rules/ethics.md': '# Ethics\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.goto(`/dashboard/configuration?server=${guild}`)

  await openSection(page, 'AutoMod')
  await expect(page.getByRole('row', { name: /^Slurs Discord's word lists Block the message On Editing below/ })).toBeVisible()
  await page.getByRole('checkbox', { name: 'Swearing' }).check()
  await page.getByRole('checkbox', { name: 'Send an alert' }).check()
  const message = page.getByRole('textbox', { name: 'Message shown to the member (optional)' })
  await message.fill('Blocked under Rule 3.')
  await message.blur()
  await page.getByRole('group', { name: 'Roles it skips' }).getByRole('combobox').selectOption({ label: '@Moderators' })
  await page.getByRole('button', { name: 'Add the role' }).first().click()

  await page.getByLabel('Choose what the new rule catches').selectOption({ label: 'Words and patterns' })
  await page.getByRole('button', { name: 'Add the AutoMod rule' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Keyword' })).toBeFocused()
  const words = page.getByRole('textbox', { name: 'Words to catch' })
  await words.fill('*scam*\n*free nitro*')
  await words.blur()
  // A refused number stays as typed, so it can be put right.
  await page.getByRole('checkbox', { name: 'Time the member out' }).check()
  const minutes = page.getByRole('textbox', { name: 'Timeout in minutes, 1 to 40,320' })
  await minutes.fill('abc')
  await minutes.blur()
  await expect(minutes).toHaveValue('abc')
  await expect(minutes).toHaveAttribute('aria-invalid', 'true')
  await minutes.fill('30')
  await minutes.blur()
  await expect(minutes).not.toHaveAttribute('aria-invalid')
  // Discord allows one word-list rule, so it isn't offered again.
  await expect(page.getByLabel('Choose what the new rule catches').locator('option', { hasText: 'Discord\'s word lists' })).toHaveCount(0)

  await openSection(page, 'TOML and sharing')
  await page.getByRole('tab', { name: 'automod.toml' }).click()
  const file = page.getByRole('textbox', { name: 'automod.toml' })
  await expect(file).toHaveValue(/presets = \["slurs", "profanity"\]/)
  await expect(file).toHaveValue(/actions = \[\{ type = "block_message", custom_message = "Blocked under Rule 3\." \}, \{ type = "send_alert", channel = "log_automod" \}\]/)
  await expect(file).toHaveValue(/exempt_roles = \[500000000000000001\]/)
  await expect(file).toHaveValue(/\[\[rule\]\]\nmanaged_key = "keyword"\ntrigger = "keyword"\nactions = \[\{ type = "block_message" \}, \{ type = "send_alert", channel = "log_automod" \}, \{ type = "timeout", minutes = 30 \}\]\nrule_refs = \["3"\]\nkeyword_filter = \["\*scam\*", "\*free nitro\*"\]/)
})

test('Configuration sets AI modes per rule and edits the rules files', async ({ page }) => {
  await signedIn(page)
  const toml = '[llm]\nenabled = true\n'
  const publicRules = '[rule."3"]\ntitle = "Be respectful"\ntext = "No harassment."\n'
  const internalRules = '[rule."3.1"]\ntitle = "Slurs"\nguidance = "Slurs aimed at a protected characteristic."\nllm_enabled = true\n\n[rule."3.2"]\ntitle = "Threats"\nguidance = "Escalate."\nllm_enabled = true\nsafeguarding = true\n'
  const automod = '[[rule]]\nmanaged_key = "slurs"\ntrigger = "keyword_preset"\npresets = ["slurs"]\nrule_refs = ["3"]\nactions = [{ type = "block_message" }]\n'
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 2, files: { 'warden.toml': toml, 'automod.toml': automod, 'rules/public.toml': publicRules, 'rules/internal.toml': internalRules, 'rules/ethics.md': '# Ethics\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.goto(`/dashboard/configuration?server=${guild}`)

  await openSection(page, 'AI')
  await expect(page.getByRole('switch', { name: 'Use AI' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('Screening is off.', { exact: false })).toBeVisible()
  await expect(page.getByRole('row', { name: /3\.2 Threats Safeguarding: AI never acts, only alerts admins/ })).toBeVisible()
  // Off for the whole of rule 3 is followed by the rules under it until one is set.
  await page.getByLabel('What AI does for rule 3', { exact: true }).selectOption('off')
  await expect(page.getByLabel('What AI does for rule 3.1')).toHaveValue('off')
  await expect(page.getByRole('row', { name: /^3\.1 .*Set on rule 3, and followed here\./ })).toBeVisible()
  await page.getByLabel('What AI does for rule 3.1').selectOption('act')
  const threshold = page.getByRole('textbox', { name: 'How sure AI must be to act under rule 3.1' })
  await threshold.fill('0')
  await threshold.blur()
  await expect(page.getByText('Enter a number above 0 and up to 1.')).toBeVisible()
  await threshold.fill('0.9')
  await threshold.blur()

  await openSection(page, 'Rules')
  await expect(page.getByRole('heading', { level: 2, name: 'Be respectful' })).toBeVisible()
  await expect(page.getByText('Used by: 1 AutoMod rule, AI modes for 3, 3.1.')).toBeVisible()
  const title = page.getByRole('textbox', { name: 'Public title' })
  await title.fill('Be kind')
  await title.blur()
  await page.getByRole('button', { name: 'Add internal rule 3.3' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'New internal rule' })).toBeFocused()
  const examples = page.getByRole('textbox', { name: 'Examples', exact: true })
  await examples.fill('One\nTwo')
  await examples.blur()

  await openSection(page, 'TOML and sharing')
  await expect(page.getByRole('textbox', { name: 'warden.toml' })).toHaveValue(/\[llm\]\nenabled = true\n\n\[llm\.rules\.3\]\nmode = "off"\n\n\[llm\.rules\."3\.1"\]\nmode = "act"\nact_threshold = 0\.9\n/)
  await page.getByRole('tab', { name: 'rules/public.toml' }).click()
  await expect(page.getByRole('textbox', { name: 'rules/public.toml' })).toHaveValue(/title = "Be kind"/)
  await page.getByRole('tab', { name: 'rules/internal.toml' }).click()
  await expect(page.getByRole('textbox', { name: 'rules/internal.toml' })).toHaveValue(/\[rule\."3\.3"\]\ntitle = "New internal rule"\nguidance = "Say what staff should look for and do\."\nllm_enabled = false\nexamples = \["One", "Two"\]/)
})

test('Configuration lists saved versions and restores one for review', async ({ page }) => {
  await signedIn(page)
  const files = (days: number) => ({ 'warden.toml': `[logging]\nmessage_store_days = ${days}\n`, 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' })
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 3, files: files(21) }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.route(/\/api\/servers\/\d+\/config\/history$/, route => route.fulfill({ json: { versions: [
    { version: 3, savedFrom: 'website', savedBy: '1', changedKey: null, savedAt: '2026-12-14T21:27:00.000Z', live: true, changes: [{ file: 'warden.toml', path: 'logging.message_store_days', before: '14', after: '21' }, { file: 'warden.toml', path: 'logging.enabled', before: null, after: 'true' }], more: 0 },
    { version: 2, savedFrom: 'expiry', savedBy: null, changedKey: 'llm.enabled', savedAt: '2026-12-14T19:02:00.000Z', live: false, changes: [], more: 0 },
    { version: 1, savedFrom: 'discord', savedBy: '366652352125599744', changedKey: null, savedAt: '2026-12-12T10:41:00.000Z', live: false, changes: [], more: 0 },
  ] } }))
  await page.route(/\/api\/servers\/\d+\/config\/versions\/1$/, route => route.fulfill({ json: { version: 1, files: files(14) } }))
  await page.route(/\/api\/servers\/\d+\/config\/versions\/2$/, route => route.fulfill({ status: 503, json: {} }))
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await openSection(page, 'History')
  const table = page.getByRole('region', { name: 'Saved versions' })
  await expect(table.getByRole('row')).toHaveCount(4)
  const latest = table.getByRole('row', { name: /3, in use/ })
  await expect(latest).toContainText('Website')
  await expect(latest).toContainText('Matt')
  await expect(latest).toContainText('logging.message_store_days changed from 14 to 21, and 1 more change')
  // The version in use has nothing to restore.
  await expect(latest.getByRole('button', { name: /Restore/ })).toHaveCount(0)
  await expect(table.getByRole('row', { name: /^2 / })).toContainText('llm.enabled put back when its timed change ended')
  await expect(table.getByRole('row', { name: /^1 / })).toContainText('Discord user 366652352125599744')

  const show = page.getByRole('button', { name: 'Changes in version 3' })
  await expect(show).toHaveAttribute('aria-expanded', 'false')
  await show.click()
  await expect(show).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('logging.enabled set to true')).toBeVisible()

  // A version that can't be loaded says so, and focus stays on its button.
  await page.getByRole('button', { name: 'Restore version 2' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'version 2' })).toHaveText('Reeve couldn\'t load version 2. Try again in a moment.')
  await expect(page.getByRole('button', { name: 'Restore version 2' })).toBeFocused()

  // An unsaved edit is asked about before it's replaced.
  await openSection(page, 'TOML and sharing')
  await page.getByRole('textbox', { name: 'warden.toml' }).fill('[logging]\nmessage_store_days = 30\n')
  await openSection(page, 'History')
  await page.getByRole('button', { name: 'Restore version 1' }).click()
  await expect(page.getByRole('group', { name: 'Restore version 1' })).toBeFocused()
  await expect(page.getByRole('group', { name: 'Restore version 1' })).toHaveAccessibleDescription('Restoring version 1 replaces your 1 unsaved change.')
  await page.getByRole('button', { name: 'Keep my changes' }).click()
  await expect(page.getByRole('button', { name: 'Restore version 1' })).toBeFocused()
  await page.getByRole('button', { name: 'Restore version 1' }).click()
  await page.getByRole('button', { name: 'Replace my changes' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Review 1 change' })).toBeFocused()
  await expect(page.getByText('logging.message_store_days changed from 21 to 14')).toBeVisible()
})

test('Configuration downloads the saved files and offers to match pasted IDs to this server', async ({ page }) => {
  await signedIn(page)
  const live = { version: 7, files: { 'warden.toml': '[channels]\ntickets = 400000000000000001  # #tickets\n', 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/directory$/, route => route.fulfill({ json: channelsAndRoles }))
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await openSection(page, 'TOML and sharing')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download the files' }).click()
  expect((await download).suggestedFilename()).toBe('reeve-config-v7.zip')

  // Text from another server: its IDs aren't here, so Reeve offers this server's by name.
  const pasted = '[channels]\ntickets = 400000000000000001  # #tickets\nlog_moderation = 2290017734450011207  # #modlog\nreports_forum = 2290017734450011202  # #ban-appeals\n\n[staff.roles.mods]\nroles = [2290017734450011290]  # @Mods\n'
  const editor = page.getByRole('textbox', { name: 'warden.toml' })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(text => navigator.clipboard.writeText(text), pasted)
  await editor.fill('')
  await editor.press('ControlOrMeta+V')
  // The text lands and focus stays in the editor; the status line says where to look.
  await expect(editor).toHaveValue(pasted)
  await expect(editor).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'IDs in the pasted text' })).toHaveText('3 IDs in the pasted text aren\'t on this server. Choose what to use below the files.')
  await expect(page.getByRole('heading', { level: 2, name: '3 IDs in the pasted text aren\'t on this server' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Use on The Reading Room for channels.log_moderation, #modlog' })).toHaveValue('400000000000000002')
  await expect(page.getByRole('combobox', { name: 'Use on The Reading Room for staff.roles.mods.roles, @Mods' })).toHaveValue('500000000000000001')
  // Nothing is close to #ban-appeals, so it's left as it is unless a channel is chosen.
  const reports = page.getByRole('combobox', { name: 'Use on The Reading Room for channels.reports_forum, #ban-appeals' })
  await expect(reports).toHaveValue('')
  await reports.selectOption({ label: '#reports' })
  await page.getByRole('button', { name: 'Use these matches' }).click()
  await expect(page.getByText('3 IDs changed to this server\'s.')).toBeVisible()
  await expect(editor).toBeFocused()
  await expect(editor).toHaveValue(/log_moderation = 400000000000000002 {2}# #mod-log\nreports_forum = 400000000000000003 {2}# #reports\n/)
  await expect(editor).toHaveValue(/roles = \[500000000000000001\] {2}# @Moderators/)
})

test('Configuration says so when someone saved a newer version first', async ({ page }) => {
  await signedIn(page)
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.request().method() === 'GET'
    ? route.fulfill({ json: { live: { version: 4, files: { 'warden.toml': '# x\n', 'rules/public.toml': '# p\n', 'rules/internal.toml': '# i\n', 'rules/ethics.md': '# e\n' } }, history: [] } })
    : route.fulfill({ status: 409, json: { error: 'changed', live: 5 } }))
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await openSection(page, 'TOML and sharing')
  await page.getByRole('textbox', { name: 'warden.toml' }).fill('# y\n')
  await page.getByRole('button', { name: 'Review and save' }).click()
  await page.getByRole('button', { name: 'Save and apply' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Someone saved' })).toContainText('Someone saved a newer version while you were editing')
})

test('Configuration names the rules files that are still empty, without asking the bot', async ({ page }) => {
  await signedIn(page)
  let checks = 0
  await page.route(/\/api\/servers\/\d+\/config$/, route => route.fulfill({ json: { live: { version: 1, files: { 'warden.toml': '[guild]\nid = 1\n' } }, history: [] } }))
  await page.route(/\/api\/servers\/\d+\/config\/check$/, (route) => {
    checks++
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto(`/dashboard/configuration?server=${guild}`)
  await page.getByRole('button', { name: 'Check with Discord' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Nothing was saved' })).toBeVisible()
  await expect(page.getByText('rules/public.toml is empty. Reeve needs it to start, so add it before checking.')).toBeVisible()
  await expect(page.getByText('rules/ethics.md is empty.', { exact: false })).toBeVisible()
  expect(checks).toBe(0)
})

test('Data shows the message log, asks for an export and removes Reeve after saying how', async ({ page }) => {
  await signedIn(page)
  let removed = false
  let exportsAsked = 0
  const later = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
  await page.route(/\/api\/servers\/\d+\/data$/, route => route.fulfill({ json: {
    state: removed ? 'pending_deletion' : 'onboarding',
    messageStoreDays: 21,
    exports: exportsAsked ? [{ id: 1, state: 'queued', requestedAt: new Date().toISOString(), expiresAt: null }] : [],
    removal: removed ? { deletesOn: later(30), exportsUntil: later(14) } : null,
  } }))
  await page.route(/\/api\/servers\/\d+\/exports$/, (route) => {
    exportsAsked++
    return route.fulfill({ status: 201, json: { export: 1 } })
  })
  await page.route(/\/api\/servers\/\d+\/removal$/, (route) => {
    removed = true
    return route.fulfill({ status: 202, json: { deletesOn: later(30) } })
  })

  await page.goto(`/dashboard/data?server=${guild}`)
  const main = page.getByRole('main')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data')
  await expect(main.getByText('Message log: 21 days.')).toBeVisible()
  await expect(main.locator('.rv-grid').getByRole('link', { name: 'Configuration', exact: true })).toHaveAttribute('href', `/dashboard/configuration?server=${guild}`)

  await main.getByRole('button', { name: 'Request an export' }).click()
  await expect(main.getByText('Export requested.')).toBeVisible()
  await expect(main.getByText(/Waiting to start\.$/)).toBeVisible()
  await expect(main.getByText(/Waiting to start\.$/)).toBeFocused()
  await expect(main.getByRole('button', { name: 'Request an export' })).toHaveCount(0)

  const how = main.getByRole('button', { name: 'How removal works' })
  await expect(how).toHaveAttribute('aria-expanded', 'false')
  await expect(main.getByRole('button', { name: 'Remove Reeve' })).toBeHidden()
  await how.click()
  await expect(how).toHaveAttribute('aria-expanded', 'true')
  // Keep Reeve closes the panel and puts focus back on the button that opened it.
  await main.getByRole('button', { name: 'Keep Reeve' }).click()
  await expect(how).toBeFocused()
  await expect(how).toHaveAttribute('aria-expanded', 'false')
  await how.click()
  await main.getByRole('button', { name: 'Remove Reeve' }).click()
  await expect(main.getByRole('heading', { level: 2, name: /data will be deleted on/ })).toBeFocused()
  await expect(main.getByText('Reeve has stopped working in the server.', { exact: false })).toBeVisible()
})

test('Data offers a ready export for download until it expires', async ({ page }) => {
  await signedIn(page)
  const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
  await page.route(/\/api\/servers\/\d+\/data$/, route => route.fulfill({ json: {
    state: 'active',
    messageStoreDays: 14,
    exports: [{ id: 4, state: 'ready', requestedAt: new Date().toISOString(), expiresAt: later }],
    removal: null,
  } }))
  await page.goto(`/dashboard/data?server=${guild}`)
  const main = page.getByRole('main')
  await expect(main.getByText(/is ready\. It stays available until/)).toBeVisible()
  const download = main.getByRole('link', { name: 'Download the export' })
  await expect(download).toHaveAttribute('href', `/api/servers/${guild}/exports/4`)
  await expect(download).toHaveAttribute('download', '')
})

test('Data says why Reeve can\'t be removed yet', async ({ page }) => {
  await signedIn(page)
  await page.route(/\/api\/servers\/\d+\/data$/, route => route.fulfill({ json: { state: 'active', messageStoreDays: 14, exports: [], removal: null } }))
  await page.route(/\/api\/servers\/\d+\/removal$/, route => route.fulfill({ status: 409, json: { error: 'cancel_first' } }))
  await page.goto(`/dashboard/data?server=${guild}`)
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'How removal works' }).click()
  await main.getByRole('button', { name: 'Remove Reeve' }).click()
  await expect(main.getByRole('alert')).toHaveText('This server has a plan. Cancel the plan first, then remove Reeve.')
})

test('Add Reeve takes a server and a plan, then gives the install link', async ({ page }) => {
  await signedIn(page)
  let posted: unknown = null
  await page.route('**/api/sign-up', (route) => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 201, json: { installUrl: `https://discord.com/oauth2/authorize?client_id=1&guild_id=${other}` } })
    }
    return route.fulfill({ json: {
      servers: [{ id: guild, name: 'The Reading Room', hasReeve: true }, { id: other, name: 'Night Owls', hasReeve: false }],
      plans: [
        { key: 'small', memberLimit: 5000, monthlyUnits: 250000, monthlyPricePence: 900 },
        { key: 'large', memberLimit: null, monthlyUnits: 2000000, monthlyPricePence: 5900 },
      ],
      paymentOpen: false,
    } })
  })

  await page.goto('/dashboard/add')
  const main = page.getByRole('main')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add Reeve to your server')
  const steps = main.getByRole('list', { name: 'Steps' }).getByRole('listitem')
  await expect(steps.first()).toHaveAttribute('aria-current', 'step')

  // A server Reeve already has can't be chosen.
  const reading = main.getByRole('button', { name: /The Reading Room/ })
  await expect(reading).toHaveAttribute('aria-disabled', 'true')
  await reading.click({ force: true })
  await expect(reading).toHaveAttribute('aria-pressed', 'false')
  await expect(main.getByRole('button', { name: 'Continue to plan' })).toHaveAttribute('aria-disabled', 'true')
  await main.getByRole('button', { name: /Night Owls/ }).click()
  await expect(main.getByRole('button', { name: /Night Owls/ })).toContainText('Selected')
  await main.getByRole('button', { name: 'Continue to plan' }).click()
  await expect(main.getByRole('heading', { level: 2, name: 'Choose a plan' })).toBeFocused()
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await expect(steps.first()).toContainText('Done')
  await main.getByRole('button', { name: /Organisation/ }).click()
  await expect(main.getByRole('button', { name: /Organisation/ })).toContainText('Any size · £59 a month')
  await main.getByRole('button', { name: 'Continue to payment' }).click()

  await expect(main.getByText('Night Owls', { exact: true })).toBeVisible()
  await expect(main.getByText('£59 a month, plus VAT where it applies')).toBeVisible()
  await main.getByRole('button', { name: 'Continue without paying' }).click()
  await expect(main.getByRole('heading', { level: 2, name: 'Last step: add Reeve to Night Owls' })).toBeFocused()
  expect(posted).toEqual({ guild: other, plan: 'large' })
  await expect(main.getByRole('link', { name: 'Add to Discord' })).toHaveAttribute('href', /guild_id=223456789012345678/)
})

test('Add Reeve says so when someone else already has the server', async ({ page }) => {
  await signedIn(page)
  await page.route('**/api/sign-up', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 409, json: { error: 'taken' } })
    : route.fulfill({ json: { servers: [{ id: other, name: 'Night Owls', hasReeve: false }], plans: [{ key: 'small', memberLimit: 5000, monthlyUnits: 250000, monthlyPricePence: 900 }], paymentOpen: false } }))
  await page.goto('/dashboard/add')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Night Owls/ }).click()
  await main.getByRole('button', { name: 'Continue to plan' }).click()
  await main.getByRole('button', { name: 'Continue to payment' }).click()
  await main.getByRole('button', { name: 'Continue without paying' }).click()
  await expect(main.getByRole('alert')).toHaveText('Someone else has already added Reeve to this server. Ask them to give you access.')
})

test('Add Reeve adds nothing for free where payments are closed', async ({ page }) => {
  await signedIn(page)
  await page.route('**/api/sign-up', route => route.fulfill({ json: {
    servers: [{ id: other, name: 'Night Owls', hasReeve: false }],
    plans: [{ key: 'small', memberLimit: 5000, monthlyUnits: 250000, monthlyPricePence: 900 }],
    paymentOpen: false,
    standIn: false,
  } }))
  await page.goto('/dashboard/add')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Night Owls/ }).click()
  await main.getByRole('button', { name: 'Continue to plan' }).click()
  await main.getByRole('button', { name: 'Continue to payment' }).click()
  await expect(main.getByText('Payments aren\'t open yet, so no server can be added.', { exact: false })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Continue without paying' })).toHaveCount(0)
  await expect(main.getByRole('button', { name: 'Back to plan' })).toBeVisible()
})

test('Server health asks non-operators to sign in as one', async ({ page }) => {
  await page.route('**/api/operator/health', route => route.fulfill({ status: 404, json: { message: 'Not found' } }))
  await page.goto('/dashboard/operator')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 1, name: 'Server health' })).toBeVisible()
  await expect(main.getByRole('heading', { level: 2, name: 'Operators only' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Sign in with Discord' })).toHaveAttribute('href', /returnTo=%2Fdashboard%2Foperator/)
})

test('Server health lists each bot\'s state and problems in words', async ({ page }) => {
  const now = new Date().toISOString()
  let calls = 0
  await page.route('**/api/operator/health', (route) => {
    calls++
    return route.fulfill({ json: {
      runtimeLinked: true,
      checkedAt: now,
      servers: [
        { id: other, name: 'Night Owls', state: 'trial', suspended: false, watched: true, health: null, liveVersion: null, problems: [{ problem: 'silent', since: hourAgo() }], now: ['silent'], runtime: { provisioned: true, running: false, setup: null, suspended: false, configVersion: null }, triageAllowed: false },
        { id: guild, name: 'The Reading Room', state: 'active', suspended: false, watched: true, health: { gatewayConnected: true, configVersion: 3, configLoadedAt: hourAgo(), lastBackupAt: hourAgo(), backupsReported: true, measuredAt: now, receivedAt: now }, liveVersion: 3, problems: [], now: [], runtime: { provisioned: true, running: true, setup: false, suspended: false, configVersion: 3 }, triageAllowed: true },
      ],
    } })
  })
  await page.goto('/dashboard/operator')
  const table = page.getByRole('table', { name: /Every server Reeve could be running for/ })
  const owls = table.getByRole('row', { name: /Night Owls/ })
  await expect(owls).toContainText('Stopped')
  await expect(owls).toContainText('No report yet')
  await expect(owls).toContainText(/Silent since/)
  const room = table.getByRole('row', { name: /The Reading Room/ })
  await expect(room).toContainText('Running')
  await expect(room).toContainText('Running version 3')
  await expect(room).toContainText('Live version 3')
  await expect(room.getByRole('cell').nth(5)).toHaveText('None')
  await page.getByRole('button', { name: 'Check servers again' }).click()
  await expect.poll(() => calls).toBe(2)
})

test('Server health lets an operator allow screening for a server, with a reason', async ({ page }) => {
  const now = new Date().toISOString()
  const sent: unknown[] = []
  await page.route('**/api/operator/health', route => route.fulfill({ json: {
    runtimeLinked: true,
    checkedAt: now,
    servers: [
      { id: guild, name: 'The Reading Room', state: 'active', suspended: false, watched: true, health: null, liveVersion: null, problems: [], now: [], runtime: null, triageAllowed: false },
    ],
  } }))
  await page.route(`**/api/operator/servers/${guild}/triage`, (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: { allowed: true, changed: true } })
  })
  await page.goto('/dashboard/operator')
  const row = page.getByRole('row', { name: /The Reading Room/ })
  await expect(row).toContainText('Not allowed')
  const open = row.getByRole('button', { name: 'Allow screening for The Reading Room' })
  await open.click()
  await expect(open).toHaveAttribute('aria-expanded', 'true')
  const form = page.getByRole('form', { name: 'Allow screening for The Reading Room' })
  await expect(form).toBeFocused()
  await form.getByRole('button', { name: 'Allow screening' }).click()
  await expect(form.getByRole('alert')).toHaveText('Give a reason of 3 to 500 characters.')
  await expect(form.getByRole('textbox', { name: 'Reason' })).toHaveAttribute('aria-invalid', 'true')
  expect(sent).toEqual([])
  await form.getByRole('textbox', { name: 'Reason' }).fill('Beta server, owner asked')
  await form.getByRole('button', { name: 'Allow screening' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'The Reading Room can now turn screening on.' })).toBeAttached()
  expect(sent).toEqual([{ allowed: true, reason: 'Beta server, owner asked' }])
  await expect(form).toHaveCount(0)
  const stop = row.getByRole('button', { name: 'Stop allowing screening for The Reading Room' })
  await expect(stop).toBeFocused()
  await expect(row).toContainText('Allowed')
})

function screeningFor(options: { mode?: string, allowed?: boolean, isOwner?: boolean, admin?: boolean, truncated?: boolean, needs?: string[] } = {}) {
  const days = Array.from({ length: 31 }, (_, index) => {
    const day = new Date(Date.UTC(2026, 11, 14 - index)).toISOString().slice(0, 10)
    return index < 4
      ? { day, mode: 'shadow', messages: 26410 + index, escalated: 2300, checked: 2287, failed: index === 1 ? 3 : 0, flagged: 4, safeguarding: index === 1 ? 1 : 0 }
      : { day, mode: 'off', messages: 0, escalated: 0, checked: 0, failed: 0, flagged: 0, safeguarding: 0 }
  })
  return {
    mode: options.mode ?? 'shadow',
    liveVersion: 4,
    needs: options.needs ?? [],
    allowed: options.allowed ?? true,
    isOwner: options.isOwner ?? true,
    showSafeguarding: options.admin ?? true,
    near: { used: 200000, total: 250000 },
    periodEnd: '2027-02-04T00:00:00.000Z',
    span: 7,
    days,
    ledger: [
      { at: '2026-12-14T21:04:00.000Z', source: 'allowance', screened: 212, checks: 19, leaseId: 'a91f00000000003c' },
      { at: '2026-12-14T21:01:00.000Z', source: 'pack', screened: 31, checks: 2, leaseId: null },
    ],
    truncated: options.truncated ?? false,
  }
}

async function onScreening(page: Page, answer: ReturnType<typeof screeningFor>) {
  await signedIn(page)
  await page.route(/\/api\/servers\/\d+\/screening\?/, route => route.fulfill({ json: answer }))
}

test('Screening shows the allowance, the mode, each day and usage by minute', async ({ page }) => {
  await onScreening(page, screeningFor())
  await page.goto(`/dashboard/screening?server=${guild}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Screening')
  await expect(page.getByRole('navigation', { name: 'Dashboard' }).getByRole('link', { name: 'Screening' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 2, name: 'You\'ve used 80% of this period\'s screening' })).toBeVisible()
  await expect(page.getByText('200,000 of 250,000 messages screened. If you run out before 4 February')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Screening is in test mode' })).toBeVisible()
  const modes = page.getByRole('group', { name: 'Screening mode' })
  await expect(modes.getByRole('button', { name: /^Test/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(modes.getByRole('button', { name: /^Test/ })).toContainText('Current')
  await expect(page.getByRole('link', { name: 'who receives what' })).toHaveAttribute('href', '/legal/sub-processors')

  const days = page.getByRole('region', { name: 'Daily totals, scrolls sideways' })
  await expect(days.getByRole('row')).toHaveCount(9)
  await expect(days.getByRole('row').nth(1)).toContainText('14 Dec')
  await expect(page.getByText('Showing 8 of 31 days. Some checks failed on 1 of them.')).toBeVisible()
  await page.getByRole('button', { name: 'Show all 31 days' }).click()
  await expect(days.getByRole('row')).toHaveCount(32)

  const usage = page.getByRole('region', { name: 'Usage by minute, scrolls sideways' })
  await expect(usage.getByRole('row').nth(1)).toContainText('14 Dec, 21:04')
  await expect(usage.getByRole('row').nth(1)).toContainText('a91f…3c')
  await expect(usage.getByRole('row').nth(2)).toContainText('Message pack')
  await expect(page.getByRole('link', { name: 'Download usage as CSV' })).toHaveAttribute('href', `/api/servers/${guild}/screening.csv?days=7`)
})

test('Screening saves a new mode and shows the bot\'s refusal in words', async ({ page }) => {
  await onScreening(page, screeningFor())
  const sent: unknown[] = []
  await page.route(/\/api\/servers\/\d+\/screening\/mode$/, async (route) => {
    sent.push(route.request().postDataJSON())
    await route.fulfill({ status: 403, json: { error: 'triage_owner_only' } })
  })
  await page.goto(`/dashboard/screening?server=${guild}`)
  const save = page.getByRole('button', { name: 'Save screening mode' })
  await expect(save).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('group', { name: 'Screening mode' }).getByRole('button', { name: /^On/ }).click()
  await expect(save).not.toHaveAttribute('aria-disabled')
  await save.click()
  await expect(page.getByText('Only the server owner can turn screening on or start a test. Nothing was saved.')).toBeVisible()
  expect(sent).toEqual([{ mode: 'on', basedOn: 4 }])
})

test('Screening offers only off to a manager who isn\'t the owner, and says why', async ({ page }) => {
  await onScreening(page, screeningFor({ mode: 'on', isOwner: false, admin: false, needs: ['llm_enabled'] }))
  await page.goto(`/dashboard/screening?server=${guild}`)
  const modes = page.getByRole('group', { name: 'Screening mode' })
  const shadow = modes.getByRole('button', { name: /^Test/ })
  await expect(shadow).toHaveAttribute('aria-disabled', 'true')
  await expect(shadow).toContainText('Owner only')
  // Playwright waits for a button marked disabled to become enabled; force the click to check it does nothing.
  await shadow.click({ force: true })
  await expect(shadow).toHaveAttribute('aria-pressed', 'false')
  await expect(modes.getByRole('button', { name: /^Off/ })).not.toHaveAttribute('aria-disabled')
  await expect(page.getByText(/^Only the server owner can turn screening on or start a test, as it sends/)).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Safeguarding' })).toHaveCount(0)
  await expect(page.getByText(/^Your configuration files don't turn AI on: set enabled = true/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit the configuration' })).toHaveAttribute('href', `/dashboard/configuration?server=${guild}`)
  await expect(page.getByText('Safeguarding counts are shown to the owner and Administrators only.')).toBeVisible()
})

test('Screening says when it isn\'t open to the server yet, and when rows are left out', async ({ page }) => {
  await onScreening(page, screeningFor({ mode: 'off', allowed: false, truncated: true }))
  await page.goto(`/dashboard/screening?server=${guild}`)
  await expect(page.getByText('Screening isn\'t available for The Reading Room yet.', { exact: false })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Screening mode' }).getByRole('button', { name: /^On/ })).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByText('Only the latest 10,000 rows are shown. Pick fewer days to see the rest.')).toBeVisible()
})
