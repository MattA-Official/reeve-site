---
title: How AI screening works
description: Screening reads your server's chat, flags likely rule breaks for moderators, and tells admins about members who may need help. It is off until the server owner turns it on.
section: ai
order: 1
audience: server owners and admins
points:
  - title: Off until you choose
    text: Only the server owner can turn it on or test it.
  - title: Most chat stops at your server
    text: About 1 message in 12 goes on to a fuller check.
  - title: It suggests, people decide
    text: Every flag is a card for your team.
  - title: It learns your server
    text: From your team's decisions, every night.
---

## 1. What it reads

Screening reads each new message in your server, except messages from staff and bots, and messages in Reeve's own channels and in tickets. Before anything leaves Reeve, names are replaced with labels such as `[MEMBER_A]`, and attachments with a placeholder.

## 2. Two steps

**A quick score for every message.** Cloudflare's embedding model turns each message into numbers. Two small classifiers that belong to your server score those numbers: one for a possible safeguarding concern, one for any rule break. Most messages stop here.

**A fuller check for the few it's unsure about.** About 8 or 9 messages in 100 go on to a check by Google's Gemini model, through Cloudflare, with zero data retention. So does a small random sample, 5 in every 1,000, to measure what the classifiers miss. The check sees the message with up to 10 earlier messages from the same channel, and your rules, including the internal guidance only staff read.

Because of those earlier messages, the check sees far more than 1 message in 12: 44 in every 100 on our test set, and we estimate about 62 in every 100 in a long, busy channel. [Privacy and trust](/privacy) sets out who receives what.

## 3. What happens to a flag

| The check finds | What happens |
| --- | --- |
| A possible safeguarding concern | An admin card in your AI admin forum, with no message text. Nothing more is sent to any model |
| A break of a rule kept from AI | The same admin card. Nothing more is sent |
| A break of any other rule | If that rule's AI mode is Off, the flag is dropped. Otherwise Claude checks the message. If Claude finds no break, nothing happens. If it finds one, moderators get a review card in your AI review forum, or, under a rule you let AI act on, Reeve may act itself: see [what the AI may do on its own](/docs/ai-moderation/what-the-ai-may-do-on-its-own). If hosted AI is off or paused, moderators get a card with the message and the rule the check named instead, and Reeve doesn't act |
| Nothing | Nothing. The message isn't kept |

Every card says what was found and leaves the decision to your team. [Review an AI card](/docs/ai-moderation/review-an-ai-card) explains the buttons.

## 4. It learns your server

Each night, your server's classifiers are retrained from the check's answers, your moderators' decisions on its cards, and the random sample. Dismissing a flag teaches it that the message was fine. Your classifiers are trained only on your server: one server's chat never trains another's. They start from examples that models wrote from the rules, never from real chat.

To learn, Reeve keeps the numbers for each checked message (never its text) for 30 days, locked with your server's key. You can set 1 to 90 days. When a member's data is erased, their examples go at once.

## 5. It isn't perfect

On a test set written in a messy style, with typos, slang and emoji, screening caught 52 of 57 safeguarding cases. It will miss some quiet signs, as a person would. It helps your moderators; it doesn't replace them, and members can still report anything it misses.

## 6. Off, test and on

Choose the mode on your dashboard's **Screening** tab.

| Mode | What happens |
| --- | --- |
| Off | Screening reads and sends nothing. This is where every server starts |
| Test | Screening runs and uses your allowance, but moderators see nothing. Admins still get safeguarding alerts. The tab's daily totals show what it would have flagged |
| On | Moderators get a card for each likely rule break, and admins a card for each possible safeguarding concern |

Only the server owner can turn screening on or start a test, because it sends members' messages to Cloudflare and Google. The owner or an Administrator can turn it off at any time. Before you turn it on, tell your members that it reads their messages.

Screening needs two things in your configuration: AI turned on (`enabled = true` under `[llm]` in `warden.toml`), and an **AI admin forum** that only admins can see, separate from the moderators' AI review forum. The Screening tab says if either is missing.

## 7. Your allowance

Every screened message counts towards your plan's allowance for the billing period. When you have used 80% of it, Reeve posts a note in your server log channel. If it runs out, screening pauses until the next period, safeguarding alerts included, and Reeve posts another note. AutoMod, reports and tickets carry on. You can add a message pack or change plan from the dashboard. [Pricing](/pricing) has the allowances.
