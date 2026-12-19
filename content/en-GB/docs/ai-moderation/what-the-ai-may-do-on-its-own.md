---
title: What the AI may do on its own
description: Under the rules you choose, Reeve's AI may delete a message or time a member out for up to an hour. A moderator checks every action and can undo it.
section: ai
order: 2
audience: server owners and admins
points:
  - title: Two actions only
    text: Delete a message, or a timeout of an hour at most.
  - title: Only where you allow it
    text: Rule by rule, and off by default.
  - title: Every action is checked
    text: A moderator upholds, changes or reverses it.
  - title: It backs off by itself
    text: Too many reversals and a rule goes back to advice.
---

## 1. What it may do

| Action | What happens |
| --- | --- |
| Delete | The flagged messages are deleted. This never counts towards escalation |
| Short timeout | The messages are deleted and the member is timed out for 10 minutes |
| Long timeout | The messages are deleted and the member is timed out for up to an hour. You can set it shorter, never longer |

Nothing else. AI never warns, kicks or bans, never closes a report, and never decides an appeal.

## 2. When it may act

By default, AI acts on nothing: every flag is a card for a moderator. For each rule you choose one of three modes:

| Mode | What happens to a flag under the rule |
| --- | --- |
| Off | Dropped |
| Advise | A review card for a moderator. This is the default |
| Act | Reeve may act on its own, if every condition below holds. Otherwise, a review card that says which one didn't |

Reeve acts only when all of these are true:

- AI actions are turned on for your server, and the rule is set to **Act**.
- Claude, the model that reviews flags, named the rule itself, found a break, didn't ask for a person, and was at least as confident as the rule's threshold.
- The rule isn't a safeguarding rule or a rule kept from AI. Those only ever reach admins.
- The member isn't staff, the owner, or anyone whose highest role is level with or above Reeve's.
- The member joined less than a year ago. You can change how long.
- Reeve hasn't acted on the member in the last 10 minutes.

Before deleting a message, Reeve locks a copy into the case, so it can be shown to the member and your team later. If it can't keep a copy, it doesn't delete.

## 3. Turning it on

Rule modes and the switch are in `warden.toml`, which you can edit on your dashboard's Configuration tab. Advise and Act are set on internal rules, such as `3.1`. Setting a public rule number, such as `3`, to Off turns AI off for every rule under it. Start with one rule and a high threshold:

```toml
[llm.rules."3.1"]
mode = "act"
act_threshold = 0.9

[llm.actions]
enabled = true
```

Reeve needs Manage Messages and Moderate Members in your server to act. If it lacks either, the action fails, and the override card says what Discord refused.

## 4. What everyone sees

**The member** gets a message from Reeve saying their message was removed or they were timed out, under which public rule, and until when. It says a moderator will check it. It has **Say this was a mistake**, and **Appeal this decision**, which works straight away and goes to the front of the queue.

**Your moderators** get an override card in the AI review forum, tagged **Waiting**, saying what Reeve did and why. [Review an AI card](/docs/ai-moderation/review-an-ai-card) explains what to do with it.

**Your logs** get the case in your moderation log, like any other, marked as taken by AI.

## 5. It backs off by itself

Once a rule has 10 or more decided actions in 30 days, Reeve checks how many your team reversed or changed. If more than 1 in 5 were, it moves the rule back to **Advise** on its own and tells admins in your server log channel. An admin can set it back once they know why.

An override card never expires. If one waits 7 days, admins get a reminder.
