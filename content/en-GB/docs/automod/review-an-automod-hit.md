---
title: Review an AutoMod hit
description: What happens when AutoMod acts, what the member sees, and how moderators decide a review card.
section: automod
order: 2
audience: moderators and admins
points:
  - title: Every hit is recorded
    text: Blocks, timeouts and profile restrictions become cases.
  - title: Members can ask for a review
    text: Or appeal straight away.
  - title: A card for your team
    text: In the AutoMod review forum.
  - title: A false positive is undone
    text: The case is reversed and a timeout lifted.
---

## 1. When AutoMod acts

Each hit of an AutoMod rule is posted to your AutoMod log channel and recorded as a case:

| AutoMod did | Case | Counts towards next steps |
| --- | --- | --- |
| Blocked a message | Message blocked | No |
| Restricted a profile | Profile restricted | No |
| Timed the member out | Timeout | Yes |
| Sent an alert only | No case. A review card is posted for staff | — |

The case cites the rules in `automod.toml`. Rules made in Discord's own settings have none.

## 2. What the member sees

The member gets a DM saying what happened, the public rule number and title, and until when. It never shows the keyword, their message or the AutoMod rule's name. It has two buttons:

- **Ask for a review**, within 7 days. They can say what they were trying to say, in up to 1,000 characters.
- **Appeal this decision**, straight away. See [how appeals work](/docs/appeals/how-appeals-work).

A member gets at most one DM per rule every 10 minutes. Later hits still make cases, which they can see on `/record`.

## 3. The review card

When a member asks for a review, or an alert-only rule fires, Reeve posts a card in the AutoMod review forum, tagged **Open**. It shows the member, the channel, when, the matched keyword, AutoMod's case, the member's recent cases, what they wrote and their explanation. Only staff see it.

You need the **AutoMod reviews** grant, and you can't decide a card about yourself.

| Button | What it does |
| --- | --- |
| Dismiss as false positive | AutoMod got it wrong. A timeout is lifted, the case is reversed, and the member is told nothing is held against them. Consider adding the word to the rule's allow list |
| Uphold block, Uphold timeout or Uphold restriction | The case stands. The member is told, with the public rule only |
| Close with no action | For an alert-only hit. The member isn't told |
| Take action | Take your own action, starting from AutoMod's rule. The review is marked actioned when it takes effect |

The card is tagged **Dismissed** or **Upheld** and archived. A review is decided once. One still open after 12 months closes as expired.

If an appeal on the case is overturned, the review is dismissed with it.
