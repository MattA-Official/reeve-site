---
title: Manage AutoMod rules
description: Let Reeve keep Discord's AutoMod rules in step with a file, cite your rules, and tell you when someone changes them in Discord.
section: automod
order: 1
audience: server owners and admins
points:
  - title: Rules from a file
    text: Reeve creates and updates the AutoMod rules in automod.toml.
  - title: Your own rules are left alone
    text: Rules made in Discord's settings are never touched.
  - title: Every block cites a rule
    text: Members see the public number and title.
  - title: Nothing deleted without asking
    text: A rule you remove is switched off, not deleted.
---

## 1. What Reeve does

Discord's AutoMod blocks messages, times members out or restricts profiles before anyone sees them. Reeve manages AutoMod rules from a file, `automod.toml`:

- It creates and updates the rules in the file, under the names you give them.
- It records each block, timeout or profile restriction as a case, citing your rules, and gives the member a way to ask for a review. An alert-only hit makes a review card instead. See [review an AutoMod hit](/docs/automod/review-an-automod-hit).
- It tells you when someone changes one of its rules in Discord.
- It never touches rules made in Discord's own settings.

Without `automod.toml`, AutoMod isn't managed and Reeve changes nothing in Discord.

## 2. Before you start

Reeve needs **Manage Server** for everything AutoMod does, and **Moderate Members** if any rule times members out.

You also need an AutoMod review forum and an AutoMod log channel. Set them in the **Channels** section of the Configuration tab, or let Setup create them.

## 3. Write a rule

Edit `automod.toml` on the Configuration tab. Each rule needs:

| Setting | What it does |
| --- | --- |
| `managed_key` | A stable key, such as `scam_links`. Changing it makes a new rule and switches the old one off |
| `trigger` | `keyword`, `keyword_preset`, `spam`, `mention_spam` or `member_profile` |
| What to match | Keywords or patterns for `keyword` and `member_profile`, presets for `keyword_preset`, a mention limit for `mention_spam` |
| `allow_list` | Words that never match, such as a false positive |
| `actions` | Block the message, send an alert to a channel, time the member out, or, for profiles, block their interaction |
| `rule_refs` | The rules a hit breaks, such as `"3.1"`. At least one |

```toml
[[rule]]
managed_key = "scam_links"
trigger = "keyword"
keyword_filter = ["free nitro", "steamcommunity.gift"]
actions = [{ type = "block_message" }, { type = "send_alert", channel = "log_automod" }]
rule_refs = ["3.1"]
```

If you don't write a block message, Reeve writes one from the first rule: "Blocked under Rule 3 — Be respectful. To ask for a review, check your DMs or open a ticket." A message you write can't cite an internal rule such as 3.1: members see public numbers only.

Discord allows up to 6 keyword rules and one of each other trigger, 1,000 keywords per rule, 20 exempt roles and 50 exempt channels. Reeve checks these before it saves, counting each exempt category as one. When it syncs, it counts the channels in each category, and a rule that comes to more than 50 shows as **Failed**.

### Exemptions

Under `[automod]`, set channels, categories and roles that no rule applies to. A rule can add its own. Staff are exempt by default. A category exempts every channel in it, and Reeve updates the list when channels are added, moved or deleted.

## 4. Save and check

When you save, Reeve checks the file with the rest of your configuration, then syncs the rules to Discord. In Discord's audit log, each change starts `AutoMod sync` and names the rule's key.

Run `/automod status` in Discord to see each rule's state:

| State | What it means |
| --- | --- |
| In sync | Discord has the rule as the file says |
| Not synced yet | In the file, but no sync has run since |
| Changed in Discord | Someone changed or deleted it in Discord's settings |
| Disabled | Its key left the file, so Reeve switched it off |
| Failed | Discord refused it, or it exempts more than 50 channels. The reason is given in words |

A rule marked **Changed in Discord** isn't updated when you save. Only an admin's sync applies the file to it.

The AutoMod commands need the **Change config** grant.

## 5. If someone changes a rule in Discord

Reeve posts a notice in your server log channel and marks the rule **Changed in Discord**. It leaves the change in place until an admin decides:

- To keep the change, copy it into `automod.toml` and save, then run `/automod sync` or press **Sync rules now**. The file now matches Discord, so nothing changes there, and the rule shows **In sync** again.
- To undo it, run `/automod sync`, or press **Sync rules now** on `/automod status`. A deleted rule is created again.

## 6. Retire a rule

Remove the rule from `automod.toml` and save. Reeve switches it off in Discord, posts a notice, and shows it as **Disabled**. It never deletes a rule on its own.

To delete it from Discord, run `/automod remove`, choose its key, and press **Delete rule** within 5 minutes. This can't be undone. To bring a disabled rule back, add it to the file again with the same `managed_key`.
