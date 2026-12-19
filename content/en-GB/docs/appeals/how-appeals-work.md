---
title: How appeals work
description: What members can appeal and when, how staff decide an appeal, and what the member is told.
section: appeals
order: 1
audience: server owners, admins and moderators
points:
  - title: Someone else decides
    text: Nobody involved in the case can decide its appeal.
  - title: AI actions come first
    text: Appeals on AI actions are marked Priority.
  - title: The member's words stay private
    text: Only the person deciding reads them.
  - title: Told in words
    text: The member hears the outcome by DM, with the public rule only.
---

## 1. What members can appeal

Members can appeal a warning, timeout, restriction or ban, including timeouts and bans staff gave with Discord's own menus. They can also appeal AutoMod's blocks, timeouts and profile restrictions, and the AI's deletes and timeouts.

Kicks and unbans can't be appealed. A kicked member can say the kick was a mistake instead, which raises a concern: see [how concerns work](/docs/appeals/how-concerns-work).

A member appeals with **Appeal this decision** on Reeve's DM, which works even after a ban, or with **Appeal a decision** on `/record`. They write up to 2,000 characters on why the decision should change.

## 2. When they can appeal

When staff take an action, the form asks **When can they appeal?** Your defaults, set in the **Appeals** section of the Configuration tab, are:

| Action | Default wait |
| --- | --- |
| Warning | Straight away |
| Timeout | Straight away |
| Restriction | Straight away |
| Ban | 7 days |

Staff can change it each time. AutoMod's and the AI's actions can always be appealed straight away.

Warnings, timeouts and restrictions can be appealed once. A ban can be appealed again 30 days after the last appeal was decided. You can change that gap, from 1 to 365 days.

A banned member shares no server with Reeve, so Reeve's DMs to them often fail. You can set an invite to a separate appeals server that Reeve is in. It appears on ban notices and in replies to banned members.

## 3. The appeal card

Each appeal is a post in your appeals forum, titled with the appeal and case numbers and never a name. It shows the member, the case and its rule, the reason they were given, who acted, and how earlier appeals ended. It never shows the member's words.

Tags show its state in words: **Open**, then **Upheld**, **Overturned** or **Closed**. An appeal on an AI action is also tagged **Priority**.

If nobody decides, Reeve posts a reminder in the post's thread after 24 hours for a priority appeal, or 72 hours for others, then weekly. After 14 days, it mentions every role that can decide appeals.

## 4. Decide an appeal

You need the **Decide appeals** grant, and **Ban** as well for a ban. The Senior and Admin presets have both.

You can't decide if you were involved: if you issued the case, claimed or resolved the report it came from, or decided an earlier appeal on it. Reeve refuses and says someone else must decide.

1. Press **Read appeal**. The member's words appear to you only, and Reeve records that you read them. Don't copy them into the thread: every staff member can read it.
2. Optionally, press **Summarise appeal** for a summary of the member's points. This needs the **Summaries** grant. Read the appeal yourself either way.
3. Decide:
   - **Uphold decision**: the decision stands.
   - **Overturn decision**: the case is reversed. A ban, a running timeout or a restriction is lifted. Reeve asks you to confirm within 5 minutes.

Both ask for optional **Words for the member**, which they see, and notes for staff.

To give a lighter sanction instead, overturn, then take the new action as usual.

Overturning an AI action also marks its override card reversed, and the member gets back the messages Reeve deleted.

## 5. What the member is told

The member gets a DM saying whether the decision stands or was overturned, what changed, the public rule number, and your words. It never says who decided. **Check my appeal** on their DM shows the same.

If an appeal is upheld, the member can raise a concern with the admins.

An open appeal keeps its case from being removed under your retention settings for up to 180 days by default. If the appeal is still open 30 days after its case is removed, Reeve closes it without a decision and asks the member to open a ticket.
