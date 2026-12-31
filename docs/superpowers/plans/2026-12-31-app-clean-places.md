# App and Clean Places Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app is ready for clean place files: it asks for a version once a day, keeps doubtful places out of its suggestions, and treats a saved place as the one that replaced it.

**Architecture:** A place read from a file carries the IDs that it replaced, in memory only, and `samePlace` compares those too. So the search, the maps and a new visit find the saved place without a list of old IDs kept anywhere, and nothing that is saved changes. "Where should I eat?" gathers what it knows under the new ID. No database step and no server change.

**Tech Stack:** Expo app in TypeScript, `expo-sqlite`, Jest. No new package.

**Spec:** `docs/superpowers/specs/2026-12-29-clean-places-design.md`, mainly "The three answers", "Double entries" and "Once a day". This is part 3 of its step 1. Part 2 is `2026-12-31-place-publisher.md`.

## Shared interface (the same words are in part 2)

A row of a place file gets an eleventh value, `row[10]`: the entries that this place replaced, each with its ID and where it was, **longitude first**, rounded to five decimals like every row.

```ts
[[oldId, longitude, latitude], ...]
```

- It is left out when there is none. It is never `[]` or `null`. When it is there, the values before it that are missing are `null`.
- An old ID is never also a row of its own, and is never in two rows.
- `row[6]` is `0.4` for search only and at least `0.5` for shown.

Both pull requests make **exactly this change** to `app/src/squares.ts`, and no other there. Git merges two identical changes without a conflict, so either can go first:

```ts
  links?: PackedLinks | null,
  /**
   * The entries for the same place that this one replaced. Left out when there are none. Not in files
   * from before 2027.
   */
  replaces?: Replaced[],
];

/** An entry that is gone, and where it was. Someone may have saved the place under this ID. */
export type Replaced = [id: string, longitude: number, latitude: number];
```

| Shared thing | Who changes it |
|---|---|
| `app/src/squares.ts` | Both, with the identical text above. It still imports nothing |
| `app/src/link-format.ts`, everything in `server/` | Nobody |
| `place-data/src/credits.ts` | Part 2 |
| `app/src/ui/credits.tsx` and its test | This plan |
| `docs/place-data.md` | Part 2: a new section, "Links for the server" and the options. This plan: step 7 and the time in the `--use` row |
| ADR about whole versions, ADR about matching by ID | This plan. Part 2 writes a new ADR |

**Order:** the two pull requests can be reviewed and merged in either order. **Publishing can't:** the first list with joined places waits until the app release with this plan is out.

**No server part.** `server/src/links-file.ts` looks for the ID it is given, in the square of the position it is given. Part 2 writes a line for each old ID in its old square, so the server finds it as it is. Averages come with the ID that each person saved, and the phone puts them together.

## Global Constraints

- **Open a pull request only. Merge nothing,** start no TestFlight build, and change nothing on a server.
- The saved ID, name, address and position of a place never change. No new step in `app/src/db.ts`, and no `noteChange`.
- Files without the eleventh value, and rows of any older length, work as before. A value that makes no sense is ignored.
- Suggestions stop below `0.5`, the same number as for the map.
- What the app sends stays the same: names of map squares, and for voice at most 40 names nearby. A log never says which place or square.
- Tests use made-up places. Never the simulated iPhone `booted`.
- Branch from `main`. In `app/`, before each commit: `npm run format`, `npm run typecheck`, and `npx jest --findRelatedTests FILE...` for the files changed. `src/places.ts` and `src/uk-places.ts` reach nearly every test, so for those start it as `../scripts/one-at-a-time.sh npx jest --findRelatedTests ...`. Never use that script inside itself.
- Commit with `aicommit "<instructions>" </dev/null`: the form given, no full stop at the end, no AI attribution, **do not push**. A `feat` or `fix` summary is read by people in the App Store.

## Review Focus

1. **Someone saved both entries of one place:** both stay, each with its own visits and pin. A new visit goes to the one with the exact ID. Tasks 3 and 4.
2. **Two squares side by side are from different months,** so the old row and the row that replaced it are both on the phone: only the new one shows. Task 3.
3. **A friend's score waits for yours, and their average is under the old ID:** it stays hidden when it moves to the new place. Task 4.
4. **A doubtful place said aloud:** it is still found, although it is no longer suggested. Task 2.
5. **A plan made from the map for a place saved under its old ID:** logging that visit still ticks off the plan. Task 3.

## Screens that change

Only **Credits**, by one line and one link. The place search, the maps, a place's page and "Where should I eat?" look the same and hold better places.

---

### Task 1: Ask for a version once a day

**Files:**
- Modify: `app/src/uk-places.ts` (`hour`, `currentVersion` and its comment, the comment in `prepare`)
- Test: `app/test/uk-places.test.tsx`

- [ ] **Step 1: Change the tests.** "moves to newer places an hour later, and keeps the old ones until then" becomes "… a day later …": nothing is asked at 23 hours and 59 minutes, and it asks after 24 hours and 1 minute. Add:

```ts
it("asks again at the next search after a try that failed, and only then waits a day", async () => {
  // a day later: no signal, then an answer of 500, then {"hello":"please sign in"}, then a real one
  // each savePlacesAround asks for "current"; after the real one, the next asks for nothing
});
```

- [ ] **Step 2: Run** `npx jest test/uk-places.test.tsx`. Expected: the changed one FAILS. The new one may pass already, because only a good answer is written down.
- [ ] **Step 3: Implement:** `const day = 24 * 60 * 60 * 1000;` in place of `hour`. Nothing else asks for `current`, so it still happens only when someone searches or uses a map.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit** as `refactor: ask which places are current once a day`.

### Task 2: Doubtful places are found, not suggested

**Files:**
- Modify: `app/src/uk-places.ts`, `app/src/seem-here.ts`, `app/src/ui/which-place.tsx`, `app/src/where-to-eat.ts` (only its copy of the number)
- Test: `app/test/uk-places.test.tsx`, `app/test/order-screens.test.tsx`, `app/test/voice.test.tsx`

**Interfaces:**
- Produces: `export const isShown = (row: PlaceRow) => row[6] >= 0.5`, which `ukPlacesWithin` and `where-to-eat.ts` use too
- Produces: `searchUkPlaces(text, near, limit?)` as before, but without text it leaves out what isn't shown
- Produces: `ukPlacesToSay(near: Position, limit: number): UkPlace[]`, the old suggestions with the doubtful ones, for voice only
- Produces: `ukPlacesNear(here: Position, metres: number, onlyShown = false): UkPlace[]`

- [ ] **Step 1: Write the failing tests**

```ts
it("suggests no doubtful place before anyone types, and finds it by its name", async () => {
  await search("", row("Doubtful", here, 0.4), row("Real café", north(5), 0.5));
  expect(names("")).toEqual(["Real café"]);
  expect(names("doubtful")).toEqual(["Doubtful"]);
  expect(phone.ukPlacesToSay(here, 40).map(({ name }) => name)).toContain("Doubtful");
});
it("puts shown places first among names that fit equally well, however far", async () => {
  await search("chain", row("Chain", here, 0.4, "Near"), row("Chain", north(20), 0.5, "Far"));
  expect(phone.searchUkPlaces("chain", here).map(({ address }) => address)).toEqual(["Far", "Near"]);
});
it("still puts a doubtful place with the exact name before a shown one that only has the word", async () => {
  expect(await search("anchor", row("Anchor", here, 0.4), row("The Old Anchor", here, 0.9)))
    .toEqual(["Anchor", "The Old Anchor"]);
});
it("cuts the list only after shown places have come first", ...); // limit 1 gives "Far"
```

The existing "puts a doubtful place below a certain one next door" uses `0.5`, which is shown, so it stays. For `useSeemHere`: with a doubtful place 5 metres away and a shown one 30 metres away, the guess is the shown one. With only the doubtful one, there is no guess, but its name is still in `near`. One of your own within reach is guessed whatever the files say. For voice: with a doubtful place nearby, saying its name fills it in.

- [ ] **Step 2: Run** the three test files. Expected: the new ones FAIL.
- [ ] **Step 3: Implement.** Sorting by one number can't do it, because distance counts for more than a small difference in the name. So sort as now, then let each group of equal matches keep its own spots in the list, with the shown ones first in them. `Match` is what `searchUkPlaces` gathers now, with `match` and `isShown`. Push instead of copying if a one-letter search gets slow:

```ts
/** Among names that fit equally well, the shown ones first. The groups keep the spots that they have. */
function shownFirst(sorted: Match[]) {
  const queues = new Map<number, Match[]>();
  const inOrder = [...sorted.filter((one) => one.isShown), ...sorted.filter((one) => !one.isShown)];
  for (const one of inOrder) queues.set(one.match, [...(queues.get(one.match) ?? []), one]);
  return sorted.map(({ match }) => queues.get(match)!.shift()!);
}
```

`lookAround` in `seem-here.ts` guesses from `ukPlacesNear(here, around, true)` and takes the names from `ukPlacesNear(here, around)`. `placesToSay` uses `ukPlacesToSay`.

- [ ] **Step 4: Run them again,** then the related tests. Expected: PASS.
- [ ] **Step 5: Commit** as `fix: places that may have closed come last in the search and are no longer suggested`.

### Task 3: A saved place is the one that replaced it

**Files:**
- Modify: `app/src/squares.ts` (the shared text above, and nothing else), `app/src/uk-places.ts`, `app/src/places.ts`, `app/src/seem-here.ts`, `app/src/other-town.ts`, `app/src/app/order.tsx`, `app/src/ui/{place-search,place-picker,area-picker,which-place}.tsx`
- Test: `app/test/longer-place-rows.test.tsx`, `app/test/uk-places.test.tsx`, `app/test/place-search.test.tsx`, `app/test/place-links.test.tsx`, `app/test/map.test.tsx`, `app/test/other-town.test.tsx`, `app/test/plans.test.tsx`

**Interfaces:**
- Produces in `uk-places.ts`: `replacedIn(row: PlaceRow): string[]`. It copes with anything in `row[10]`, and gives `[]` for a short row.
- Produces: `PlaceInfo` gets `replaces?: string[]`, "From a place file only, never saved: the IDs of the entries that became this place". `placeOf` sets it only when there are some.
- Produces in `places.ts`:

```ts
/** Real places are the same when their IDs are, or when one replaced the other in the public list. */
export const samePlace: (a: PlaceInfo, b: PlaceInfo) => boolean;
/** The one of these that is this place. The exact ID goes before one that was replaced. */
export function findSaved<One extends PlaceInfo>(all: One[], place: PlaceInfo): One | undefined;
```

- [ ] **Step 1: Write the failing tests.** `old` is saved under `"old-id"`, with a score of 8. The file has only `["new-id", …, null, null, ["example.com"], [["old-id", lon, lat]]]`, 20 metres away.

```ts
it("reads what a place replaced, and ignores what makes no sense there", () => {
  // undefined, null, "x", [], [["a", 1, 2]], [["a", 1, 2], 7, [8], ["b"]] give [], [], [], [], ["a"], ["a", "b"]
});
it("a longer row with replaced entries says all else as a short one does", ...); // beside the tests there
it("gives a saved place its buttons back", ...);          // placeLinks({ overtureId: "old-id", position })
it("offers it once in the search, as the saved place with its score", ...);
it("has one pin on the diary's map and on the map for changing the area", ...);
it("a visit to the new entry goes to the saved place, whose ID, name and position stay as they were", () => {
  saveVisit({ place: placeOf(newRow, here), score: 9, ... });
  expect(db.getAllSync("SELECT overture_id FROM places")).toEqual([{ overture_id: "old-id" }]);
});
it("refuses to save it as a place to try, because it is on a list already", ...);
it("with both saved, a visit to the new entry goes to the one with that ID, and both keep their pins", ...);
it("shows only the new entry when the next square is still a month older and has the old one", ...);
it("finds the saved place in another town by voice, without asking which of the two", ...);
it("ticks off a plan made from the map for the new entry once that visit is logged", ...);
it("never joins two places because both are missing an ID", ...); // samePlace by name stays as it was
```

- [ ] **Step 2: Run** those files, through the queue. Expected: the new ones FAIL.
- [ ] **Step 3: Implement.**
  - `samePlace`: the IDs are equal, or `a.replaces` has `b.overtureId`, or the other way round. Without any ID, by name as now.
  - Use `findSaved` in place of `.find((other) => samePlace(other, …))` wherever the list is the person's own: `insertVisit`, `lookAround`, and the five screens above. `insertVisit` must keep looking up `{ id }` as now.
  - `useChosenPlace`: when the saved one has another `overtureId` than the place that was picked, `place` is the saved one. So a plan, a tag and a visit all name the ID that is in the diary.
  - `rowOnPhone`: the SQL finds the square already, because the old ID is in its text. Then look for the row with that ID, and only then for one whose `replacedIn` has it.
  - `openSquares` and `allPlacesAround` leave out a row whose ID another row in the same area replaced.
  - `placesIn` in `other-town.ts` leaves out a row that replaced one of `ids`.
  - `noteOpened` and everything that is kept (`addPlace`, `onlyPlace`) already pick their fields one by one. The draft of a visit keeps the whole place, and `replaces` may stay in it: a draft that was started before still finds its place.
- [ ] **Step 4: Run them again,** then `npx jest --findRelatedTests src/places.ts src/uk-places.ts` through the queue. Expected: PASS.
- [ ] **Step 5: Commit** as `feat: a place you saved keeps its buttons, its pin and its next visit when the public list joins two entries`.

### Task 4: Old IDs in "Where should I eat?"

**Files:**
- Modify: `app/src/where-to-eat.ts`, `app/src/app/where-to-eat.tsx`, `app/src/hidden-scores.ts` (export `IsHidden`)
- Test: `app/test/where-to-eat.test.tsx`

**Interfaces:**
- Consumes: `replacedIn`, `useIsHidden`
- Produces: `replacementsIn(rows: PlaceRow[], saved: PlaceInfo[]): Map<string, string>`, from old ID to new ID, and `Asked` gets `isHidden?: IsHidden`, which the screen fills from `useIsHidden()`

**The rules:**
- Everything known about a place is gathered under its new ID: your visits, your want, list entries and averages. `savedId` and the idea's place stay yours.
- **If you saved two or more entries of one place, nothing of that place is gathered.** Each stays as it is today.
- **Others' scores are never mixed across IDs.** The scores under the new ID count. Only if nobody gave one there do those under the first old ID with a score count. Within one ID, people's scores are averaged as today, and yours always counts.
- Someone who is eating and scored it below 6 under any of the IDs still keeps it away, and has been there.

- [ ] **Step 1: Write the failing tests,** with a row `New` that replaced `uk-Old`:

```ts
it("counts a friend's average for an old ID for the place that replaced it", () => {
  const found = ideas({ rows: [replacing("New", 300, "Old")], averages: [{ personId: "ana", overtureId: "uk-Old", score: 9 }] });
  expect(found.map(({ place, score }) => [place.name, score?.value])).toEqual([["New", 9]]);
});
it("never adds up averages of different IDs", ...); // sam 8 at New and ana 10 at Old: 8, from one person
it("takes one person's average for the new ID when there are two", ...); // 7 at New, 9 at Old: 7
it("keeps the place away when someone eating disliked it under the old ID", ...); // ana eating, 3 at Old; sam 9 at New
it("shows a place of yours under its old ID once, with your name for it, your visits and savedId", ...);
it("doesn't offer it as somewhere new when you have been, or as unscored when you want to try it", ...);
it("keeps two saved entries of one place apart, as before", ...);
it("keeps a hidden score hidden when it moves to the new place", () => {
  // isHidden: (person, id) => person === "ana" && id === "uk-New"; the average is under uk-Old
  // no score, and "ana" isn't among those for whom it is new
});
it("knows the food of a place saved under an old ID, and counts it once among the kinds here", ...);
it("works with rows of seven values, and with nonsense in the eleventh", ...);
```

- [ ] **Step 2: Run** `npx jest test/where-to-eat.test.tsx`. Expected: the new ones FAIL.
- [ ] **Step 3: Implement.** Work out the map once in `findIdeas`, and use it wherever `wantKey(place)` makes a key, also in `unscored`. `averagesInFiles` finds a row by its old IDs too, and takes a score away when `isHidden` says so for any ID of that place. `filesFood` also gives an old ID its food, and `fanciesHere` counts old IDs as seen.
- [ ] **Step 4: Run it again,** with `test/where-to-eat-screen.test.tsx` and `test/longer-place-rows.test.tsx`. Expected: PASS, also "is quick with a very large diary".
- [ ] **Step 5: Commit** as `fix: scores from friends still count in “Where should I eat?” when the public list joins two entries`.

### Task 5: The credit for the hygiene register

**Files:**
- Modify: `app/src/ui/credits.tsx`
- Test: `app/test/credits.test.tsx`

- [ ] **Step 1: Write the failing test:** `/credits` shows exactly `Contains public sector information licensed under the Open Government Licence v3.0.`, and a link called `Open Government Licence 3.0, for food hygiene data` that opens `https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`. The existing test about what we changed must still pass.
- [ ] **Step 2: Run** `npx jest test/credits.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Add both to the section "Places",** the line after the one about Foursquare and the link last. No logo, and no rating. The words are those of `docs/place-data.md` on `feat/place-cleaner`.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit** as `chore: credit the food hygiene register`.

### Task 6: Documents, a simulated iPhone and the pull request

**Files:**
- Modify: `docs/adr/2026-12-23-place-files-are-published-as-whole-versions.md`, `docs/adr/2026-12-23-real-places-are-matched-by-id.md`, `docs/adr/2026-12-28-a-places-buttons-never-say-which-place.md` (its "about two hours"), `docs/place-data.md` (step 7 and the `--use` row)

- [ ] **Step 1: Write the documents.**
  - Whole versions: once a day since this change, instead of once an hour since 28 December 2026. It halves these requests, which all of Lucas's apps share. The cost: a new version, or going back from a bad one, takes about a day to reach everyone. The checks before publishing matter more for it.
  - Matched by ID: the public list may say that one entry replaced another. The phone then treats the saved one as that place, never changes its ID, and never joins two that someone saved. If the paragraph about what the cleaning job may do is there already, add to it.
  - Older versions of the app still ask once an hour, and ignore the eleventh value.
- [ ] **Step 2: Look at it on a simulated iPhone.** Nothing real has the eleventh value yet, so make a small server in the scratchpad, not in the repository. It answers `/places/current` with `{"version":"2027-01-01-0000"}`, `/places/<version>/<square>` with made-up rows for one square and `{"places":[]}` for all others, and 404 for the rest. First serve `Example Café` as `old-id` with a website. Later serve version `2027-01-02-0000`, with only `new-id`, 20 metres away, which replaced `old-id`, and one doubtful `Example Diner` at `0.4`.

```sh
xcrun simctl create "TasteDiary clean places" "iPhone 17"   # note the ID, and use only that
cd app && EXPO_PUBLIC_SERVER=http://localhost:8799 ../scripts/one-at-a-time.sh npx expo run:ios --device ID
```

  1. Set its location to the made-up square with `xcrun simctl location ID set LAT,LON`. Log a visit to `Example Café`.
  2. Switch to the second version, close the app and delete the row of `current` in `uk-places.db`, in the app's cache folder of that iPhone, instead of waiting a day.
  3. Search the area. The café shows once, with its score. Its page has the Website button. The map has one pin. Logging from the search adds a second visit to it.
  4. `Example Diner` isn't suggested or on the map, and is found by typing its name.
  5. Take Credits in dark and in light. Then delete the iPhone, stop the server and the bundler, and see that both ports are free.

- [ ] **Step 3: See an older app cope:** the last TestFlight version's code, from its tag, passes `test/longer-place-rows.test.tsx` with a row of eleven values. In a separate worktree, removed afterwards.
- [ ] **Step 4: Commit** as `docs: say why the app asks for places once a day`. Push, put the two pictures of Credits on the `screenshots` branch, and open the pull request: what changed, how to try it, and "Must be in people's hands before the first list with joined places is published". Turn on Auto-fix. **Don't merge it.**

## What can't be done tonight

- Trying it with real joined places: none are published before this release is out.
- The release itself: each TestFlight build needs Lucas's yes.
- **Left as they are, because the spec only names "Where should I eat?":** a score from friends on the page of a place to try, groups in a shared list and dishes from public lists still compare exact IDs. They lose a match when one person has the old ID and another the new one, and can suggest a place that you saved under its other ID. While the squares around a place aren't on the phone, a friend's score that waits for yours can also show under the other ID.

## Suggested words, for Lucas

Nothing here changes these pages. `docs/privacy-promises.md` stays right with this plan: the app sends the same things, less often.

**The page about the bot** (`server/src/bot-page.ts`). It must change before the website check looks for closed places, which is part 4:

- "What it does", at the end: "It also looks for a sentence saying that the place has closed for good, so that we can take it off our map."
- "What we keep", after the first sentence: "If your website says that the place has closed for good, we keep that too."
- If a failed website is tried again within days: "Usually once a month, and again a few days later if it didn’t open, it opens the page we have for each place, …"

**The privacy page** (`server/src/privacy-page.ts`). It must change before Sweden, not before this. In both places, "an area about 3 km across" becomes "an area about 2 km across or more".
