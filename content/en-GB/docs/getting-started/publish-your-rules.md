---
title: Publish your rules
description: Number your rules once. Every case, report and AI action cites them, and members see the same numbers.
section: start
order: 3
audience: server owners and admins
---

## How Reeve uses your rules

Reeve keeps two sets of rules with one numbering:

- **Public rules** are what members see: top-level numbers only, such as Rule 3. A warning, a report form or an appeal names the public number and title, never more.
- **Internal rules** are guidance only your staff see, numbered under the public ones, such as 3.2 under Rule 3. They can say what counts and what doesn't, and the steps your team usually takes.

Cases record the internal rule a moderator chose. Members are only ever told its public number.

## 1. Write the public rules

On the Configuration tab, open the **Rules** section and choose **Add public rule**. Each rule has a number, a title of 80 characters at most, and a line or two of text. In `rules/public.toml`, in **TOML and sharing**, the same rule looks like this:

```toml
[rule."3"]
title = "Be respectful"
text = "No harassment, hate speech, slurs or personal attacks."
```

You can have up to 24 public rules, so they all fit in the report form beside **Not sure**.

## 2. Add internal guidance

In the same section, add internal rules under each public number. Each needs a title, and can have guidance, examples of what does and doesn't count, and the steps your team usually takes, from a warning up to a ban. Steps are only ever suggested: Reeve never escalates on its own.

Every internal rule also says whether AI may handle it. Rules about child safety and other safeguarding matters should say no. If screening is on, its check still reads every rule's text, so it can recognise those messages, but it only passes them to your admins: AI never acts under those rules, and the messages the screen finds under them are never sent on to another model.

## 3. Save, then publish

Choose **Review and save**. Reeve checks the rules with the rest of your configuration: every internal rule must sit under a public number, and every title must be filled in. When the check passes, run this in Discord:

| Command | Who | What it does |
| --- | --- | --- |
| `/rules publish` | Admins | Posts the public rules in your rules channel, or edits the post already there |

Run it again whenever the public rules change. Cases keep the version of the rules they were made under.

For every field, and which AI reads which rules, see [write and change your rules](/docs/rules/write-and-change-your-rules).

## Next

[Your first case](/docs/getting-started/your-first-case): warn a test account and read the record.
