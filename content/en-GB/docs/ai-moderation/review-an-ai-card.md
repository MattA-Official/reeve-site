---
title: Review an AI card
description: What the cards in your AI review and admin forums mean, and what each button does.
section: ai
order: 3
audience: moderators and admins
points:
  - title: Review cards
    text: A suggestion. Nothing has happened yet.
  - title: Override cards
    text: Reeve acted. Check it was right.
  - title: Admin cards
    text: No message text, for admins only.
  - title: Your decision teaches it
    text: Each one trains your server's screen.
---

## 1. Three kinds of card

| Card | Where | What it means |
| --- | --- | --- |
| Review card, tagged **Review** | AI review forum | AI found a likely rule break. Nothing has been done to the member |
| Screen check card, tagged **Review** | AI review forum | The screen flagged a message while hosted AI was off or paused. Reeve doesn't act on the check alone, so a moderator decides. Dismissing it teaches the screen the message was fine |
| Override card, tagged **Waiting** | AI review forum | Reeve acted on its own: it deleted a message, timed the member out, or both |
| Admin card, tagged **Admins only** | AI admin forum | A possible safeguarding concern, or a rule kept from AI. The message is left in place |

The cards never ping anyone. Each shows the member, the channel, when, and a link to the message.

## 2. A review card

It quotes the flagged messages, says how many earlier messages the AI saw, and gives Claude's view: the likely rule, how serious, how confident, and why. It ends by saying these are suggestions and nothing has been done to the member.

| Button | What it does |
| --- | --- |
| Take action | Opens the usual action form, starting from the suggested rule. When the case takes effect, the card is marked **Actioned** |
| Dismiss flag | Closes the card. Nothing happens to the member, who is never told |
| Add a note | A note only staff see, up to 1,000 characters |

Using these needs the **AI reviews** grant. You can't decide a card about yourself.

## 3. An override card

It says what Reeve did and why, anything Discord refused, and, if the member pressed **Say this was a mistake**, their words.

| Button | What it does |
| --- | --- |
| Uphold action | The action stands. The card is marked **Upheld** |
| Change action | Opens the action form to replace it with a different sanction. The AI's case is reversed when yours takes effect |
| Reverse action | Lifts the timeout if it's still running and reverses the case. The member is told, and sent the words that were deleted, since Discord can't restore a message |
| Add a note | As on a review card |

Your decisions count towards the rule's reversal rate: see [what the AI may do on its own](/docs/ai-moderation/what-the-ai-may-do-on-its-own).

## 4. An admin card

It says only that this is a possible safeguarding concern or a rule kept from AI, and that nothing more was sent to any model. There is no message text, rule or reason. Open the link to read the message in Discord, then decide. Admin cards need the **Safeguarding** grant as well as **AI reviews**. Each one also posts a short notice in your server log channel, so admins know one is waiting.

## 5. How long cards are kept

Cards are kept for 180 days, then deleted. You can change this on the Configuration tab. An open card is kept until it is decided. A review or admin card still open after 12 months is closed as expired. Override cards never expire: they wait for a moderator.
