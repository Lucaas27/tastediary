# Kinds of Place Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sweet shops and juice bars get kinds of their own, and takeaways and cake shops we leave out can be found.

**Architecture:** On the phone a place has one of seven kinds. Everywhere outside it (accounts, lists, place files) `kind` keeps one of the old five and a new optional `exactKind` says the real one, so older versions lose nothing. One small module translates, and only code at those edges uses it.

**Tech Stack:** Expo, React Native, SQLite; Cloudflare Worker, Hono, D1; Node and DuckDB in `place-data/`.

**Spec:** `docs/superpowers/specs/2026-12-28-kinds-of-place-design.md`

**Three pull requests, each from `main`:** server (task 1), app (tasks 2 to 6), place files (tasks 7 and 8). The server goes first. The other two can go in either order.

## Global Constraints

- Kinds, in this order: "Coffee", "Restaurant", "Pub or bar", "Bakery", "Sweets and desserts", "Drinks", "Takeaway".
- `exactKind` "Sweets and desserts" belongs with `kind` "Bakery". "Drinks" belongs with "Coffee". Any other pair: ignore `exactKind`.
- Never write a new kind in a field called `kind` outside the phone.
- New versions always write `exactKind`, even when it equals `kind`.
- Never change a published file or a shipped database step. New row values go at the end.
- `custom_cakes_shop` and `gift_shop` stay out.
- Run `npm run check` before every commit. Commit with `aicommit`, as `CLAUDE.md` says.
- The new icon, colour, pin and drawing of each kind need Lucas's yes, as pictures in dark and light, before the app's pull request merges.

## What it meets in other work

- **The "meals" app branch** also changes `records.ts` and `sync.ts` and adds a step to `db.ts`. Whichever merges second moves its database step to the end and joins the lists in `records.ts` by hand.
- **The "meals" server branch** shows meals through `forOthers`, so they get `exactKind` from task 1 without more work. A test there should say so.

## Review Focus

1. An older phone changes "Sweets and desserts" to "Restaurant": newer phones show "Restaurant".
2. A newer phone changes it back to "Bakery": it stays "Bakery" everywhere, and nothing turns it back.
3. Someone chose a kind by hand before the update: the correction leaves it alone.
4. A phone with new place files and no signal corrects many places: each goes to the account once, later.
5. A tampered or later `exactKind` (a number, a long text, an unknown kind) is ignored, and the visit still shows.

---

### Task 1: The server passes on the exact kind

**Files:**
- Create: `server/src/exact-kind.ts`
- Modify: `server/src/list-entries.ts` (`forOthers`), `server/src/hold.ts` (`seenByOthers`), `server/src/public-lists.ts` (`findLists`, `/public/places/scores`), `server/src/surprises.ts` (`longestOfPlace` and the fields of a place), `server/src/surprise-script.ts`, `server/src/surprise-drawings.ts`
- Test: `list-entries`, `held`, `public-lists`, `public-scores`, `surprises`, `surprise-page` in `server/test/`

**Interfaces:**
- Produces: `exactKindOf(place: { kind?: unknown; exactKind?: unknown }): string | undefined`, which gives `exactKind` only when it belongs with `kind`; and `shownKind: string`, the same rule as SQL over `diary.body`, falling back to `kind`.
- Produces: `exactKind` beside `kind` in list entries, held things, public scores and surprises. `POST /public/lists/search` also takes `exactKind`.

- [ ] **Step 1: Write the failing tests**
  - `list-entries`: "passes on the exact kind of a place". An entry saved with `kind: "Bakery", exactKind: "Sweets and desserts"` comes back with both. With `exactKind: 7`, or with `kind: "Restaurant"`, `exactKind` is missing and the entry is still there.
  - `public-lists`: "finds by the exact kind". With one bakery and one sweet shop: `{ kind: "Bakery" }` finds both, `{ kind: "Bakery", exactKind: "Bakery" }` finds only the bakery, `{ kind: "Bakery", exactKind: "Sweets and desserts" }` finds only the sweet shop. An `exactKind` over the longest allowed is 400 `invalid_search`.
  - `public-scores`: "says the exact kind when two people agree". Three people, two with `exactKind: "Drinks"`: the answer has `kind: "Coffee", exactKind: "Drinks"`. With only one, `exactKind` is missing.
  - `held`: a held visit shows `exactKind`.
  - `surprises`: a surprise keeps and returns `exactKind`. `surprise-page`: the page holds a drawing for all seven kinds, and shows the one for `exactKind` when there is one.
- [ ] **Step 2: Run them.** `cd server && npx vp test run test/list-entries.test.ts test/public-lists.test.ts test/public-scores.test.ts test/held.test.ts test/surprises.test.ts test/surprise-page.test.ts`. Expected: only the new ones fail.
- [ ] **Step 3: Implement.** In public scores, leave the check that at least two agree on `kind` as it is, and add `exactKind` through the existing `mostSay`. Until Lucas approves the drawings, use the approved ones for Bakery and Coffee under the new names.
- [ ] **Step 4: Run them again,** and `public-lists-cost.test.ts`, which limits how much a search may read. Expected: all pass.
- [ ] **Step 5: `npm run check`, then commit:** `feat(server): pass on the exact kind of a place`

### Task 2: Seven kinds, and how they are written outside the phone

**Files:**
- Create: `app/src/exact-kind.ts`, which imports only types
- Modify: `app/src/places.ts` (`kinds`, `kindWords`), `app/src/food-kinds.ts` (`kindNames`), `app/src/drawings.ts`, `app/src/ui/kind-colours.ts`, `app/src/ui/kind-pill.tsx`, `app/src/ui/places-map.tsx`, `app/assets/map/`
- Test: `app/test/exact-kind.test.tsx`

**Interfaces:**
- Produces: `written(kind: Kind): { kind: Kind; exactKind: Kind }` and `readKind(place: { kind?: unknown; exactKind?: unknown }): Kind | undefined`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(written("Sweets and desserts")).toEqual({ kind: "Bakery", exactKind: "Sweets and desserts" });
expect(written("Drinks")).toEqual({ kind: "Coffee", exactKind: "Drinks" });
expect(written("Bakery")).toEqual({ kind: "Bakery", exactKind: "Bakery" });
expect(readKind({ kind: "Bakery", exactKind: "Sweets and desserts" })).toBe("Sweets and desserts");
expect(readKind({ kind: "Restaurant", exactKind: "Sweets and desserts" })).toBe("Restaurant");
expect(readKind({ kind: "Bakery" })).toBe("Bakery");
expect(readKind({ kind: "Bakery", exactKind: 7 })).toBe("Bakery");
expect(readKind({ kind: "Something later" })).toBeUndefined();
```

- [ ] **Step 2: Run.** `cd app && npx jest test/exact-kind.test.tsx -w 2`. Expected: fails, no such module.
- [ ] **Step 3: Implement both,** then fill each `Record<Kind, …>` that `npx tsc --noEmit` names. Words in a sentence: "sweet and dessert places", "juice and bubble tea places". Icons from the library in use: `Candy` and `CupSoda`.
- [ ] **Step 4: Draw** a map pin, a colour and a drawing for each. Check the colours against the other five for people who are colour blind. Send Lucas pictures in dark and light.
- [ ] **Step 5: Run the tests and `tsc`.** Expected: both pass. **Commit:** `refactor: make room for two more kinds of place`

### Task 3: Accounts, lists and surprises on the phone

**Files:**
- Modify: `app/src/records.ts` (`SavedPlace`, `knownInPlace`, `isPlace`, reading and adding places), `app/src/db.ts` (last step), `app/src/sync.ts`, `app/src/download.ts`, `app/src/lists.ts` (`entryFrom`, `scoreFrom`, `findPublicLists`), `app/src/surprises.ts` (`placeOf`, `onlyPlace`)
- Test: `sync`, `db`, `download`, `lists`, `public-lists`, `surprise` in `app/test/`

**Interfaces:**
- Consumes: `written`, `readKind`.
- Produces: `SavedPlace.exactKind?: Kind`; column `places.kind_checked INTEGER NOT NULL DEFAULT 0`, which is 1 once the kind is known to be exact.

- [ ] **Step 1: Write the failing tests**
  - `sync`: a "Drinks" place is sent as `kind: "Coffee", exactKind: "Drinks"`, and one that arrives like that is saved as "Drinks". Review Focus 1, 2 and 5 each get a test here.
  - `sync`: "an older version still reads it". Every place sent has a `kind` that is one of the old five, written out in the test.
  - `db`: "asks for the whole diary again". A diary from the step before, with `exactKind` kept in `unknown`, has `account_here.seen = 0` afterwards, and the next sync shows the exact kind.
  - `lists`: a shared entry and a public score with both fields show the exact kind.
  - `public-lists`: choosing "Bakery" sends `{ kind: "Bakery", exactKind: "Bakery" }`.
  - `surprise`: a planned surprise sends both fields.
  - `download`: a downloaded diary has the exact kind.
- [ ] **Step 2: Run them.** `npx jest test/sync.test.tsx test/db.test.tsx test/download.test.tsx test/lists.test.tsx test/public-lists.test.tsx test/surprise.test.tsx -w 2`. Expected: only the new ones fail.
- [ ] **Step 3: Implement.** `isPlace` accepts a place when `readKind` finds a kind. A place that arrives with a valid `exactKind` gets `kind_checked = 1`. An unfinished visit in `draft.ts` or `having.ts` stays on the phone, so it keeps the plain kind.
- [ ] **Step 4: Run them again.** Expected: all pass. **Commit:** `refactor: write the exact kind of a place in accounts`

### Task 4: New place files, and correcting saved places

**Files:**
- Modify: `app/src/squares.ts` (`PlaceRow`), `app/src/uk-places.ts` (`toKind`, `placeOf`, `ukPlacesWithin`), `app/src/places.ts` (`changeKind`)
- Create: `app/src/correct-kinds.ts`
- Test: `app/test/uk-places.test.tsx`, `app/test/correct-kinds.test.tsx`

**Interfaces:**
- Produces: `PlaceRow` gains `exactKind?: string` as its ninth value, and `food` may be `null`.
- Produces: `correctKinds(rows: PlaceRow[]): number`, how many it changed. It runs when a square is saved, and once after the update for squares already here.

- [ ] **Step 1: Write the failing tests**
  - `uk-places`: a row ending `null, "Drinks"` is "Drinks" with no food. One without the ninth value reads as today. The map's "Bakery" button leaves out sweet shops.
  - `correct-kinds`: a saved "Bakery" whose row says `"Bakery"` and `"Sweets and desserts"` changes, and one change waits for the account (`noteChange`). A second run changes nothing.
  - `correct-kinds`: left alone are a place saved as "Restaurant", one added by hand, one with `kind_checked = 1`, and one that the person sets back to "Bakery" afterwards.
- [ ] **Step 2: Run both.** Expected: the new ones fail.
- [ ] **Step 3: Implement.** Correct through `changeKind`, which already calls `noteChange`. `changeKind` sets `kind_checked = 1`, whoever calls it. Read only saved places whose `overture_id` is in the rows, so that a large diary stays quick.
- [ ] **Step 4: Run again.** Expected: pass. **Commit:** `feat: give sweet shops and juice bars their own kinds`

### Task 5: What people say and pick

**Files:**
- Modify: `app/src/eat-said.ts` (`kindsSaid`), `app/src/diary-question.ts` (`kindsNamed`, `kindWords`), `app/src/where-to-eat.ts` (`fanciesHere`)
- Test: `eat-said`, `diary-question`, `where-to-eat`, `never-eats` cases in `where-to-eat`, all in `app/test/`

- [ ] **Step 1: Write the failing tests**
  - `eat-said`: "sweets", "chocolate", "fudge", "dessert" and "doughnuts" give "Sweets and desserts". "Juice", "smoothie" and "bubble tea" give "Drinks". "Cake" still gives "Bakery", and "a drink" and "drinks" still give "Pub or bar". "Ice cream" still gives the food.
  - `diary-question`: "sweet shops" and "juice bars" name the new kinds. "Juice bars" is not "Pub or bar".
  - `where-to-eat`: the choices hold "Sweets and desserts" and never the food "Desserts" beside it. "Ice cream" stays. Someone who likes "Desserts" from earlier visits is still offered those places.
- [ ] **Step 2: Run them.** Expected: the new ones fail.
- [ ] **Step 3: Implement.** Put the new lines before "Pub or bar", because "juice bar" has "bar" in it.
- [ ] **Step 4: Run again.** Expected: pass. **Commit:** `feat: ask for sweets, juice or bubble tea by name`

### Task 6: Finish the app

- [ ] **Step 1:** Update "Kinds" in `docs/spec.md` and add an ADR, `docs/adr/2026-12-28-an-exact-kind-beside-the-old-one.md`: what was decided, why, and the three rejected ways from the spec.
- [ ] **Step 2:** `npm run check` in `app/`. Expected: all pass.
- [ ] **Step 3:** On a simulated iPhone, `npm run test:upgrade`, then look at the picker, map, public lists and a place's page in dark and light, at the largest text size too: "Sweets and desserts" is the longest name so far. If no simulator can be used, say so in the pull request.
- [ ] **Step 4:** Open the pull request with screenshots.

### Task 7: The exact kind in place files

**Files:**
- Modify: `place-data/src/place.ts`, `place-data/src/build.ts`, `place-data/src/problems.ts`, `docs/place-data.md`
- Test: `place-data/test/place.test.ts`, `place-data/test/problems.test.ts`

**Interfaces:**
- Produces: `toKind` gives one of seven. `toRow` puts the old kind third and the exact one ninth, only when they differ. `about.kinds` counts exact kinds.

- [ ] **Step 1: Write the failing tests**
  - These categories give these kinds: `candy_store`, `chocolatier`, `dessert_shop`, `gelato_shop` and `donut_shop` give "Sweets and desserts". `smoothie_juice_bar` and `bubble_tea_shop` give "Drinks". `cupcake_shop`, `pie_shop`, `bagel_shop` and `bakery` give "Bakery". `tea_room` gives "Coffee".
  - `toRow` for a `candy_store` is nine long, with `row[2] === "Bakery"`, `row[7] === null` and `row[8] === "Sweets and desserts"`. For a bakery it is seven long, as today.
- [ ] **Step 2: Run.** `cd place-data && npm test`. Expected: the new ones fail.
- [ ] **Step 3: Implement,** importing `written` from `app/src/exact-kind.ts`. This must land after task 2, or copy the two pairs and let a test compare them.
- [ ] **Step 4: Run again, then `npm run publish-places -- --dry-run`.** Expected: about 11,000 "Sweets and desserts", 2,200 "Drinks" and 17,900 "Bakery". The only problem named is that "Bakery" fell.
- [ ] **Step 5: Commit:** `feat(place-data): tell sweet shops and juice bars apart`

### Task 8: The takeaways and cake shops we leave out

**Files:**
- Create: `place-data/src/also-food.ts`
- Modify: `place-data/src/overture.ts` (the `WHERE`), `place-data/src/place.ts`, `docs/place-data.md`
- Test: `place-data/test/also-food.test.ts`

**Interfaces:**
- Produces: `alsoFood`, the narrowest categories to add: `pizza_delivery_service`, `food_delivery_service` and `patisserie_cake_shop`; and `withoutJunk(places: OverturePlace[]): OverturePlace[]`.

- [ ] **Step 1: Write the failing tests**
  - Dropped from those categories only: names with "Post Office", "Locker", "Haulage" or "Cleaning", in any capitals. A pub called "The Old Post Office" stays.
  - A place with the same name within about 100 metres of one we already have is dropped.
  - `pizza_delivery_service` is Takeaway with the food "pizza". `food_delivery_service` is Takeaway. `patisserie_cake_shop` is Bakery.
  - `custom_cakes_shop` never gets in, although `patisserie_cake_shop` is above it in its path.
- [ ] **Step 2: Run.** Expected: fails, no such module.
- [ ] **Step 3: Implement.** Compare only the last category of the path in the `WHERE`.
- [ ] **Step 4: Check for junk.** Print 200 random names from each category after the filter. Over 1 in 20 junk: leave that category out and say so in `docs/place-data.md`.
- [ ] **Step 5: `npm run check`, a dry run, then commit:** `feat(place-data): add takeaways that deliver and cake shops`
- [ ] **Step 6: Publish, only with Lucas's yes.** `npm run publish-places -- --again --accept-drop`. Afterwards, Fudge Kitchen in York shows "Sweets and desserts" on a new version and "Bakery" on an older one. To go back: `--use` with the version before.
