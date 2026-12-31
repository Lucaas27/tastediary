# Real places are matched by their ID, never by name

## Decision

- Two places are the same only when they have the same Overture ID, or when the public list says that one [replaced the other](#when-the-public-list-joins-two-entries). The name decides only between two places that have no ID: those added by hand, and those saved before the app knew real places.
- A place added by hand is never joined to a real one because their names match. Both are offered in the search, and the person picks.
- "Where should I eat?" shows only one of two entries with the same name, number and street within 1 km. That hides an idea and joins nothing: both stay in the search, with their own visits.
- Wherever two places on the lists share a name, their addresses are shown.
- What was saved about a place stays as it was saved, even when the public data changes its name, address or position.

## When the public list joins two entries

Overture sometimes lists one place twice, or gives it a new ID. From 2027 our place files can say so: a row names the IDs that it replaced.

- The phone then treats a place saved under an old ID as the place that replaced it. It shows once in the search and on the map, with your score, and a new visit goes to the saved one.
- What was saved never changes for it, its ID included. The phone reads the old IDs from the files each time and keeps no list of them.
- Two entries that someone saved are never joined. Each keeps its visits and its pin, and a new visit goes to the one with the exact ID.
- “Where should I eat?” shows them as one place. Others' scores for different IDs are never added up: those for the new ID count, or else those for the first old ID that has any. Yours always counts. A score that waits for yours stays hidden under both.
- The phone only knows this while the files around that place are on it. "Try next" under a dish and the scores on a place's page still compare exact IDs. They can miss a friend's score, or suggest a place that you saved under its other ID.
- Versions of the app from before this change ignore the old IDs. There, a joined place looks like a new one beside the saved one.
- The phone adds the old IDs only while squares are on it, and `replaces` is never in the diary or the account. A draft on this phone may hold it.
- A known limit: when a visit starts from a friend's meal, a shared list or a plan, and the phone doesn't have this month's square around the place yet, it still becomes a second place.

## Why

Branches of a chain share a name but have their own scores. Joining them would mix two places' visits and give one the other's address, and nothing in the app could undo it. A second entry for the same place is a smaller mistake.

The public list can join two entries because it has more to go on than the name, and nothing saved changes. If it was wrong, the next version of the files puts it right.

## Rejected

- **Name and distance together.** It guesses, and food courts and stations have several places with similar names a few metres apart.
- **Joining a hand-added place to a real one automatically.** Someone who typed only "Costa" may have meant any branch.

## What the cleaning job may do with the public list

Added on 31 December 2026. [The cleaning job](../place-cleaner.md) may make one place of two entries in the public list. It never touches what somebody saved.

- **Joining needs all three:**
  - The two are at most 100 m apart, and their names are the same. Capitals, accents, company endings, "the", and an added street or town don't count.
  - They share something hard: the phone number, the exact page of a website, or the number and street.
  - Nothing speaks against it, such as another number in the same street or another unit.
- **Without all three, both stay.** The less sure one may be left off the map, but the search still finds it.
- **A saved ID never changes.** The place that stays lists the other's ID in `replaces`, with where it was. So whatever was saved under the old ID can still find its place.
- An ID in `replaces` is never a place of its own, and is never there twice. The job checks both before it hands over a list.
