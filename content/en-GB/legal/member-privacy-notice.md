---
title: Member privacy notice
description: How Reeve handles members' data on behalf of each community.
summary: Your community's staff use Reeve to keep the server safe. Reeve keeps a short log of messages, records moderation decisions, and handles reports, tickets and appeals. If your community turns AI on, models from Cloudflare, Google and Anthropic read some messages, after Reeve replaces the names and user IDs it recognises. AI can only delete a message or time a member out for up to an hour, and a person can undo either.
updated: 2026-12-14
order: 2
---

### Who is responsible

This notice is for you if you are a member of a Discord community that uses Reeve. The community's owner decides how Reeve is used and is responsible for your data. We, Reeve, process it for them. Ask your community's staff about anything on this page first. They can reach us if they need to.

\[To confirm: how members contact each community's owner and Reeve, any data protection contact, the lawful basis (we expect legitimate interests), the condition for sensitive details that can appear in reports, and the minimum age.\]

### Where your data comes from

Reeve gets your data from Discord: your messages, your user ID and roles, and what you do in the server. It also gets it from other members, when they report something you said or did, or mention you in a ticket.

### What Reeve keeps, and for how long

These are the standard periods. Your community can change some of them within set limits.

- **Message log:** messages in the channels your community logs, so staff can see what was said after a message is edited or deleted. 14 days, which your community can set between 7 and 30.
- **Voice:** which voice channels you were in, and when, so staff can check a voice report. Never audio or what was said. Kept with the message log.
- **Moderation records:** warnings, timeouts, kicks and bans, with the rule and the reason. The reasons are cleared after 2 years, or a year after a ban ends. The rest of the record is kept for 6 years after that, so staff can act consistently and decisions can be checked later.
- **Reports:** what was reported, with the messages around it, which can include yours. 1 year after the report is resolved, or 3 years for a report about a member of staff.
- **Tickets:** the conversation in your ticket. Your community sets this for each kind of ticket, usually 1 year, and at least 3 years for safeguarding tickets and complaints about staff.
- **Appeals:** what you wrote and what was decided, kept with the case they are about.
- **Concerns:** what you raised and what was found. 2 years after the finding.
- **AI records:** what a model concluded about a report or a flagged conversation, with names replaced. 1 year.
- **Screening examples:** if AI screening is on, for messages the check reads, messages a moderator corrects, and a small random sample: the message and author IDs, what the check concluded, and the numbers the embedding model made from the message. Never the message text. 30 days, which your community can set between 1 and 90.
- Your Discord user ID and the roles Reeve needs to see. Reeve does not ask Discord for your email address.

### When AI reads your messages

AI is off unless your community's owner turns it on. If they do, here is what each company receives. \[To confirm: the default for each AI feature in hosted Reeve.\]

- **Cloudflare** turns each message the screen may read into numbers, so a small model can spot messages that might break a rule or suggest someone is at risk.
- **Google** checks about 8 or 9 in every 100 messages: mostly ones that small model scores as most likely to break a rule or show someone at risk, plus about 1 in every 200 picked at random so we can measure what it misses. Each goes with up to 10 earlier messages for context. Because of that context, Google sees a large share of the chat: 44 in every 100 messages on a test set of invented conversations.
- **Anthropic** reads flagged conversations for a second opinion, suggests a rule when a member sends a report, and writes summaries when a moderator asks for one.

Before any message is sent, Reeve replaces the names, user IDs, mentions and profile links it recognises with labels such as Member A. A name typed into a message, or another detail that could identify you, may not be caught. The screen never reads messages in ticket threads, in channels left out of logging, or from bots or staff. If you report something, Anthropic may read what you reported, whatever it is about, unless the report is about a member of staff.

The screen aims to catch what an average human moderator would. It misses some quiet signs, so keep reporting anything that worries you.

### What AI can do

AI can do two things without a person: delete a message, and time a member out for up to an hour. Each one is recorded, staff are shown it straight away, and a person can undo it. If AI acted on your message, you can ask staff to look again. A message about a member who may be at risk goes to the community's admins, never to an automatic action. Warnings, kicks and bans are decided by a person. Separately, Discord's AutoMod rules, which your community sets and which are not AI, can block a message or time a member out on their own.

### Your rights

You can ask your community's staff for a copy of your data, to correct it, or to delete it. You can also object to how it is used, or ask for it to be used less. Some moderation records are kept even after a request to delete, where the community needs them to keep members safe. Backups are not changed by a deletion: your data can stay in a backup made before it until that backup expires, after at most 35 days, and a restore applies every deletion again before Reeve starts. [How members ask, and what can be kept](/docs/privacy/your-data-as-a-member). \[To confirm: where members' data may be sent outside the UK and the safeguards used.\] If you are unhappy with how your data is handled, you can complain to the Information Commissioner's Office.
