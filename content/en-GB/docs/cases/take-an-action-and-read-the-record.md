---
title: Take an action and read the record
description: How staff warn, time out, kick, restrict and ban, what each case records, and how to look a member up.
section: cases
order: 1
audience: moderators and admins
points:
  - title: Every action is a case
    text: With a number, a rule, a reason and who acted.
  - title: Members see the public rule
    text: Staff see the internal detail.
  - title: Mistakes can be fixed
    text: Edit a case, or revoke it with a reason.
  - title: Discord's own menus count too
    text: Reeve records them as cases.
---

## 1. What a case is

Every sanction Reeve takes or records is a case: a warning, timeout, kick, ban, unban or restriction by staff, an AutoMod block, or a delete or timeout by the AI. Each case has a number, the rules it cites, a reason the member sees, notes only staff see, who acted, and its status in words.

Each new case posts a card to your moderation log, and Discord's audit log gets a reason such as `Case #12 · Rule 3 · by @mod`.

## 2. Take an action

Run `/warn`, `/timeout`, `/kick`, `/ban` or `/restrict` and pick the member and the rule. The rule list has your public rules and their internal subsections. A form then asks for:

| Field | Who sees it |
| --- | --- |
| Reason the member will see | The member, in Reeve's DM. Up to 1,000 characters |
| Notes for staff | Staff only. Up to 2,000 characters |
| When can they appeal? | Straight away, or after a wait. Not asked for kicks, which can't be appealed |
| Expiry (warnings only) | When the warning stops counting |
| Delete their recent messages (bans only) | How far back to delete |

Warnings, timeouts and kicks happen when you submit. A ban shows a review panel first, with a suggested next step from the rule and the member's earlier cases. Press **Ban member** within 5 minutes, or **Cancel action**.

Reeve won't act on a member whose highest role is equal to or above yours or Reeve's, on the server owner, or on Reeve itself.

The member gets a DM naming the public rule number only, the case number and your reason. Kicks and bans are sent before they happen, warnings and timeouts after. An unban sends no DM.

To act on a single message, right-click it and choose **Moderate message**. You can delete it, delete and warn, or delete and time out. Deleting alone, like `/purge`, makes no case. When you warn or time out, Reeve keeps an encrypted copy of the message with the case before deleting it.

## 3. Statuses

| Status | What it means |
| --- | --- |
| Pending | Reeve is still carrying it out |
| Active | In force, or still counting |
| Ended | A timeout or ban that has run out or been lifted |
| Revoked | Staff withdrew it. It no longer counts |
| Reversed | Overturned on appeal, by a concern, or by a moderator on an AI action |
| Failed | Discord refused the action. The case says why |

## 4. Edit or revoke a case

Run `/case view` with the number, or use the buttons on the case card.

- **Edit case** changes the rules, the reason, the staff notes, or a warning's expiry. The member isn't messaged. Needs the **Edit cases** grant.
- **Revoke case** asks for a reason, then a confirmation within 5 minutes. The case stops counting and leaves the member's record. Staff still see it. Needs **Revoke cases**.

Revoking a ban or a running timeout doesn't lift it. Use `/unban`, or remove the timeout in Discord. Revoking a restriction ends it at once.

Staff can't open, edit or revoke a case about themselves.

## 5. Look a member up

| | What it shows |
| --- | --- |
| `/record` | A member's own record: cases that count now, public rule numbers and titles, and the reason they were given. They can appeal from here with **Appeal a decision** |
| `/record user:` or **Member dossier** | For staff with **View cases**: every case, newest first, with internal rules, both reasons, who acted, and up to three suggested next steps |

Members can't look up anyone else.

## 6. Actions in Discord's own menus

If someone bans, kicks, times out or unbans in Discord's own menus, Reeve records it as a case, shown as "using Discord directly", with the audit-log reason as its staff notes. It has no rule yet, so add one with **Edit case**. Members can appeal these timeouts and bans like any other.

## 7. How long cases are kept

Warnings, timeouts, kicks, restrictions and AutoMod and AI cases keep their reasons for 730 days. Bans keep theirs until 365 days after the ban ends. After that, the reasons are removed and the rest of the case is kept as the moderation record for 6 years. You can change these on the **Retention** section of the Configuration tab.

For what the AI may do and the override card it posts, see [what the AI may do on its own](/docs/ai-moderation/what-the-ai-may-do-on-its-own) and [review an AI card](/docs/ai-moderation/review-an-ai-card).
