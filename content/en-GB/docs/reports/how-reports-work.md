---
title: How reports work
description: Members report what they see. Reeve keeps the evidence, gives your team one card to work from, and tells the reporter what happened.
section: reports
order: 1
audience: moderators and admins
points:
  - title: Three ways to report
    text: A message, a profile, or voice chat.
  - title: Evidence kept at once
    text: Copied the moment it's reported.
  - title: One card per incident
    text: Duplicate reports join it.
  - title: Reporters hear back
    text: Whatever the outcome.
---

## 1. A member reports

There are three kinds of report, each with its own short form. Every form asks which public rule applies, and **Not sure** is always an option.

| What | From the menu | Or the command |
| --- | --- | --- |
| A message | **Report message** | `/report message` |
| A profile | **Report user profile** | `/report user` |
| Something in voice | **Report voice activity** | `/report voice` |

The menus are under **Apps** when a member right-clicks a message or a person. Members can't report themselves or Reeve.

## 2. Reeve keeps the evidence

The moment a message is reported, Reeve copies it and the ten messages either side, and keeps any attachments for staff. A profile report keeps the names and pictures. A voice report keeps who was in the channel, and when.

If more people report the same thing within an hour, their reports join the same card, with a count of reporters.

Report evidence is kept for 12 months after the report is resolved. Reports about staff are kept for three years.

## 3. The report card

The card lands in your reports forum, which only staff can see, tagged **Open**. Reeve moves it to **Claimed** and **Resolved** as your team works it. Staff can add **Safeguarding** by hand.

| Button | What it does |
| --- | --- |
| Claim report | Says you're handling it. Others can't act on it unless they take it over |
| Take action | Warn, time out, kick or ban, starting from the reporter's rule. The report resolves when the case takes effect |
| Resolve with no action | Closes it without a case |
| Resolve as already handled | Shown when AutoMod or AI has already acted on the member since the report |
| Mark report as abusive | Closes it with no action and flags the reporter |
| Open ticket with reporter, or with member | Opens a private ticket to ask more |

Nobody can work a report about themselves, or one they made.

If your server uses AI, it reads each new report and adds a suggested rule and severity to the card, and flags reports that look retaliatory. It's a suggestion: it never closes a report.

Triage can also flag a possible safeguarding concern. The card is then tagged **Safeguarding** and says only that it is for staff with safeguarding access, with no reason given. From then on every button on the card needs the safeguarding grant, just as when someone adds the tag by hand.

## 4. The reporter hears back

Every reporter is told one of three outcomes:

- **Action taken**: a moderator acted on it.
- **Already handled**: an automated action had already been taken.
- **No action needed**: this comes with a **Raise a concern** button, so the reporter can ask an admin to look again.

## Reports about staff

By default, a report about a member of staff, or the owner, goes only to the admin-only forum for reports about staff. Moderators don't see it in `/reports`.

## Limits and abusive reports

Each member can make up to 10 reports an hour. Staff aren't limited. Marking a reporter as abusive lowers the priority of their later reports in `/reports`, but never hides them, and nobody is told about the flag.

## Commands

| Command | Who | What it does |
| --- | --- | --- |
| `/report message` | Members | Report a message by its link |
| `/report user` | Members | Report someone's profile |
| `/report voice` | Members | Report something said in voice |
| `/reports` | Everyone | Members see their own reports. Staff list reports by status, rule, claimant or kind |
