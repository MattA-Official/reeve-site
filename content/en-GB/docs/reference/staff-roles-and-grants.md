---
title: Staff roles and grants
description: What each grant allows, what the presets give, and what counting as staff changes.
section: reference
order: 1
audience: server owners and admins
points:
  - title: Entries name roles
    text: A member gets everything from every entry they're in.
  - title: Three presets
    text: Moderator, Senior and Admin, plus any extra grants.
  - title: Private areas need a grant
    text: Reports about staff, safeguarding and concerns.
  - title: Checked before use
    text: Reeve checks the grant before it does anything in Discord.
---

## 1. Entries

Each staff entry names one or more Discord roles and what members with them may do. Members with any of the roles are in the entry. A role can be in more than one entry, and a member gets every grant from every entry they're in.

You set entries in the **Staff** section of the Configuration tab, or under `[staff.roles.<name>]` in `warden.toml`:

```toml
[staff.roles.admins]
roles  = [100]
preset = "admin"

[staff.roles.mods]
roles  = [200]
preset = "moderator"
grants = ["ban"]   # added on top of the preset
```

At least one entry must give **Change config**: Reeve won't save the configuration without one. The Admin preset gives it.

To remove an entry, delete its section in **TOML and sharing**.

## 2. Presets

| Preset | Grants |
| --- | --- |
| Moderator | Warn, Time out, Restrict, Kick, Purge, View cases, Edit cases, Handle reports, AutoMod reviews, AI reviews, Summaries |
| Senior | Everything in Moderator, plus Ban, Bulk ban, Sign off large bulk bans, Revoke cases, Take over reports, Take over tickets, Decide appeals |
| Admin | Every grant, including Change config and Data requests |

Without a preset, an entry has only the grants you tick. There's no trainee preset: make an entry with the grants you choose.

## 3. Grants

| Area | Grant | Allows |
| --- | --- | --- |
| Moderation | Warn | `/warn` |
| | Time out | `/timeout` |
| | Restrict | `/restrict`: taking one feature away from a member. Also **Lift restriction** and **Restrict reporting** |
| | Kick | `/kick` |
| | Ban | `/ban` and `/unban`, and banning from a report or appeal |
| | Bulk ban | `/bulkban` |
| | Sign off large bulk bans | The second sign-off a large bulk ban needs |
| | Purge | `/purge` |
| Cases | View cases | `/case view`, `/record user` and **Member dossier** |
| | Edit cases | `/case edit` |
| | Revoke cases | `/case revoke` |
| Reports | Handle reports | Working report cards |
| | Take over reports | Taking over someone else's claim on a report |
| | Reports about staff | Reports about staff, and admin-only ticket categories |
| Tickets | Take over tickets | Taking over someone else's claim on a ticket |
| | Move admin tickets | Moving tickets into or out of admin-only and safeguarding categories |
| Reviews | AutoMod reviews | AutoMod review cards |
| | AI reviews | AI review and override cards |
| | Summaries | `/summary`, **Summarise conversation** and **Summarise appeal** |
| Oversight | Decide appeals | Deciding appeals |
| | Admin concerns | The concerns forum |
| | Safeguarding | Safeguarding reports and tickets, and the AI admin forum |
| Setup | Change config | `/config`, `/rules`, `/automod`, `/llm status` and `/tickets panel` |
| | Data requests | `/gdpr export` and `/gdpr erase`. Only the Admin preset gives it |

Who works each ticket category is set on the category, not by a grant. See the **Tickets** section of the Configuration tab.

## 4. Grants for private areas

Some content is for admins only. Give these grants to the right entries, and make sure staff without them can't see the channels in Discord:

- **Reports about staff**: needed while reports about staff go to their own forum or the same forum, or any ticket category is admin-only.
- **Safeguarding**: needed while any ticket category is marked safeguarding.
- **Admin concerns**: at least one entry must have it.

Reeve checks this when you save. If a forum or queue with private content is visible to a staff role without the grant, the check says so and nothing is saved.

## 5. Counts as staff

An entry with a preset counts as staff unless you turn **Counts as staff** off. An entry without one doesn't, unless you turn it on. Staff:

- aren't screened by AI
- are exempt from AutoMod rules that exempt staff
- are protected as staff when reported or bulk banned: by default, reports about them go to admins

Turn it off for a role that isn't staff but works some tickets, such as Support. Its members are then treated like any other member.

## 6. When a command doesn't show

Discord decides who sees a command from its own permissions, not from Reeve's grants. So a role can be granted Purge but not see `/purge`.

Reeve can't see Discord's per-command settings. If a role has a grant but can't see the command, give the role the Discord permission the command needs, or allow the command for the role in Server Settings, then Integrations, then Reeve.

Either way, Reeve checks the grant before it acts. A member without the grant is refused, in words.
