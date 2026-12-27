# People agree once to share scores

## Decision

- Two people who eat together can agree, once, to share scores. One asks and the other says yes. Either can stop, which ends it for both at once.
- They ask with an invite, which is a private link or the same link drawn as a code to scan, or with a request to someone they are in a list with. Nobody can be looked up, and no answer says whether someone has an account.
- An invite works for one person, once, for 14 days. A no to a request lasts 30 days, and whoever asked isn't told.
- `sharesWith` in `server/src/safety.ts` is the one rule for what people see of each other because of this. It includes `areApart`, so a block or a suspension always wins. A block also ends the sharing for good.
- The server keeps a row for each of the two. Each row holds the names that person uses for the other in their diary, and only that person gets them.
- Anyone can hide their score for a real place, before they share with anybody. Places added by hand are never shared.
- An invite opens `/together#CODE`. The code stays after the `#`, and goes to the server in a body.

## Why

People already write who they ate with. An account joined to that name gives one Ana everywhere, without anyone tidying a list of people first.

A list was the only way to add someone. It made people share visits when all they wanted was a place that suits them both.

Two rows instead of one keep each question simple: who does this person share with, and what do they call them. They are made and deleted in one step, so there is never only one.

## Rejected

- **Searching for people, or reading contacts.** Both tell strangers who uses the app.
- **A list for the two of them, made in secret.** Lists hold visits and never dish ratings, and stopping would have to take a list apart.
- **Telling someone that they got a no.** It puts pressure on whoever said it.

## The cost

- Someone can work out a no, because they can't ask again for 30 days.
- A phone with a version that doesn't know `/together` says that there is no such page. The message and the web page say that it takes the newest version.
