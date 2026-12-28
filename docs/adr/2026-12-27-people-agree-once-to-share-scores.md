# People agree once to share scores

## Decision

- Two people who eat together can agree, once, to share scores. One asks and the other says yes. Either can stop, which ends it for both at once.
- They ask with an invite, which is a private link, or with a request. A request goes to someone they are in a list with, or to whoever has an account code that they typed or scanned. The person asking chooses "They have TasteDiary" or "Send a link", because the app never says who has an account.
- Nobody can be looked up. A code always gets the same answer, "If that code is right, they'll get your request": right, wrong, their own, blocked, suspended or already at the table. It takes ten codes a day, and each counts. Whoever asked never sees a request by code as waiting. Changed on 28 December 2026: before, a code led nowhere.
- A QR code holds the account code and nothing else. An iPhone's own camera shows it as text.
- **Your table comes first, then lists.** The app invites to a list only from the table. For anyone else there is one invite or request for both. It names the list before the yes, and a no means neither. Agreed on 28 December 2026.
- That rule is the app's alone. The server still takes a list's own links and invitations, which older apps use. People already in a list stay in it, and nobody is put at a table by being in one. Someone who leaves a table stays in the lists, and the app offers to take them out of your own.
- An invite works for one person, once, for 14 days. A no to a request lasts 30 days, and whoever asked isn't told.
- **Whoever asked can't work out a no.** Their request shows and counts as waiting until they take it back, also after the 30 days. They can take it back and ask again as often as they like. Everything looks to them as if nobody had answered, but the other person isn't asked again before the 30 days are over. If that person then asks by themselves, it is their yes, and both share at once. Changed on 28 December 2026.
- A visit that someone was invited from goes only to the account that said yes to that very invite. The phone knows it by the invite's own random ID, not by a name.
- `sharesWith` in `server/src/safety.ts` is the one rule for what people see of each other because of this. It includes `areApart`, so a block or a suspension always wins. A block also ends the sharing for good.
- The server keeps a row for each of the two. Each row holds the names that person uses for the other in their diary, and only that person gets them.
- Anyone can hide their score for a real place, before they share with anybody. Places added by hand are never shared.
- An invite opens `/together#CODE`. The code stays after the `#`, and goes to the server in a body.

## Why

People already write who they ate with. An account joined to that name gives one Ana everywhere, without anyone tidying a list of people first.

A list was the only way to add someone. It made people share visits when all they wanted was a place that suits them both.

The table first means that everyone you invite has agreed to know you, before a list shows them what you eat. This isn't the list that was rejected before: sharing scores still takes no list.

Two rows instead of one keep each question simple: who does this person share with, and what do they call them. They are made and deleted in one step, so there is never only one.

## Rejected

- **Searching for people, or reading contacts.** Both tell strangers who uses the app.
- **A list for the two of them, made in secret.** Lists hold visits and never dish ratings, and stopping would have to take a list apart.
- **Saying that a code is wrong.** It would help with a typing mistake, but would also say who has an account.
- **A link inside the QR code.** It would open the app from any camera, but would need a page and an address of its own for something that people do side by side.
- **Telling someone that they got a no.** It puts pressure on whoever said it.

## The cost

- Someone who asks again after a no waits for an answer that can't come. Once the 30 days are over, it takes asking once more to reach the other person.
- The server keeps a no for longer than 30 days while its request isn't taken back.
- Someone who mistypes a code waits for an answer that never comes. The words say so.
- An older app that says yes to an invite for both joins only the table. The owner can then add them to the list with one tap.
- A phone with a version that doesn't know `/together` says that there is no such page. Neither the message nor the web page says that it takes a newer version, because the words are for people who don't know the app yet. Changed on 28 December 2026.
