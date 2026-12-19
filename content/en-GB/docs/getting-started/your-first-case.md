---
title: Your first case
description: Warn a test account, then read the record Reeve keeps. It takes about ten minutes.
section: start
order: 4
audience: moderators and admins
points:
  - title: A case for every action
    text: Who, what, which rule, and what happens next.
  - title: Members are told why
    text: With the public rule number and a case reference.
  - title: Every warning can be appealed
    text: From the date the moderator chose.
  - title: One record to look things up
    text: /record shows a member's history.
---

## Before you start

You need two accounts in the server: yours, with a staff role that can warn, and a test account with no staff role. Reeve won't act on a member whose highest role is at or above its own, or on staff above you.

## 1. Warn the test account

Run this in any channel:

| Command | Who | What it does |
| --- | --- | --- |
| `/warn` | Moderators | Opens the warning form for a member, under a rule you choose |

Choose the test account and a rule. The rule list has your public rules and their internal subsections, such as 3.2. A form opens with:

- **The reason the member will see**, up to 1,000 characters
- **Notes for staff**, up to 2,000 characters, which the member never sees
- **When the warning expires**, or never
- **When they can appeal**: straight away, or after a wait

Submit it. The warning happens at once.

## 2. Read what Reeve recorded

In your moderation log channel, a case card shows the case number, the member, the rule, who warned them, the reasons and when they can appeal. This card is the record: notes, evidence and any appeal stay with the case.

On the test account, open the direct message from Reeve. It names the public rule only, such as Rule 3, gives the case reference, and has **Appeal this decision**. If the test account has direct messages from server members turned off, the message isn't sent, but the case still stands.

## 3. Look it up

| Command | Who | What it does |
| --- | --- | --- |
| `/record` | Everyone | Your own record. With a member named, staff see that member's history |
| `/case view` | Moderators | One case, with its buttons, only for you |

From the test account, run `/record`. It lists the warning with the public rule. From your account, run `/record` naming the test account to see their history as staff see it.

## 4. Tidy up

Run `/case revoke` on the test case. A revoked case stops counting and leaves the member's record, but staff can still see it, and the record of who revoked it is kept. Revoking needs the Senior preset or above.

## Next

Read [how reports work](/docs/reports/how-reports-work), the part of Reeve members use most.
