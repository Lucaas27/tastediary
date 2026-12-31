# Real places are matched by their ID, never by name

## Decision

- Two places are the same only when they have the same Overture ID. The name decides only between two places that have no ID: those added by hand, and those saved before the app knew real places.
- A place added by hand is never joined to a real one because their names match. Both are offered in the search, and the person picks.
- "Where should I eat?" shows only one of two entries with the same name, number and street within 1 km. That hides an idea and joins nothing: both stay in the search, with their own visits.
- Wherever two places on the lists share a name, their addresses are shown.
- What was saved about a place stays as it was saved, even when the public data changes its name, address or position.

## Why

Branches of a chain share a name but have their own scores. Joining them would mix two places' visits and give one the other's address, and nothing in the app could undo it. A second entry for the same place is a smaller mistake.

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
