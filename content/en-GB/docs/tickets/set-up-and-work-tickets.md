---
title: Set up and work tickets
description: Give members a ticket panel, choose who handles each kind of ticket, and work a ticket from open to close.
section: tickets
order: 1
audience: server owners, admins and moderators
points:
  - title: One private thread each
    text: Only the member and the staff who handle that kind of ticket are in it.
  - title: Categories decide who sees what
    text: Each category names the staff entries that handle it.
  - title: Two ways to hear of a new ticket
    text: A card in the ticket queue and a ping in the thread.
  - title: Private complaints stay with admins
    text: Complaints about staff and safeguarding go to admins only.
---

## 1. How tickets work

Members open tickets from a panel in your tickets channel. Each kind of ticket is a category, such as general help or partnership enquiries. The member picks one, answers its questions, and gets a private thread.

Only the member and the staff who handle that category are added to the thread. Bots are never added. Staff hear of each new ticket in two ways: a card in the ticket queue, and a ping in the ticket's thread.

## 2. Set up the channels

Open the **Configuration** tab on the dashboard, then **Channels**. Tickets need:

| Channel | What it's for |
| --- | --- |
| Tickets channel | A text channel. The panel is posted here, and each ticket is a private thread in it |
| Ticket queue | A staff text channel with a card for each new ticket staff handle |
| Admin ticket queue | An admin-only text channel with a card for each admin-only or safeguarding ticket |

You need the staff queue while any category is handled by staff, and the admin queue while any category is admin-only or safeguarding. If you don't have these channels, **Create the missing channels** in the Setup section makes them with the right people able to see each one.

Staff roles without the Safeguarding grant must not have Manage Threads, Manage Channels or Administrator in the tickets channel, and nor may a member through their own permissions there. With any of them, they could see every ticket, so the check refuses the configuration. The same goes for the admin ticket queue: only roles with the Safeguarding grant may see it.

## 3. Add your categories

Open the **Tickets** section and choose **Add a category**. A new category starts closed to members, with AI and transcripts off, and one question asking what the member needs. Then set:

| Setting | What it does |
| --- | --- |
| Name and Description | What members see when they choose a kind of ticket |
| Handled by | The staff entries added to each ticket. They're pinged, and can work on and close it |
| Can claim | The staff entries that can claim a ticket. Each must also handle it |
| Admins only | For complaints about staff. Every entry that handles it needs the Reports about staff grant |
| Safeguarding | Only admins with the Safeguarding grant handle it. It is never sent to AI |
| AI can read it | Whether AI may read tickets in this category. Must be off for safeguarding |
| Send the transcript | Whether the member gets the transcript by DM when the ticket closes |
| Days kept after closing | How long the answers and transcript are kept |
| Members can open it | With this off, the panel shows the category as not open right now |

Admin-only and safeguarding tickets never send a transcript, and are kept for at least 1,095 days.

Each category can ask up to five questions, with labels of up to 45 characters. Questions are edited in **TOML and sharing** for now.

In the same section you can set how many tickets one member may have open at once (2 by default), and whether new tickets ping staff. With pings off, the queue card still tells staff. For a ping to reach people, the role must be mentionable, or Reeve needs Mention @everyone, @here and All Roles in the tickets channel.

Save, then run `/tickets panel` in Discord. Reeve posts the panel in the tickets channel. Run it again after you change categories: it edits the same message.

## 4. Work a ticket

The thread's header shows the member's answers and four buttons:

| Button | What it does |
| --- | --- |
| Claim ticket | Marks the ticket as yours, on the header and the queue card, and adds you to the thread |
| Add member | Adds another member to the thread |
| Move ticket | Moves it to another category. The staff in the thread change to match |
| Close ticket | Locks and archives the thread. The member can close their own ticket too |

The queue card shows the ticket number, its status in words, the category, the member and when it opened, with **Claim ticket** and **Open thread**. A safeguarding ticket's card says only "Safeguarding".

Once a ticket is claimed, **Claim ticket** becomes **Take over ticket**, which needs the **Take over tickets** grant. To move a ticket into or out of an admin-only category, you need **Move admin tickets**. A safeguarding ticket only moves between admin-only categories. A ticket opened in one of those keeps its stricter handling wherever it moves.

When a ticket closes, the member gets the transcript by DM if the category sends one and their DMs are open. For 7 days after it closes, the staff who handle it can press **Reopen ticket** to open the thread again with the member in it. After that, the member opens a new ticket.

Staff never claim, move or reopen a ticket they opened themselves as a member.

## 5. If something goes wrong

- **A member is told the panel was out of date**: the categories changed since it was posted. Reeve refreshes it, and the member chooses again.
- **A staff member is missing from a thread**: Reeve adds at most 50 staff. The header says how many were left out. Add them with **Add member**. Claiming a ticket also adds the person who claims it.
- **No transcript arrived**: the category doesn't send them, or the member's DMs are closed.
- **A ping shows the role but nobody was notified**: the role isn't mentionable and Reeve can't mention all roles in the tickets channel.
