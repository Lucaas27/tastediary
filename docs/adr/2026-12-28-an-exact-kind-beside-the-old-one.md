# An exact kind goes beside the old one

## Decision

- "Sweets and desserts" and "Drinks" are kinds of their own in the app. Anywhere outside the phone, such as in accounts, lists, surprises and place files, `kind` keeps one of the first five, and an optional `exactKind` beside it says the real one.
- **Sweets and desserts belongs with Bakery, and Drinks with Coffee.** Any other pair is ignored, and `kind` counts. That happens when an older version changes the `kind` and passes on an `exactKind` that it doesn't know. `app/src/exact-kind.ts` and `server/src/exact-kind.ts` hold the same pairs, and so must a later kind.
- **A phone says `exactKind` only once it is sure.** It is sure when someone picked the kind, when another phone said so, or when no newer kind could suit. "Bakery" from an older place file may be a sweet shop, so it goes out as only `kind`. `kind_checked` in `places` keeps this.
- **Saved places are corrected once, from the place files,** when a square arrives, and once after the update from the squares already on the phone. A kind that someone picked never changes, nor does a place added by hand. A phone with an account reads it to the end first, in case another phone knows better.
- An older version that says nothing about `exactKind` doesn't undo it. One that picks another `kind` does.

## Why

Versions already on people's phones can't read a place with a `kind` they don't know. They would leave out the whole visit, and in a list everyone would miss it. An extra field that they pass on without reading harms nothing.

If a phone called an unsure "Bakery" exact, every other phone would believe it, and so would the same phone when it came back. Then no sweet shop saved before the update would ever be corrected.

## What it can't do

- An older version shows a sweet shop as Bakery and a juice bar as Coffee.
- Someone who picked Bakery for a sweet shop before the update has it corrected once, because nothing kept that they had picked it. They can change it back, and it stays.

## Rejected

- **Renaming "Bakery" to "Bakery or dessert".** Far less work, but a filter would still mix bread with fudge.
- **Writing the new kind in `kind`.** Older versions would lose those visits.
- **The same, after making everyone update.** It locks people out of their diary over a label. See `docs/old-versions.md`.
- **Showing Overture's own categories.** There are well over a hundred, too many for buttons and pins.
