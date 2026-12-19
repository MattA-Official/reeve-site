# Reeve website

The marketing and documentation site for Reeve, moderation for a single Discord community.

Built with Nuxt 4.6.4 and Bun in the Citation design (the bento citation layout). Every page is prerendered; only the `/api` routes (the beta sign-up and, on staging, Discord sign-in for the dashboard) run on the server, with NuxtHub and Cloudflare D1.

## Getting started

You need [Bun](https://bun.sh) 1.4.4 and Node 24 (see `.nvmrc`).

```sh
bun install
bun run dev
```

| Command | What it does |
| --- | --- |
| `bun run dev` | Starts the dev server on http://localhost:3000 |
| `bun run lint` | ESLint, which also handles formatting |
| `bun run typecheck` | Vue and TypeScript type checks |
| `bun run test` | Unit and component tests (Vitest) |
| `bun run test:e2e` | Builds the site, then runs browser tests on the prerendered output at 1440px and 390px (Playwright) |
| `bun run build` | Prerenders the pages into `.output/public` and builds the `/api` server |
| `bun run check` | Lint, types, unit tests and the build, as CI runs them |

Set `NUXT_PUBLIC_SITE_URL` (see `.env.example`) once the domain is chosen. Until then the build uses `https://reeve.invalid`.

## Deploying

The site runs on Cloudflare Workers with a D1 database, deployed by Workers Builds from `main`. Locally and in CI, NuxtHub uses a SQLite file in `.data/db/` instead.

| Environment | Worker | D1 database (EU jurisdiction) | Deploys |
| --- | --- | --- | --- |
| Staging | `reeve-site-staging` (on the account's workers.dev subdomain) | `reeve-staging` | On every push to `main` |
| Production | `reeve-site` | `reeve-production` | By hand: start a build of `main` from the Worker's Builds tab. Automatic builds are off until launch |

Each Worker's build sets `NUXT_HUB_D1_DATABASE_ID` and `REEVE_ENVIRONMENT` (`staging` or `production`), builds with `bun run build`, then runs:

```sh
bunx wrangler@4.173.1 d1 migrations apply DB --remote --config .output/server/wrangler.json && bunx wrangler@4.173.1 deploy
```

so migrations reach D1 before the new code goes live, and a failed migration stops the deploy. Migrations are forward-only: the old code must keep working against the new schema for the moments between the two steps. The build copies them to `.output/server/db/migrations/sqlite/`.

`REEVE_ENVIRONMENT` also writes the Worker's plain variables into `wrangler.json` (see `nuxt.config.ts`), because a deploy replaces any set by hand. Secrets are set on each Worker and survive deploys:

| Secret | Where | What |
| --- | --- | --- |
| `NUXT_APP_SECRET` | Both | Seals the sign-in cookies. Different per environment; changing it signs everyone out |
| `NUXT_DISCORD_CLIENT_SECRET` | Staging | The Discord application's OAuth2 client secret |
| `NUXT_INTERNAL_LINK_SECRET` | Staging | Signs the runtime's calls to `/api/internal/**`. The same value as the runtime's `INTERNAL_LINK_SECRET` |

`/api/beta` answers 404 and stores nothing until `betaSignup` is on in `app/app.config.ts`; the checklist for turning it on is issue #10. The `beta:purge` task runs daily at 03:00 UTC through the Cron Trigger the build declares, and deletes sign-up requests past their retention: 30 days after a place is offered or declined, and a year after the request at the latest.

### The dashboard and Discord sign-in

The owner dashboard lives in `layers/dashboard` (a Nuxt layer, registered automatically). Its routes answer 404 unless `NUXT_DASHBOARD_ENABLED` is true, which the build sets on staging, and on production once `launched` is true in `launch.ts`. Sign-in also needs a Discord application: set `NUXT_DISCORD_CLIENT_ID` and `NUXT_DISCORD_REDIRECT_URI` (the full URL of `/api/auth/callback`, also listed under the application's OAuth2 redirects) as build variables on the staging Worker, and the client secret as a Worker secret.

When `NUXT_DASHBOARD_ALLOWED_USERS` (a comma-separated build variable) lists Discord user IDs, only those people may sign in, on any deploy. When it is empty, everyone may sign in on production once Reeve has launched (public sign-up), and no one on staging, locally or in CI, so a lost variable never opens a test deploy. A list that is set but holds no valid ID lets no one in. Anyone turned away is refused before anything about them is stored, and their token is revoked. Signing in stores an `accounts` row (Discord user ID and two times) and `server_managers` rows: both need a retention rule and a place in the privacy notice before production launches with an empty list.

Sign-in asks Discord for `identify` and `guilds` only. The session is a sealed, HttpOnly cookie (`reeve-session`, at most 7 days); nothing about it is stored on the server. Signing out revokes its Discord token, so a copied cookie stops working too. `/api/auth/**` is rate limited by IP. Anything sensitive asks Discord again whether the person owns or has Manage Server in the server (`requireManager`). Every `/api` request that changes data must come from this site (`server/middleware/same-origin.ts`), except `/api/stripe/` and `/api/internal/`, which check their own signatures.

### The link to the runtime

The control plane and hosted Reeve's runtime Worker (`hosting/reeve-runtime` in the Warden repo) call each other by service binding; the contract is `hosting/c3-c4-contract.md` in the project's files.

- **Site to runtime**: the `RUNTIME` binding, RPC on the runtime's `ControlLink` entrypoint (`server/utils/runtime.ts`). The build adds it only when `REEVE_RUNTIME_SERVICE` names the runtime Worker, because a deploy fails while the entrypoint doesn't exist. Without it, routes that need the runtime answer 503.
- **Runtime to site**: `/api/internal/servers/<guild>/…` (`config-versions`, `config`, `health`), each signed with HMAC-SHA256 in `x-reeve-signature` (`server/utils/internal-link.ts`). Unsigned, wrongly signed or stale calls get 401.

The config service keeps each server's config bundle in `config_versions` (one live version per server). The dashboard's `/api/servers/<guild>/config` routes check with the bot, save, push and only then make a version live; a version saved with `/config set` in Discord arrives from the runtime and goes live only if it was based on the live one.

### Operator admin

`/api/operator/**` lets Reeve's own operators find a server, see its plan, usage, health and history, grant screened messages, suspend and resume it, queue an export, and start a deletion once nothing is paid for. Every action, looking included, is written to `admin_audit` with a reason. Operators are the Discord IDs in `NUXT_DASHBOARD_OPERATORS` (comma-separated, a build variable like the allowlist, and on the allowlist too). Everyone else gets 404. Extending a trial (1 to 30 days) moves the trial end on the Stripe subscription; it answers 503 while billing isn't set up.

People can delete their own dashboard account on its Your account page (`POST /api/account/erasure`, which signs them out). When someone asks by other means, `POST /api/operator/accounts/<discord id>/erasure` (with a reason) deletes the account, which servers it manages, and its customer at Stripe (`server/utils/account-erasure.ts`). It refuses while the account pays for a running plan (cancel first) and, for an account with a Stripe customer, while Stripe isn't set up. The audit row keeps the reason, not the ID. `NUXT_ACCOUNT_RETENTION_MONTHS` turns on erasing accounts nobody has signed in to for that many months in `lifecycle:daily`; it is 0 (off) until a period is chosen and the privacy page says it.

Resuming lifts an operator's suspension. The bot starts again only when the lifecycle doesn't keep it stopped: not once deletion has started, and not for a cancelled server whose paid time has run out. A cancelled server can be deleted only once its paid time has run out. Grants are refused once deletion has started, and exports once a server is deleted.

Not done yet: a retention period for `admin_audit` (to be decided with the privacy page), and a unique index so two exports can't be queued by requests arriving together (the check-then-insert can race).

### The usage meter

The runtime asks `POST /api/internal/servers/<guild>/leases` for units to spend, and reports hourly totals to `…/usage` (contract section 7). Each lease is one D1 batch: settle the last lease, give back what it didn't spend, spend from the allowance, then packs, then pay as you go. Table checks stop two leases spending the same units. The lease size and the pay-as-you-go price are drafts, set by `NUXT_METERING_LEASE_UNITS` (default 10,000) and `NUXT_METERING_PAYG_PENCE_PER100K` (default 300).

### Billing with Stripe

Billing runs on Stripe (`server/utils/billing.ts`, `stripe.ts`, `stripe-webhook.ts`), on a small fetch client pinned to API version `2026-12-16.endive`. Card details only ever reach Stripe: people pay on Stripe Checkout and change their card in Stripe's customer portal.

- **Catalogue (B1).** `bun scripts/stripe-setup.ts` (with `STRIPE_SECRET_KEY` in the environment, a test key unless `--live`) makes a product and price for each plan and pack. Prices are found by lookup key (`reeve_plan_<key>_monthly`, `reeve_pack_<key>`), so no price ID goes into config. Before anyone is sent to pay, the price in Stripe is checked against the price the page shows; a difference refuses the payment. Run it again after changing a price: the new price takes over the lookup key. `--webhook <site>/api/stripe/webhook` creates the endpoint with the events in `HANDLED_EVENTS` and prints its signing secret once; `--portal <site>/dashboard/billing` makes a portal configuration (card, invoices and billing details only).
- **Secrets.** `NUXT_STRIPE_SECRET_KEY` and `NUXT_STRIPE_WEBHOOK_SECRET` as Worker secrets, and optionally `NUXT_STRIPE_PORTAL_CONFIGURATION`. A live key is refused anywhere but production. Without a key, sign-up keeps its stand-in payment step and `/api/stripe/webhook` answers 404.
- **Checkout and portal (B2).** Sign-up (`POST /api/sign-up`) answers with a Checkout address: card up front, 30 days' trial for a server that never had a plan. A sign-up checkout stays open 35 minutes (Stripe allows no less than 30), and starting a new one closes the server's earlier ones. Back from Stripe, `POST /api/sign-up/complete` checks the checkout with Stripe, writes the subscription as the webhook would (so the server is on its trial before the bot joins), then tells the runtime about the server. `/api/servers/<guild>/billing/…` changes the plan (Stripe prorates), cancels at the period's end or takes that back, opens the portal, and buys packs (one-off Checkout with an invoice for the receipt). Only the account that signed the server up and pays may do these; other managers see the plan.
- **Webhooks (B3).** The only writer of `subscriptions` and `message_packs`. Signatures are checked on the raw body (five minutes' tolerance); each event ID is kept in `webhook_events` and a repeat changes nothing; a subscription event reads the subscription from Stripe as it is now, so events arriving out of order can't undo a newer state. A subscription or payment with no guild ID isn't Reeve's (made by hand, or another product on the account) and is ignored; one for an unknown server or plan answers 500 so Stripe retries and it shows as failed. A second running subscription for a server is cancelled at once and written to the operators' audit log (`admin_audit`, operator `stripe`), which says whether it needs a refund. Each Stripe customer is one Discord account (`accounts.stripe_customer_id`); the customer carries no Discord ID, the subscription only the guild ID.

Still to decide or build: VAT (prices are sent as tax-exclusive; Stripe Tax is off until the company is VAT registered), annual plans, pay as you go (B4), and the matching Discord SKUs before live billing.

### Closing a request

When a place is offered or a request is declined, set `closed_at` so the 30-day clock starts. From `.output/server`, with the server name and address from the request:

```sh
wrangler d1 execute DB --remote --command "UPDATE beta_requests SET closed_at = unixepoch() WHERE server = '…' AND email = '…'"
```

### Running somewhere other than Cloudflare

The rate limit on `/api/beta` keys on `CF-Connecting-IP` on Workers. Anywhere else it falls back to `X-Forwarded-For`, which a client can forge, so put the site behind a proxy that overwrites that header.

## Working with Claude Code

The repo is set up for agentic work:

- `CLAUDE.md`: the stack, commands, non-negotiables and working method.
- `.claude/rules/`: rules that load by path (components, styles, content, pages, tests).
- `.claude/agents/`: reviewers for design fidelity, accessibility, copy and privacy.
- `.claude/skills/`: our skills (`reeve-design-system`, `reeve-copy`, `page-from-board`) and vendored Nuxt and Vue skills (see `VENDORED.md`).
- `.claude/hooks/`: Bun-only installs with exact versions, no secrets, ESLint after every edit, and lint, types and tests before a session finishes.
- `.mcp.json`: the official Nuxt MCP server and Playwright MCP.
- `design/`: where the designs live and which boards each page is built from.
