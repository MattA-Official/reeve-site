---
title: Export your data or remove Reeve
description: Download your server's records, answer a member's data request, remove Reeve, or delete your dashboard account.
section: privacy
order: 1
audience: server owners and admins
points:
  - title: Export any time
    text: Cases, reports, tickets and settings, as JSON and CSV.
  - title: Members can ask for their data
    text: Admins answer with /gdpr export and /gdpr erase.
  - title: Removal keeps data for 30 days
    text: With an export available for the first 14.
  - title: Then it is deleted
    text: Including from backups, which expire after 35 days.
---

## 1. Export your server's data

On the dashboard, open your server's **Data** tab and choose **Request an export**. Only the server's owner, or a member with Administrator, can do this. The tab shows its progress, then a download link and how long it stays available.

The export is one zip file with:

| File | What it holds |
| --- | --- |
| `cases.json`, `cases.csv` | Every case still on record: kind, member and staff IDs, rules, both reasons, status and times |
| `reports.json`, `reports.csv` | Every report: who and what was reported, its status, outcome and times. Not who reported it |
| `tickets.json`, `tickets.csv` | Every ticket: number, category, opener, status and times. Not the answers or transcript |
| `settings/` | Your configuration files as the bot runs them |

It never holds message text, report snapshots, reporters' notes, ticket answers or transcripts, or AI assessments. Members are named by Discord ID, not by name.

## 2. Answer a member's data request

A member can ask what Reeve holds about them, or ask for it to be erased. Admins with the **Data requests** grant answer in Discord:

- `/gdpr export` gives a JSON file of what Reeve holds about the member, privately, for you to check and send them. Some items may be withheld for a legal or safety reason, and the file says which.
- `/gdpr erase` shows what will be erased, what is kept and why, then asks you to confirm with **Erase member data**. Erasure can't be undone. Sanctions in force, open items and complaints about staff are kept for now.

Their Discord messages themselves aren't Reeve's to erase. See the [privacy page](/privacy) for what Reeve keeps and for how long.

## 3. Remove Reeve from a server

On the **Data** tab, choose **Remove Reeve**. If the server has a plan, cancel it on the Billing tab first. If the plan is cancelled but paid for, removal starts by itself when the paid period ends.

Once removal starts:

- Reeve stops working in the server straight away.
- Its data is kept for 30 days. You can ask for an export in the first 14.
- Then it is deleted. Encrypted backups can't be opened once the data is deleted, and each one expires 35 days after it was made.

The Data tab shows the date the data will be deleted.

## 4. Delete your dashboard account

Your dashboard account holds your Discord ID, which servers you manage, and when you last signed in. If you've paid for a plan, it also has a customer record at Stripe.

To delete it, choose **Your account** on the dashboard, then **Delete my account**. It happens at once, signs you out and can't be undone. Your Stripe customer record is deleted too, though Stripe keeps its own payment records where the law requires.

You can't delete your account while a plan or free trial is running on a server you added. Cancel it first.

Deleting your account doesn't remove Reeve from your servers or delete their data. To do that, remove Reeve first. If you don't, Reeve stays in the server, and another manager can sign it up again and take it on.
