---
title: Set up your channels
description: Tell Reeve who your staff are and where it should post, on the dashboard's Configuration tab.
section: start
order: 2
audience: server owners and admins
points:
  - title: Staff roles first
    text: Each entry names Discord roles and what they may do.
  - title: At least thirteen channels
    text: Reeve creates any you don't have.
  - title: Checked before saving
    text: Nothing is saved if a role or channel is wrong.
  - title: Everything else has a default
    text: Change it later, a section at a time.
---

## Before you start

Only the server's owner, or a member with Administrator, can change the configuration. Open the dashboard, choose your server, then the **Configuration** tab. Its **Setup** section shows what Reeve still needs before it can start.

## 1. Add your staff roles

Open the **Staff** section. Each entry names one or more Discord roles and what members with them may do. A member gets everything from every entry they're in.

Start each entry from a preset:

| Preset | What it allows |
| --- | --- |
| Moderator | Warn, time out, restrict, kick, purge, cases, reports and reviews |
| Senior | Everything a moderator can do, plus bans, bulk bans, revoking cases, takeovers and deciding appeals |
| Admin | Everything, including the configuration |

At least one entry needs the Admin preset: Reeve won't save the configuration without one. You can tick extra grants on top of a preset.

Members in a staff entry count as staff. Staff aren't screened by AI, and by default reports about them go to the admin-only forum for reports about staff.

## 2. Set the core channels

Reeve needs at least these thirteen channels before it starts. Turning on tickets or AI screening later adds a few more, such as a ticket queue and a forum for AI reviews.

| Group | Channels |
| --- | --- |
| Tickets and reports | Tickets channel, Reports forum |
| Appeals and concerns | Appeals forum, Concerns forum (admins only) |
| Review forums | AutoMod review forum, AI review forum |
| Logs | Message log, Member log, Moderation log, Server log, Voice log, AutoMod log |
| Public | Rules channel |

If you already have channels for these, pick them by name in the **Channels** section. If not, choose **Create the missing channels** in Setup. Reeve creates them in Discord straight away, with the right people able to see each one and the tags each forum needs, and fills in the settings. You can rename or move them in Discord afterwards.

Creating channels needs Reeve to have Manage Channels in your server, and Manage Roles for the staff-only ones. Add your staff roles first, so Reeve knows who may see them.

Reports about staff go to their own admin-only forum by default, so set **Reports about staff** in the Channels section too.

## 3. Check and save

Choose **Review and save**. Reeve checks your changes with Discord: that every role and channel exists, and that it can see each channel it needs. If anything is wrong, nothing is saved, the problems are listed under each setting, and the last good configuration keeps running.

When the check passes, Reeve saves the configuration, starts using it, and keeps the version with a record of who saved it. To change it later, see [Change your configuration](/docs/getting-started/change-your-configuration).

## Next

[Publish your rules](/docs/getting-started/publish-your-rules), so every case can cite them.
