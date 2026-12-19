---
title: See, correct or delete your data
description: For members of a community that uses Reeve. What Reeve holds about you, how to get a copy, and what deleting it can and can't remove.
section: privacy
order: 0
audience: members of a community that uses Reeve
points:
  - title: Ask your community's admins
    text: They run Reeve for your server and can export or erase your data.
  - title: You get a file
    text: What Reeve keeps about you, with other people taken out. Some records may be withheld.
  - title: Erasure removes most of it
    text: Some records are kept while they are still needed, and you're told why.
  - title: You can complain
    text: To your community's admins first, then to the Information Commissioner's Office.
---

Your community chose Reeve and decides how it is used, so your community is responsible for your data. Reeve keeps it and processes it for them. That is why your requests go to your community's admins first: they can see your data and act on it.

## 1. What Reeve holds about you

Depending on how your community has set Reeve up, it may hold:

- **A short message log:** your messages in the channels your community logs, so staff can see what was said after an edit or a deletion. 14 days by default.
- **Voice presence:** which voice channels you were in, and when. Never audio.
- **Moderation records:** warnings, timeouts, restrictions, kicks and bans about you, including those AutoMod or AI took, with the rule and the reason.
- **AutoMod hits:** what AutoMod did, the message it blocked, and any explanation you gave when you asked for a review.
- **Reports:** reports you sent, and reports about you, with the messages around what was reported.
- **Tickets, appeals and concerns** you opened or raised.
- **AI records,** if your community uses AI: what a model concluded about a report or a flagged conversation, with names replaced.
- **Screening examples,** if your community uses AI screening: for some of your messages, the message and author IDs, what the check concluded, and the numbers made from the message. Never the message text.
- Your Discord user ID and the roles Reeve needs to see. Reeve doesn't ask Discord for your email address.

The [privacy page](/privacy) lists how long each is kept.

## 2. Get a copy of your data

Ask one of your community's admins for a copy of what Reeve holds about you. Only admins, and staff they trust with data requests, can do this, because the copy holds personal data.

They run `/gdpr export` in Discord, which gives them a file to check and send you. The file:

- holds what Reeve keeps about you, one section for each kind of record;
- takes other people out: other members' messages, who reported you, and who handled each item are left out, and mentions of anyone else read `[someone]`;
- marks staff notes as withheld, leaves out what an AI model concluded about you, and may leave out some records for a legal or safety reason. It always says that records may be withheld, whether or not any were, so you can ask about it.

Your community has a month to answer, under data protection law. They may need to check it's really you first. For a complex request they can take up to two more months, and they should tell you if they do.

## 3. Correct a record

If a record about you is wrong, tell your community's staff which one and what is wrong. Staff can correct a case's rule or reason. If you disagree with a decision itself, [appeal it](/docs/appeals/how-appeals-work) instead: appeals are decided by someone who didn't take the action.

## 4. Have your data deleted

Ask one of your community's admins to erase your data. They run `/gdpr erase`, which shows them what will be erased, what is kept and why, before they confirm. When it's done, they get a summary to pass on to you.

Erasure removes your words and your identity from most of Reeve's records. Some things are kept, for as long as they are needed:

- **A sanction still in force,** such as a ban, with its case, so it keeps working and you can still appeal it.
- **Anything still open,** such as a report about you or an appeal. It is erased once it closes, without anyone having to ask again.
- **Records kept for a legal or safety reason,** and records of what staff did, so their decisions can be checked.
- **Your words in other members' records,** such as a message of yours in a report about someone else. Those follow their own retention.
- **The audit trail,** which keeps your Discord ID and times, never message text, for 6 years.
- **Your Discord ID and the time of the erasure,** so the erasure is finished when something kept above is no longer needed, and applied again if anything is restored. It is needed for as long as any of the above is kept, or a backup made before the erasure could be restored. Reeve doesn't delete it on a timer: it is removed by hand once it is no longer needed.

Reeve's backups are not changed by an erasure, so your data can stay in a backup made before it until that backup expires, after at most 35 days. If a backup is ever restored, every erasure is applied again before Reeve starts.

Reeve can't delete your messages in Discord, or the posts in your community's log channels. You can delete your own messages, and your community's staff can delete log posts.

## 5. If your admins can't help

If you can't ask your community's admins, or you're unhappy with their answer, see [Your rights](/privacy#rights) on the privacy page. You can complain to the [Information Commissioner's Office](https://ico.org.uk/make-a-complaint/).
