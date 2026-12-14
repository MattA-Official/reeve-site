---
title: Sub-processors
description: The companies that process your community's data for us, and what each one receives.
summary: Cloudflare hosts Reeve and runs the model that reads messages for the screen. If your community turns AI screening on, Google checks the messages the screen is unsure about, with earlier messages as context. If your community uses AI review, report suggestions or summaries, Anthropic reads the content those features need. Names and user IDs are replaced before any message reaches a model.
updated: 2026-12-14
order: 1
---

### Who we are to your community

You, the server owner, decide how Reeve moderates your community and are the controller of your members' data. We, Reeve, process that data for you, and the companies below process parts of it for us. We use only the companies listed here for your community's moderation data. Billing details are ours, not your community's, and are covered by the customer privacy notice.

### Before any message reaches a model

Reeve replaces names, user IDs, mentions and profile links with labels such as Member A before a message is sent to any model on this page. The model's answer comes back with the same labels, and Reeve puts the names back only for your staff.

The screen reads only members' own messages in channels your community logs. It never reads messages from bots or webhooks, ticket threads, channels left out of logging, Reeve's own channels or your staff. A staff message can appear as context beside a member's message, labelled as staff.

### The list

| Company | What they do for us | What they receive | Where |
| --- | --- | --- | --- |
| Cloudflare | Run Reeve: the bot, each community's database, encrypted nightly backups and the dashboard. Run the embedding model that turns each message into numbers for the screen | Everything Reeve stores for your community, encrypted. If AI screening is on, every message the screen may read, with names replaced | Your community's database and backups are kept in the European Union. The embedding model may run outside the European Union and the UK |
| Google | The check model (Gemini Decision 1), reached through Cloudflare, for messages the screen is unsure about | Only if AI screening is on. Your community's whole rule text, including staff guidance, and each message the screen passes on with up to 10 earlier messages as context, with names replaced | May be outside the European Union and the UK |
| Anthropic | Claude reads flagged conversations for a second opinion, suggests a rule for new reports, and writes summaries a moderator asks for | Only for the features your community turns on. The flagged messages or the report, with names replaced, and the rules the model may read | May be outside the European Union and the UK |

### How much of your community's chat Google sees

The screen passes on about 8 in every 100 messages. Each one goes with up to 10 earlier messages, which are often other members' messages, so the check reads much more of the chat than the messages it was sent for. On a test set of ordinary conversations, 44 in every 100 messages reached Google in at least one check. In a long, busy channel we expect about 62 in every 100. Fewer earlier messages would mean less chat sent but more missed warning signs, and we chose 10.

The check may see messages about a member at risk, and messages under rules your community keeps from AI. It can only send those to your admins. Reeve never passes them on to another model and never acts on them.

Report suggestions are the one other place such messages can reach a model: when a member reports something, Anthropic may read it whatever rule it falls under, unless the report is about a member of staff.

### What the companies may keep

Cloudflare's AI Gateway is set not to log or cache what passes through it. Google's check runs under zero data retention. Anthropic processes content under its commercial terms.

### Changes to this list

We tell server owners before we add or replace a company on this list, so you can object or leave before the change applies.
