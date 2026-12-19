// The control plane for hosted Reeve: who the customers are, what they pay for, what they used and their
// configuration. The tables follow the hosted plan's section 5 (Warden, docs/project/hosted-plan.md).
//
// Moderation data never comes here. Cases, reports, tickets, appeals, messages and evidence stay in each
// server's own database, owned by the bot. Nothing in these tables names a member of a community: the
// only people recorded are those who sign in to manage a server, and the operators.
//
// Discord IDs are snowflakes, kept as text so they never lose precision in JavaScript. Times are Unix
// seconds (Drizzle's `timestamp` mode). Money is in pence.
import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

// Where a server is in its life with Reeve. `onboarding` means the bot is in the server, or the owner has
// started signing up, but there is no trial or subscription yet. The rest follow the plan's state diagram.
export const SERVER_STATES = [
  'onboarding',
  'trial',
  'active',
  'grace',
  'limited',
  'past_due',
  'cancelled',
  'pending_deletion',
  'deleted',
] as const
export type ServerState = typeof SERVER_STATES[number]

// The ways a screened message is counted, as in the allowance model.
export const USAGE_METHODS = ['gate', 'full', 'edit'] as const
// What a plan charges for (ADR 0040): one unit per message learned triage screens; the closer check on the
// few it is unsure of costs nothing more. The bot meters this (warden S7).
export interface PlanUnitRates { screened: number }
// Where counted units were paid from, in the order they are spent.
// `byok`: the server brings its own keys, so its units are counted but never limited.
export const USAGE_SOURCES = ['allowance', 'pack', 'payg', 'byok'] as const

// One row per person who signs in with Discord to manage a server. Not a member record.
export const accounts = sqliteTable('accounts', {
  // The Discord user ID.
  id: text('id').primaryKey(),
  // Not written: sign-in has no email scope, and billing reads the payer's email from Stripe when it needs
  // it rather than keeping a copy that goes stale (privacy review of B3, 18 Dec 2026).
  email: text('email'),
  // The person's Stripe customer, made the first time they pay (server/utils/billing.ts). One per account,
  // so Stripe's portal shows all the servers they pay for together.
  stripeCustomerId: text('stripe_customer_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp' }).notNull(),
}, table => [
  uniqueIndex('accounts_stripe_customer').on(table.stripeCustomerId),
])

// The tenant: one row per Discord server Reeve is in or has been signed up for.
export const servers = sqliteTable('servers', {
  // The Discord guild ID.
  id: text('id').primaryKey(),
  // Cached from Discord for the dashboard; Discord is the source.
  name: text('name').notNull(),
  approximateMemberCount: integer('approximate_member_count'),
  memberCountReadAt: integer('member_count_read_at', { mode: 'timestamp' }),
  state: text('state', { enum: SERVER_STATES }).notNull(),
  // Who signed the server up and pays for it.
  // Emptied if the account is erased; the server and its billing history stay.
  ownerAccountId: text('owner_account_id').references(() => accounts.id, { onDelete: 'set null' }),
  // Set while an operator has suspended the server: the bot is stopped and no lease is issued. The
  // lifecycle state is left alone, so resuming returns it to where it was.
  suspendedAt: integer('suspended_at', { mode: 'timestamp' }),
  // Whether Reeve's operators let the owner turn learned triage on (Warden ADR 0040). Off by default, and
  // kept off during the beta until the legal drafts are final. Turning it off stops nobody already
  // screening: it only refuses the next move away from off.
  triageAllowed: integer('triage_allowed', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
}, table => [
  index('servers_state').on(table.state),
  index('servers_owner').on(table.ownerAccountId),
])

// Who may manage which server: the owner, or anyone with Manage Server. A cache of Discord's answer,
// refreshed at each sign-in and checked again with Discord before anything sensitive.
export const serverManagers = sqliteTable('server_managers', {
  serverId: text('server_id').notNull().references(() => servers.id, { onDelete: 'cascade' }),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  isOwner: integer('is_owner', { mode: 'boolean' }).notNull(),
  checkedAt: integer('checked_at', { mode: 'timestamp' }).notNull(),
}, table => [
  primaryKey({ columns: [table.serverId, table.accountId] }),
  index('server_managers_account').on(table.accountId),
])

// Plans are versioned: a change of price or rate is a new row, so history keeps the terms it ran under.
export const plans = sqliteTable('plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // small, medium or large.
  key: text('key').notNull(),
  memberLimit: integer('member_limit').notNull(),
  monthlyUnits: integer('monthly_units').notNull(),
  // Report triages a month under fair use.
  triageLimit: integer('triage_limit').notNull(),
  // Units counted for each message learned triage screens, its closer check included: { "screened": 1 }.
  // Plans from before learned triage hold { "gate": 1, "full": 6, "edit": 1 }; nothing meters by it.
  unitRates: text('unit_rates', { mode: 'json' }).$type<PlanUnitRates | Record<typeof USAGE_METHODS[number], number>>().notNull(),
  supportLevel: text('support_level').notNull(),
  monthlyPricePence: integer('monthly_price_pence').notNull(),
  stripePriceId: text('stripe_price_id'),
  activeFrom: integer('active_from', { mode: 'timestamp' }).notNull(),
  // Empty while the plan is on sale.
  activeTo: integer('active_to', { mode: 'timestamp' }),
}, table => [
  uniqueIndex('plans_key_active_from').on(table.key, table.activeFrom),
])

// Stripe's view of a server's subscription. Written only by the Stripe webhook handler.
export const subscriptions = sqliteTable('subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  serverId: text('server_id').notNull().references(() => servers.id),
  planId: integer('plan_id').notNull().references(() => plans.id),
  stripeCustomerId: text('stripe_customer_id').notNull(),
  stripeSubscriptionId: text('stripe_subscription_id').notNull(),
  // Stripe's own status string (trialing, active, past_due, canceled and so on).
  status: text('status').notNull(),
  trialEndsAt: integer('trial_ends_at', { mode: 'timestamp' }),
  currentPeriodStart: integer('current_period_start', { mode: 'timestamp' }),
  currentPeriodEnd: integer('current_period_end', { mode: 'timestamp' }),
  cancelAtPeriodEnd: integer('cancel_at_period_end', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
}, table => [
  uniqueIndex('subscriptions_stripe_id').on(table.stripeSubscriptionId),
  index('subscriptions_server').on(table.serverId),
])

// What the bot obeys for a server, derived from its subscription, grace, packs and operator grants.
export const entitlements = sqliteTable('entitlements', {
  serverId: text('server_id').primaryKey().references(() => servers.id),
  monthlyAllowance: integer('monthly_allowance').notNull(),
  graceEndsAt: integer('grace_ends_at', { mode: 'timestamp' }),
  limitedFrom: integer('limited_from', { mode: 'timestamp' }),
  // Pay as you go: empty when it is off, otherwise the most the owner will spend in a month.
  paygBudgetPence: integer('payg_budget_pence'),
  bringYourOwnKeys: integer('bring_your_own_keys', { mode: 'boolean' }).notNull().default(false),
  source: text('source', { enum: ['plan', 'grace', 'operator'] }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
}, table => [
  check('entitlements_allowance_not_negative', sql`${table.monthlyAllowance} >= 0`),
])

// Top-ups. Spent oldest first, after the monthly allowance and before pay as you go.
export const messagePacks = sqliteTable('message_packs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  serverId: text('server_id').notNull().references(() => servers.id),
  unitsBought: integer('units_bought').notNull(),
  unitsLeft: integer('units_left').notNull(),
  boughtAt: integer('bought_at', { mode: 'timestamp' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  // Empty for packs an operator grants.
  stripePaymentId: text('stripe_payment_id'),
}, table => [
  index('message_packs_server').on(table.serverId, table.boughtAt),
  uniqueIndex('message_packs_stripe_payment').on(table.stripePaymentId),
  check('message_packs_units_left', sql`${table.unitsLeft} >= 0 AND ${table.unitsLeft} <= ${table.unitsBought}`),
])

// Counts only, never content. One row per server, hour and source of payment.
export const usageHourly = sqliteTable('usage_hourly', {
  serverId: text('server_id').notNull().references(() => servers.id),
  // The start of the hour.
  hour: integer('hour', { mode: 'timestamp' }).notNull(),
  source: text('source', { enum: USAGE_SOURCES }).notNull(),
  gateUnits: integer('gate_units').notNull().default(0),
  fullUnits: integer('full_units').notNull().default(0),
  editUnits: integer('edit_units').notNull().default(0),
  triageCount: integer('triage_count').notNull().default(0),
  // Learned triage (ADR 0040, plan S7): messages embedded and scored, the billing unit, and how many of
  // those got the closer check, shown to the owner but not billed. Never more checks than messages.
  screenedMessages: integer('screened_messages').notNull().default(0),
  triageChecks: integer('triage_checks').notNull().default(0),
}, table => [
  primaryKey({ columns: [table.serverId, table.hour, table.source] }),
])

// The runtime's own count of the Workers AI calls it made for a server in one hour (S7). For reconciling
// with the bot's counts and for abuse alerts; never billed. A later report for the hour replaces it.
export const usageRuntimeCounts = sqliteTable('usage_runtime_counts', {
  serverId: text('server_id').notNull().references(() => servers.id, { onDelete: 'cascade' }),
  hour: integer('hour', { mode: 'timestamp' }).notNull(),
  embedCalls: integer('embed_calls').notNull(),
  embeddedMessages: integer('embedded_messages').notNull(),
  checks: integer('checks').notNull(),
  checkInputTokens: integer('check_input_tokens').notNull(),
  // Calls through the runtime's Anthropic route (report triage, summaries, stage 2); input includes cache
  // reads and writes.
  claudeCalls: integer('claude_calls').notNull().default(0),
  claudeInputTokens: integer('claude_input_tokens').notNull().default(0),
  claudeOutputTokens: integer('claude_output_tokens').notNull().default(0),
  receivedAt: integer('received_at', { mode: 'timestamp' }).notNull(),
}, table => [
  primaryKey({ columns: [table.serverId, table.hour] }),
])

// Units handed to a server's bot in advance, so it can count locally without a call per batch.
// Unspent units come back when the next lease is issued; a lease never settled counts as spent.
export const usageLeases = sqliteTable('usage_leases', {
  // A random ID the bot quotes when it settles the lease.
  id: text('id').primaryKey(),
  serverId: text('server_id').notNull().references(() => servers.id),
  unitsIssued: integer('units_issued').notNull(),
  // Where the units came from, in the order the bot spends them. The pack part is in packSpends.
  fromAllowance: integer('from_allowance').notNull().default(0),
  fromPayg: integer('from_payg').notNull().default(0),
  fromByok: integer('from_byok').notNull().default(0),
  packSpends: text('pack_spends', { mode: 'json' }).$type<{ packId: number, units: number }[]>().notNull().default([]),
  // The usage period the allowance and pay-as-you-go parts were spent from.
  periodStart: integer('period_start', { mode: 'timestamp' }).notNull(),
  // The runtime's x-reeve-request-id that asked for it, so a retry gets the same lease.
  requestId: text('request_id').notNull(),
  // Empty until the lease is settled.
  unitsReturned: integer('units_returned'),
  // The request ID of the call that settled it, so its refunds run once.
  settledBy: text('settled_by'),
  issuedAt: integer('issued_at', { mode: 'timestamp' }).notNull(),
  settledAt: integer('settled_at', { mode: 'timestamp' }),
}, table => [
  index('usage_leases_server').on(table.serverId, table.issuedAt),
  uniqueIndex('usage_leases_request').on(table.serverId, table.requestId),
  check('usage_leases_returned', sql`${table.unitsReturned} IS NULL OR (${table.unitsReturned} >= 0 AND ${table.unitsReturned} <= ${table.unitsIssued})`),
])

// A server's balance for one usage period (its Stripe billing period, or a calendar month without one).
// The checks make a lease that would overspend fail its whole batch, so no two leases spend the same units.
export const usagePeriods = sqliteTable('usage_periods', {
  serverId: text('server_id').notNull().references(() => servers.id),
  periodStart: integer('period_start', { mode: 'timestamp' }).notNull(),
  periodEnd: integer('period_end', { mode: 'timestamp' }).notNull(),
  // The allowance in force, raised or lowered as the entitlement changes, never below what is used.
  allowance: integer('allowance').notNull(),
  allowanceUsed: integer('allowance_used').notNull().default(0),
  // The pay-as-you-go budget in units; 0 when it is off.
  paygLimit: integer('payg_limit').notNull().default(0),
  paygUsed: integer('payg_used').notNull().default(0),
}, table => [
  primaryKey({ columns: [table.serverId, table.periodStart] }),
  check('usage_periods_allowance', sql`${table.allowanceUsed} >= 0 AND ${table.allowanceUsed} <= ${table.allowance}`),
  check('usage_periods_payg', sql`${table.paygUsed} >= 0 AND ${table.paygUsed} <= ${table.paygLimit}`),
])

// Each saved reeve.toml. In hosted mode this is where the bot's configuration comes from. The text may
// name roles and channels, never members.
export const configVersions = sqliteTable('config_versions', {
  serverId: text('server_id').notNull().references(() => servers.id),
  version: integer('version').notNull(),
  // The bot's config bundle: file name to text (warden.toml, automod.toml, rules/public.toml and so on).
  // Written once; a change is a new version.
  files: text('files', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
  // SHA-256 of the bundle's canonical JSON (keys sorted), hex.
  hash: text('hash').notNull(),
  // Saved on the website, with /config set in Discord, or by a timed /config set running out (ADR 0033).
  savedFrom: text('saved_from', { enum: ['website', 'discord', 'expiry'] }).notNull(),
  // The Discord user ID of whoever saved it. Empty for a timed change running out.
  savedBy: text('saved_by'),
  // The setting a timed change restored, such as `llm.enabled`. Empty otherwise.
  changedKey: text('changed_key'),
  savedAt: integer('saved_at', { mode: 'timestamp' }).notNull(),
  validation: text('validation', { enum: ['unchecked', 'valid', 'invalid'] }).notNull(),
  // The bot's errors in words, as JSON, when the check failed.
  validationErrors: text('validation_errors', { mode: 'json' }).$type<string[]>(),
  live: integer('live', { mode: 'boolean' }).notNull().default(false),
  // The runtime's x-reeve-request-id for a version saved with /config set, so a retried call writes nothing
  // new. Empty for versions saved on the website.
  requestId: text('request_id'),
}, table => [
  primaryKey({ columns: [table.serverId, table.version] }),
  uniqueIndex('config_versions_request').on(table.serverId, table.requestId),
  // At most one live version per server.
  uniqueIndex('config_versions_one_live').on(table.serverId).where(sql`${table.live} = 1`),
])

// The last health report from each server's runtime. Counts and times only, one row per server.
export const serverHealth = sqliteTable('server_health', {
  serverId: text('server_id').primaryKey().references(() => servers.id, { onDelete: 'cascade' }),
  gatewayConnected: integer('gateway_connected', { mode: 'boolean' }).notNull(),
  lastBatchAt: integer('last_batch_at', { mode: 'timestamp' }),
  lastReviewAt: integer('last_review_at', { mode: 'timestamp' }),
  configVersion: integer('config_version'),
  // When the bot last loaded its config, and when the server's last nightly backup finished. Empty when the
  // runtime didn't say; `backupsReported` tells "no backup yet" from a runtime that doesn't report them.
  configLoadedAt: integer('config_loaded_at', { mode: 'timestamp' }),
  lastBackupAt: integer('last_backup_at', { mode: 'timestamp' }),
  backupsReported: integer('backups_reported', { mode: 'boolean' }).notNull().default(false),
  // When the runtime measured it, and when it reached the site.
  measuredAt: integer('measured_at', { mode: 'timestamp' }).notNull(),
  receivedAt: integer('received_at', { mode: 'timestamp' }).notNull(),
})

// The kinds of problem the health check (O1) alerts operators about.
export const HEALTH_PROBLEMS = ['silent', 'gateway', 'config', 'backup'] as const
export type HealthProblem = typeof HEALTH_PROBLEMS[number]

// One problem with one server, from when the health check first saw it until it cleared. Operators are told
// once when it starts and once when it clears. Times and kinds only.
export const healthAlerts = sqliteTable('health_alerts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  serverId: text('server_id').notNull().references(() => servers.id, { onDelete: 'cascade' }),
  problem: text('problem', { enum: HEALTH_PROBLEMS }).notNull(),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  clearedAt: integer('cleared_at', { mode: 'timestamp' }),
  // When the operators' channel was told. Empty until a send works, so a failed send is tried again.
  startSentAt: integer('start_sent_at', { mode: 'timestamp' }),
  clearSentAt: integer('clear_sent_at', { mode: 'timestamp' }),
}, table => [
  index('health_alerts_open').on(table.serverId, table.clearedAt),
  // At most one open alert per problem, so two checks running at once can't both open one.
  uniqueIndex('health_alerts_one_open').on(table.serverId, table.problem).where(sql`${table.clearedAt} is null`),
])

// Every change of a server's lifecycle state, and why.
export const lifecycleEvents = sqliteTable('lifecycle_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  serverId: text('server_id').notNull().references(() => servers.id),
  fromState: text('from_state', { enum: SERVER_STATES }),
  toState: text('to_state', { enum: SERVER_STATES }).notNull(),
  reason: text('reason').notNull(),
  actorType: text('actor_type', { enum: ['owner', 'operator', 'stripe', 'system'] }).notNull(),
  // The Discord user ID for an owner or operator; empty for Stripe and the system.
  actorId: text('actor_id'),
  at: integer('at', { mode: 'timestamp' }).notNull(),
}, table => [
  index('lifecycle_events_server').on(table.serverId, table.at),
])

// Exports a manager asked for. The download link lasts 7 days.
export const exports = sqliteTable('exports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  serverId: text('server_id').notNull().references(() => servers.id),
  // Emptied if the account is erased.
  requestedBy: text('requested_by').references(() => accounts.id, { onDelete: 'set null' }),
  state: text('state', { enum: ['queued', 'running', 'ready', 'failed', 'expired'] }).notNull(),
  objectKey: text('object_key'),
  requestedAt: integer('requested_at', { mode: 'timestamp' }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
}, table => [
  index('exports_server').on(table.serverId, table.requestedAt),
])

// Every operator action, including looking at a server.
export const adminAudit = sqliteTable('admin_audit', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // The operator's Discord user ID.
  operatorId: text('operator_id').notNull(),
  action: text('action').notNull(),
  serverId: text('server_id').references(() => servers.id),
  reason: text('reason').notNull(),
  at: integer('at', { mode: 'timestamp' }).notNull(),
}, table => [
  index('admin_audit_at').on(table.at),
  index('admin_audit_server').on(table.serverId, table.at),
])

// Stripe events already handled, so a redelivery changes nothing.
export const webhookEvents = sqliteTable('webhook_events', {
  // Stripe's event ID.
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  receivedAt: integer('received_at', { mode: 'timestamp' }).notNull(),
  processedAt: integer('processed_at', { mode: 'timestamp' }),
})
