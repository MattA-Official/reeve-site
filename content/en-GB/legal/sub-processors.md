---
title: Sub-processors
description: The companies that process your community's data for us, and what each one receives.
summary: Cloudflare hosts Reeve and runs the model that reads messages for the screen. If your community turns AI screening on, Google checks the messages the screen passes on, including a small random sample, with earlier messages as context. If your community uses AI review, report suggestions or summaries, Anthropic reads the content those features need. Reeve replaces the names and user IDs it recognises before any message reaches a model.
updated: 2026-12-14
order: 1
---

### Who we are to your community

You, the server owner, decide how Reeve moderates your community and are the controller of your members' data. We, Reeve, process that data for you, and the companies below process parts of it for us. \[To confirm: the data processing agreement that sets this out, which is not written yet.\] Your account and billing details are ours to look after, not your community's, and will be covered by our own privacy notice.

### Before any message reaches a model

Reeve replaces the names, user IDs, mentions and profile links it recognises with labels such as Member A before a message is sent to any model on this page. The model's answer comes back with the same labels, and Reeve puts the names back only for your staff. A name typed into the text of a message, or another detail that could identify someone, may not be caught.

The screen reads only members' own messages in channels your community logs. It never reads messages from bots or webhooks, ticket threads, channels left out of logging, Reeve's own channels or your staff, and the earlier messages sent as context follow the same rules. A staff message can appear in what Anthropic reads for a report suggestion or a summary, labelled as staff.

### The list

| Company | What they do for us | What they receive | Where |
| --- | --- | --- | --- |
| Cloudflare \[to confirm: legal entity\] | Run Reeve: the bot, each community's database, nightly backups and the dashboard. Run the embedding model (bge-m3 on Workers AI) that turns each message into numbers for the screen | Everything Reeve stores for your community. Message text, transcripts, evidence and similar content are encrypted with your community's own key. If AI screening is on, every message the screen may read, with names replaced | Each community's database is held with EU jurisdiction. The embedding model may run outside the European Union and the UK. \[To confirm: where backups, the bot and the dashboard's data are held\] |
| Google \[to confirm: legal entity\] | The check model (Gemini Decision 1), reached through Cloudflare, for messages the screen passes on and a small random sample | Only if AI screening is on. Your community's whole rule text, including staff guidance and rules kept from other AI, and each message checked with up to 10 earlier messages as context, with names replaced | May be outside the European Union and the UK |
| Anthropic \[to confirm: legal entity\] | Claude reads flagged conversations for a second opinion, suggests a rule for new reports, and writes summaries a moderator asks for | Only for the features your community turns on. The flagged messages or the report, with names replaced, and the rules the model may read | May be outside the European Union and the UK |

Stripe takes subscription payments for us. It holds the card details, which Reeve never sees, and the billing name and address, invoices and payment history of the person who pays, and may process them in the United States under its data processing agreement. That is our customer's data, not your community's: Stripe never receives moderation data, so it isn't on the list above. Reeve keeps only the customer ID Stripe gives the person who pays, and the payment events Stripe sends us, for 30 days. Erasing a dashboard account deletes the customer at Stripe too; Stripe keeps its own records of past payments where the law requires.

\[To confirm: the transfer mechanism for each company, and whether any other company, such as an email provider, touches your community's data.\]

### How much of your community's chat Google sees

The screen passes on about 8 or 9 in every 100 messages. That includes about 1 in every 200 picked at random, so we can measure what the screen misses. The share varies from community to community. Each message checked goes with up to 10 earlier messages, which are often other members' messages, so the check reads much more of the chat than the messages it was sent for.

On a test set of 85 invented conversations, 44 in every 100 messages reached Google in at least one check. For a long, busy channel we estimate about 62 in every 100. That is a calculation, not a measurement, and real chat may differ. Fewer earlier messages would mean less chat sent but more missed warning signs, and we chose 10.

Test mode counts as on. In test mode the screen reads messages and sends some to Google as it would when on, but shows your moderators nothing, except a message about a member who may be at risk, which still goes to your admins.

The check may see messages about a member at risk, and messages under rules your community keeps from AI. It can only send those to your admins. Reeve never passes them on to another model and never acts on them.

Apart from the embedding model, which turns every message the screen may read into numbers, report suggestions are the one other place such messages can reach a model: when a member reports something, Anthropic may read it whatever rule it falls under, unless the report is about a member of staff.

### What the companies may keep

Cloudflare's AI Gateway, which carries every model call on this page, is set not to log or cache what passes through it. Google's check is reached through Cloudflare under a zero data retention arrangement, as Cloudflare's documentation describes it. \[To confirm: that this covers Google's abuse monitoring.\] Anthropic processes content under its commercial terms. \[To confirm: Anthropic's retention period and transfer mechanism.\]

### Changes to this list

We tell server owners before we add or replace a company on this list, so you can object or leave before the change applies. \[To confirm: the notice period, in the data processing agreement.\]
