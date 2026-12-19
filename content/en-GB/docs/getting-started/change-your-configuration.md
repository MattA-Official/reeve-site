---
title: Change your configuration
description: Change Reeve's settings with the dashboard form, the TOML files, or quickly from Discord.
section: start
order: 5
audience: server owners and admins
points:
  - title: One set of files
    text: The form and the TOML show the same settings.
  - title: Checked before saving
    text: If anything is wrong, nothing is saved.
  - title: Quick changes in Discord
    text: Turn a few things on or off with /config set.
  - title: Share by copying
    text: Copy the files to share them; paste to use someone else's.
---

## Who can change it

On the dashboard, only the server's owner, or a member with Administrator, can see and change the configuration. In Discord, the `/config` commands need the **Change config** grant, which the Admin preset gives. See [Staff roles and grants](/docs/reference/staff-roles-and-grants).

## 1. The form and the files

Reeve's configuration is five files:

| File | What it holds |
| --- | --- |
| `warden.toml` | Staff roles, channels, tickets, reports, appeals, logging, retention and AI settings |
| `automod.toml` | The AutoMod rules Reeve manages for you. Optional |
| `rules/public.toml` | The rules members see |
| `rules/internal.toml` | The detailed rules your staff and the AI use |
| `rules/ethics.md` | How your team moderates, in your own words |

The **Configuration** tab has a form for most of `warden.toml`, a section at a time. The **TOML and sharing** section shows the files themselves. Both edit the same files, so a change in one shows in the other.

A few sections aren't in the form yet. They say so and link to **TOML and sharing**, where you can change those settings. The checks still cover them.

## 2. Check and save

As you edit, Reeve checks the files in your browser and shows problems under each setting. A count beside each section shows how many it has.

1. Choose **Check with Discord** to check that every role and channel exists in your server and that Reeve can see each channel it needs. This saves nothing.
2. Choose **Review and save**. Reeve lists each change. Choose **Show the changes as TOML** to see them as text.
3. Choose **Save and apply**. Reeve checks the files with Discord again, then starts using them.

If anything is wrong, nothing is saved and the last good configuration keeps running. Reeve keeps each saved version and records who saved it.

If someone else saved while you were editing, your save is refused so it can't overwrite theirs. Copy your changes somewhere safe, reload the page and make them again.

## 3. Quick changes from Discord

A few settings can be changed from Discord without opening the dashboard. Run `/config show` to see them, then `/config set` to change one:

- open or close a ticket category
- turn AI, or the actions it may take on its own, on or off
- set a rule's AI mode to act, advise or off. A public rule number, such as `3`, can only be set to off
- turn a log channel on or off
- set the AutoMod alert channel or the on-duty role

The form asks why, and how long the change should last: until you change it back, or for a set time: by default 1 hour, 6 hours, 1 day, 7 days or 30 days. Reeve writes the change into `warden.toml` and saves it as a new version, marked as changed in Discord. When a timed change ends, Reeve puts the old value back as another new version.

If the dashboard saved a newer version first, the change from Discord isn't kept.

Discord hides the `/config` commands from members without Manage Server. To change that, go to Server Settings, then Integrations, then Reeve.

## 4. Share your configuration

There's no special sharing feature: the files are plain text. To share yours, copy them from **TOML and sharing**. To use someone else's, paste theirs in, then check and save as usual.

Roles and channels are saved by their Discord IDs, which differ between servers. If you paste a file from another server, the check lists every role and channel it can't find. Pick yours in the form before you save.
