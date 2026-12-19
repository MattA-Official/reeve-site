---
title: Write and change your rules
description: Public rules and internal guidance, which AI reads which rules, and what happens when the rules change.
section: rules
order: 1
audience: server owners and admins
points:
  - title: One numbering
    text: Members see Rule 3. Staff see 3.2 beneath it.
  - title: You decide what AI reads
    text: Turn AI off for a rule and most AI sees only its number and title.
  - title: Cases keep their version
    text: A change to the rules never rewrites an old case.
  - title: Publish when they change
    text: /rules publish updates the post in your rules channel.
---

## 1. Public and internal rules

Reeve keeps two sets of rules with one numbering:

- **Public rules** are what members see: a number, such as Rule 3, a title of up to 80 characters, and a line or two of text. You can have up to 24.
- **Internal rules** sit under a public number, such as 3.2 under Rule 3, and can go a level deeper, such as 3.2.a. They're for your staff and, where you allow it, for AI.

Members are only ever told a public number and its title: in Reeve's DMs, the report form, AutoMod's block message and appeal outcomes. Internal rule text never reaches them.

## 2. Edit them

Open the **Rules** section of the Configuration tab. Each public rule shows its title and text, then the internal rules under it. Choose **Edit rule** to change one, or **Add public rule** or **Add internal rule** to add one.

Each internal rule has:

| Field | What it's for |
| --- | --- |
| Title | What staff see when they pick the rule |
| Guidance | What staff should look for and do |
| Examples and Non-examples | One a line: what breaks the rule, and what looks as if it does but doesn't |
| Suggested steps | One a line, in order, such as warning, then a timeout, then a ban. Staff are shown the next step for a member. Reeve never applies them on its own |
| Note for AI | Optional extra guidance for AI when it reviews messages under this rule |
| AI allowed | Required. See below |
| Safeguarding | For risks to someone's safety |

Each rule also says where it's used: by which AutoMod rules, and whether an AI mode is set on it.

To remove a rule, delete it from `rules/public.toml` or `rules/internal.toml` in **TOML and sharing**. You can't remove one in the form.

The **Ethics notes** at the bottom say how your team moderates, in your own words. Staff and AI keep them in mind. They can't be left empty.

## 3. What AI reads

**AI allowed** and **Safeguarding** apply to the rule and every rule beneath it.

| Which AI | What it reads of your rules |
| --- | --- |
| Screening's check, when screening is on | Every rule in full, including those with AI turned off and safeguarding rules, so it can recognise those messages. It only routes them to admins, and their messages aren't sent on to any other model |
| The review of a flagged message | Rules with AI allowed in full. Rules with AI turned off, and safeguarding rules, as number and title only |
| Report triage | Rules with AI allowed in full, and rules with AI turned off as number and title only. Report triage still reads reports made under any rule |
| Summaries | No rule text |

With **AI allowed** off, AI never acts on or reviews messages under the rule. With **Safeguarding** on, AI never acts under it, and screening only alerts admins. See [how screening works](/docs/ai-moderation/how-screening-works).

What AI may do under each rule, Advise, Act or Off, is set in the **AI** section. See [what the AI may do on its own](/docs/ai-moderation/what-the-ai-may-do-on-its-own).

## 4. Save and publish

Choose **Review and save**. Reeve checks the rules with the rest of your configuration: every internal rule must sit under a public number, every title must be filled in, and every internal rule must say whether AI is allowed.

When you save, Reeve starts using the new rules straight away. Each version of the rules gets its own fingerprint: new cases record the one in force, and old cases keep theirs, so a change never rewrites an old decision.

Then run `/rules publish` in Discord to post the public rules in your rules channel, or edit the post already there. It needs the **Change config** grant.
