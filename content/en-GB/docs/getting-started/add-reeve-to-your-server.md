---
title: Add Reeve to your server
description: Sign in with Discord, choose a server and a plan, then add the bot. It takes a few minutes.
section: start
order: 1
audience: server owners
---

## Before you start

You need to own the server, or have the Manage Server permission in it. Reeve uses your Discord account to sign you in, so there is no separate password.

Each server needs its own plan. Every plan starts with a 30-day free trial, once per server.

## The four steps

Open the dashboard and choose **Add Reeve to a server**. The steps are:

1. **Server.** Reeve lists the servers you own or have Manage Server in. Servers already using Reeve are marked, and can't be chosen again.
2. **Plan.** Choose the plan that fits your server's size. You can change it later on the Billing tab.
3. **Payment.** You add your card on Stripe's own page, then come back. You aren't charged until the trial ends, and if you cancel before then you pay nothing. If the server has had a trial before, the first payment is taken straight away.
4. **Add to Discord.** Discord shows the permissions Reeve asks for, and you confirm them.

## The permissions Reeve asks for

Reeve asks only for what it uses: reading and sending messages in the channels it can see, managing messages and threads, timing members out, kicking and banning members, managing the server for AutoMod, and viewing the audit log. It never asks for Administrator. It doesn't ask for Manage Channels or Manage Roles when you add it: give it those later if you want it to create its channels for you, as the next page explains.

Reeve can only act on members whose highest role is below its own. Move Reeve's role above the roles of the members you want it to moderate, and below your staff roles.

## What happens next

Reeve joins with a minimal configuration, so it doesn't moderate anything yet. The server's owner, or someone with Administrator, sets up staff roles and channels on the dashboard's Configuration tab. [Set up your channels](/docs/getting-started/set-up-your-channels) walks through it.
