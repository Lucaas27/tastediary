# Place Publisher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `place-data/` can build, check and publish the phones' files from clean lists, one country at a time, while the monthly job goes on exactly as today.

**Architecture:** `--lists FOLDER` starts a second way through `publish.ts`. It reads each country's list as a stranger's file, puts our corrections on it, builds and checks that country alone, falls back to its last published list if something is wrong, and hands one build to today's `release`. Lists come through an `Inbox` interface, which is a folder for now. Without the new options nothing new runs.

**Tech Stack:** Node 24 running TypeScript directly, `node:zlib`, `node:test`, oxfmt, oxlint. No new package.

**Spec:** `docs/superpowers/specs/2026-12-29-clean-places-design.md`, mainly "The clean list", "Double entries", "Publishing, and noticing when nothing comes" and "Checks before phones get anything". This is part 2 of its step 1. Part 3 is `2026-12-31-app-clean-places.md`.

## Shared interface (the same words are in part 3)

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
| `place-data/src/credits.ts` | This plan |
| `app/src/ui/credits.tsx` and its test | Part 3 |
| `docs/place-data.md` | This plan: a new section, "Links for the server" and the options. Part 3: step 7 and the time in the `--use` row |
| ADR about whole versions, ADR about matching by ID | Part 3. This plan writes a new ADR |

**Order:** the two pull requests can be reviewed and merged in either order. **Publishing can't:** the first list with joined places waits until the app release with part 3 is out.

## Global Constraints

- **Open a pull request only. Merge nothing.** No write to any bucket, no publishing, no workflow start, no change to `current.json`, no new key, no new repository variable.
- Merging must change nothing about the live monthly job: without a new option, `publish.ts` makes the same bytes and the same bucket calls as before.
- Only format number `1`. Unknown extra fields are ignored, because fields may be added. A list with one wrong line is refused whole.
- Search only is `0.4`. Shown is at least `0.5`.
- A list made more than 7 days ago, or missing, is a problem in that country.
- `place-data/` imports no code from `place-cleaner/`. It reads two of its data files: `corrections.json` and `test/well-known.json`.
- Tests use made-up places and never the network or a real bucket. The repository is public: no real home's ID, no key, nothing from `out/`.
- Text in a list is data: never in a path, a command, or a log at any length. An error names a line number and a field, never its text.
- Branch from `feat/place-cleaner`, or from `main` once that is merged. The corrections file is only there.
- Before each commit, in `place-data/`: `npm run format`, `npx tsc`, and `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test test/FILE.test.ts`. A whole suite only as `../scripts/one-at-a-time.sh npm test`.
- Commit with `aicommit "<instructions>" </dev/null`: the form given, no full stop at the end, no AI attribution, **do not push**. Scope `place-data` never raises the app's version.

## Review Focus

1. **The new list is bad and there is no earlier copy** (the first month): nothing is published and phones keep the old version. Task 4.
2. **An owner asks to be taken away under an ID that was replaced since:** the place that replaced it goes, also from `links`, and also when it goes out with last month's list. Tasks 2 and 4.
3. **The old entry was just over the edge of a square,** where no place is left: its line is still in `links`, under the old square. Task 3.
4. **The VPS was taken over and swaps websites a few at a time or all at once:** all at once stops, and `--accept-drop` alone doesn't let it through. Task 4.
5. **The same list is offered twice, or the run dies after the copy is saved:** the second run is harmless, and phones never see half a version. Task 4.

## Files

| File in `place-data/` | What it does |
|---|---|
| `src/countries.ts` (new) | The table of countries that may be published: the UK only |
| `src/clean-list.ts` (new) | Reads one list and its description strictly |
| `src/corrections.ts` (new) | Our corrections by hand, on a clean list |
| `src/place.ts`, `src/build.ts`, `src/credits.ts` | A row from a clean place, a build from rows, the register's credit |
| `src/links-file.ts` | Old IDs in `links`, and in its check |
| `src/problems.ts` | Today's checks for any country |
| `src/list-problems.ts` (new) | What changed since the last list |
| `src/inbox.ts` (new) | `Inbox`, the folder one, and the copies in the `places` bucket |
| `src/publish-lists.ts` (new) | The whole new way, given an inbox and a bucket |
| `src/publish.ts` | Only new options, and one branch to the file above |
| `src/compare-builds.ts` (new) | Compares two dry runs |

---

### Task 1: Read a list as if a stranger wrote it

**Files:**
- Create: `place-data/src/countries.ts`, `src/clean-list.ts`, `test/clean-list.test.ts`
- Modify: `place-data/test/fixtures.ts`

**Interfaces:**
- Produces: `type PublishedCountry = { code: string; name: string; box: { west: number; east: number; south: number; north: number }; towns: Record<string, Position>; fewest: number; expected: string; hasRegister: boolean }` and `countries: Record<string, PublishedCountry>`. `GB` has the name `"the UK"`, `uk` and `towns` from `uk.ts`, `300_000`, `"about 390,000"` and `true`.
- Produces:

```ts
export type Old = Position & { id: string };
export type CleanPlace = Position & {
  id: string; name: string; kind: string; food?: Food; address: string;
  website?: string; menu?: string; instagram?: string;
  answer: "shown" | "search"; reason: string; sure: number; replaces: Old[];
};
export type CleanList = { country: string; release: string; made: string; commit: string; places: CleanPlace[] };
/** Throws with what is wrong. `text` is the list, already opened. */
export function readCleanList(text: string, about: string, country: PublishedCountry): CleanList;
/** A problem in words, or undefined. */
export function tooOld(made: string, now: Date): string | undefined;
```

- Produces in `fixtures.ts`: `clean(changes?: Partial<CleanPlace>): CleanPlace` (a shown café in Manchester, with a new real-looking UUID each time), and `listFile(places: CleanPlace[], changes?: object): { text: string; about: string }`, which counts for itself, leaves out an empty `replaces`, and is made on `2026-12-28T04:00:00.000Z`.

- [ ] **Step 1: Write the failing tests**

```ts
test("reads a sound list, and leaves out fields it doesn't know", () => {
  const one = clean({ replaces: [{ id: anotherId, longitude: -2.2375, latitude: 53.481 }] });
  const { text, about } = listFile([one, clean({ answer: "search", reason: "maybe-closed", sure: 0.4 })]);
  const later = text.replace('{"id"', '{"later":1,"id"');
  assert.deepEqual(readCleanList(later, about, countries.GB!).places[0], one);
});
for (const [what, change] of Object.entries(wrong)) test(`refuses a list with ${what}`, () => assert.throws(...));
test("an error says which line and field, and never what was in it", ...); // "Line 1: website"
test("a list is too old after seven days, and one from tomorrow is wrong too", () => {
  assert.equal(tooOld("2026-12-28T04:00:00.000Z", new Date("2027-01-04T03:00:00Z")), undefined);
  assert.match(tooOld("2026-12-28T04:00:00.000Z", new Date("2027-01-04T05:00:00Z"))!, /more than seven days/);
  assert.match(tooOld("2026-12-30T04:00:00.000Z", new Date("2026-12-28T04:00:00Z"))!, /in the future/);
});
```

`wrong` has one entry for each: format 2; format `"1"`; another country; a release that isn't like `2026-12-16.0`; `made` that isn't a date; `places` that isn't the number of lines; `answers.shown` or `answers.search` that differs from the lines; a line that isn't JSON; a line that is an array; an ID that isn't a lower-case UUID; an ID twice; an empty name, a name over 500 letters, a name with a control character; an unknown kind; an unknown food, also `"constructor"`; a position outside the box or a text; a `javascript:` website; a website with a password; a website on `facebook.com`; an Instagram page that `instagramPage` would write otherwise; the answer `removed`; an unknown reason; shown with 0.49; search with 0.5; `sure` above 1; an old ID that is a place; an old ID twice; an old entry more than 1 km from its place.

- [ ] **Step 2: Run** `test/clean-list.test.ts`. Expected: FAIL, the module isn't there.
- [ ] **Step 3: Implement.** `kinds` from `place.ts`, `foods` from `squares.ts` with `Object.hasOwn`, `webAddress` and `instagramPage` from `links.ts`: a link must come out as it went in. The 17 reasons are those of `Reason` in `place-cleaner/src/types.ts`, written out here. 1 km is generous beside the 100 m of joining, and stays within the squares that a phone looks through.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-data): read clean lists as if a stranger wrote them`.

### Task 2: Corrections by hand, at once

**Files:**
- Create: `place-data/src/corrections.ts`, `test/corrections.test.ts`

**Interfaces:**
- Consumes: `CleanPlace`
- Produces: `type Correction = { answer?: "shown" | "search" | "removed"; name?: string; website?: string | null; menu?: string | null; why: string }`, `readCorrections(text: string): Map<string, Correction>`, which throws at anything unknown, and `applyCorrections(places: CleanPlace[], corrections: Map<string, Correction>): { places: CleanPlace[]; unused: number }`

- [ ] **Step 1: Write the failing tests.** Same file, same meaning as `place-cleaner/src/corrections.ts`, so take the cases of its test:

```ts
test("removed on a replaced ID removes the place that replaced it", () => {
  const place = clean({ replaces: [old] });
  assert.deepEqual(applyCorrections([place], corrections({ [old.id]: { answer: "removed", why: "asked" } })).places, []);
});
test("what we say of the place's own ID goes first", ...); // own "shown", old "removed": it stays
test("shown is at least 0.5, search only is 0.4, and both get the reason by-hand", ...);
test("a name or website given for an old ID counts for the new place, and null takes a link away", ...);
test("a correction of a place that isn't in the list changes nothing and is counted", ...);
test("refuses an unknown field or answer, a wrong ID, an ID twice, a missing why, and a website that isn't one", ...);
test("the real file can be read", ...); // place-cleaner/corrections.json
```

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** both functions, in code of its own. `shown` for a place that the cleaner removed can't work here, because the list doesn't have it: that is what `unused` tells. It waits for the next list.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-data): put corrections by hand on a clean list at once`.

### Task 3: From clean places to today's files

**Files:**
- Modify: `app/src/squares.ts` (the shared text above, and nothing else), `place-data/src/place.ts`, `src/build.ts`, `src/links-file.ts`, `src/credits.ts`, `src/problems.ts`
- Test: `test/place.test.ts`, `test/links-file.test.ts`, `test/problems.test.ts`, new `test/clean-build.test.ts`

**Interfaces:**
- Consumes: `CleanPlace`, `PublishedCountry`
- Produces in `place.ts`: `cleanRow(place: CleanPlace, links: Links): PlaceRow`
- Produces in `links.ts`: `cleanLinks(place: CleanPlace, wishes = ownersWishes): Links`. It goes through `linksOf`, so an owner's wish still counts. The menu is the wish's, else the list's, else `chainMenu(website)`; none without a website.
- Produces in `build.ts`: `buildRows(rows: PlaceRow[], release: string, options?: { now?: Date; credits?: Credits; countries?: Version["countries"] }): Build`. `build` keeps its signature and calls it. `Version` gets `countries?: Record<string, { list: string; release: string; made: string; places: number }>`, where `list` is the version that this list first went out with.
- Produces in `credits.ts`: `type Credits = { text: string; changes: string; sources: string; licences: string[]; foursquareNotice: string }` and `creditsFor(countries: PublishedCountry[]): Credits`. `credits` itself stays as it is.
- Produces: `problems(build, current?, acceptDrop?, isChecked?, country = countries.GB!)`. Its messages for the UK stay letter for letter.

- [ ] **Step 1: Write the failing tests**

```ts
test("a joined place has its old entries last, longitude first, with null for what is missing", () => {
  const row = cleanRow(clean({ replaces: [{ id: oldId, longitude: -2.2374444, latitude: 53.4809999 }] }), {});
  assert.deepEqual(row.slice(7), [null, null, null, [[oldId, -2.23744, 53.481]]]);
});
test("a place without anything extra has seven values", ...); // length 7
test("search only is 0.4, and shown is what the list says, to two places", ...);
test("a clean sweet shop is a Bakery with its exact kind, as from Overture", ...); // equals toRow of the same place
test("links also has each old ID, in the square where it was", () => {
  // The old entry is alone in the square to the west, the new one has the website.
  const { rows, links } = buildRows([cleanRow(joined, website)], "r");
  assert.equal(rows.size, 1);
  assert.equal(links.index.length, 24); // two squares and the end
  assert.ok(links.lines.toString().includes(`${oldId}["example.com"]`));
  assert.ok(sameLinks(links, rows));
});
test("its check notices an old ID that is missing, too many, in another square or with other links", ...);
test("a joined place without links has no lines at all", ...);
test("a menu on the site itself is still right for the old ID", ...); // "/menu" stays beside its website
test("the register is credited only in files made from a list of a country that has one", () => {
  const words = "Contains public sector information licensed under the Open Government Licence v3.0.";
  assert.ok(creditsFor([countries.GB!]).text.endsWith(words));
  assert.ok(!credits.text.includes("public sector"));
});
```

- [ ] **Step 2: Before changing the code, save what today's way makes.** In `clean-build.test.ts`, build five made-up places that use every kind of extra, at a fixed `now`, and write the SHA-256 of each file once opened, `links`, `links-index` and `about` into the test. Not of the compressed bytes, which can differ between a Mac and Linux. Run it. Expected: this one PASSES, the others FAIL.
- [ ] **Step 3: Implement.** `toRow` and `cleanRow` share one small function that puts the row together. `linksFile` works out its squares from the rows and, for each `row[10]` of a row with links, from `squareAt` of the old position. `sameLinks` works out by itself what should be there: don't let both call one function, or the check proves nothing. `buildRows` counts links with `readLinks(row[9])`. The licence's address goes to `licences`: `https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`.
- [ ] **Step 4: Run** the four test files. Expected: PASS, the saved hashes and all older tests unchanged. Then `npx jest --findRelatedTests src/squares.ts` and `npm run typecheck` in `app/`, through `scripts/one-at-a-time.sh`. Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-data): build place files from clean places, with the entries they replaced`.

### Task 4: Choose, check and publish each country

**Files:**
- Create: `place-data/src/inbox.ts`, `src/list-problems.ts`, `src/publish-lists.ts`, `test/list-problems.test.ts`, `test/publish-lists.test.ts`
- Modify: `place-data/test/fixtures.ts` (move `fakeBucket` there from `release.test.ts`), `test/release.test.ts`

**Interfaces:**
- Consumes: everything above, `release`, `currentVersion` and `Bucket` as they are
- Produces in `inbox.ts`:

```ts
export type Inbox = { read(country: string): Promise<{ list: Buffer; about: string } | undefined> };
/** FOLDER/GB/list.ndjson.gz and FOLDER/GB/about.json, as `place-cleaner/out` has them. */
export const folderInbox: (folder: string) => Inbox;
export const openList: (list: Buffer) => string; // refuses more than 400 MB opened
/** `lists/GB/VERSION.ndjson` (stored compressed) and `lists/GB/VERSION.about.json`. Reads back both hashes. */
export function keepCopy(bucket: Bucket, country: string, version: string, file: { list: Buffer; about: string }): Promise<void>;
export function readCopy(bucket: Bucket, country: PublishedCountry, version: string): Promise<CleanList>;
```

- Produces in `list-problems.ts`: `listProblems(list: CleanPlace[], before: CleanPlace[] | undefined, wellKnown: string[], accept: { drop: boolean; changes: boolean }): string[]`
- Produces in `publish-lists.ts`:

```ts
export type Wanted = {
  inbox?: Inbox; bucket?: Bucket; countries: PublishedCountry[]; corrections: string; wellKnown: Record<string, string[]>;
  /** What phones have now. */
  current?: Version;
  /** Only this country takes a new list. That the others don't isn't a problem. */
  only?: string;
  /** Everyone's last list again, with the corrections as they are now. */
  sameLists: boolean;
  again: boolean; accept: { drop: boolean; changes: boolean }; now: Date; log: (line: string) => void;
};
/** `built` is there in a dry run too. `held` names each country whose new list didn't go out, and why. */
export function publishLists(wanted: Wanted): Promise<{ built?: Build; published: boolean; held: string[] }>;
```

- [ ] **Step 1: Write the failing tests for `listProblems`,** each just under and just over its limit, on made-up lists of 1,000:

| What | Limit | Skipped by |
|---|---|---|
| Shown places of last time that are gone. One in `replaces` isn't gone | more than 3% | `drop` |
| Places in both that went between shown and search | more than 5% | `drop` |
| Old IDs that weren't in `replaces` last time, of all places | more than 1% | `drop` |
| Names that differ, of the places in both | more than 5% | `changes` |
| Places in both whose website, menu or Instagram leads to another site than before, or to one where there was none, of those with a link now | more than 5% | `changes` |
| A well-known place that is neither a place nor in `replaces` | any | never |
| No list before this one | always: "This is the first clean list of the UK" | `drop` |

A site is `siteOf(address)`. For Instagram it is the page. A link that only went away isn't counted: today's check of a fall by a fifth does that. Every check compares lists **before** corrections, so that ours never count, and the caller leaves out of `wellKnown` the places that we removed by hand.

- [ ] **Step 2: Write the failing tests for `publishLists`,** with `fakeBucket()`, a made-up inbox, two made-up countries with a low `fewest`, and all kinds and foods:

```ts
test("publishes a good list and keeps a copy before phones are switched", ...); // copy written before "current.json", which is last
test("a country with a bad, old or missing list goes out with its copy, and is named", ...);
test("two countries with bad lists: nothing is written at all", ...);
test("the first list without --accept-drop, or a bad one without a copy: nothing is written", ...);
test("a removal by hand reaches phones with sameLists, also from links, and also under an old ID", ...);
test("sameLists keeps `list` on the version that first had it, and saves no second copy", ...);
test("only: the other country uses its copy, and held is empty", ...);
test("a list with the same `made` as the one that is live is already live, unless again", ...); // success, nothing written
test("swapped websites stop with accept.drop, and pass only with accept.changes", ...);
test("an ID in two countries stops everything", ...);
test("a copy that doesn't arrive intact stops before the version is written", ...);
test("a broken corrections file stops everything", ...);
test("without a bucket it builds, compares with nothing, says so, and writes nothing", ...);
```

- [ ] **Step 3: Run both.** Expected: FAIL.
- [ ] **Step 4: Implement `publishLists`** in this order:
  1. Read the corrections. For each country, take the new list, unless `sameLists` or `only` says otherwise. First its age, then whether it is already live, then `readCleanList`, `listProblems` against the copy that `current.countries` names, and `problems` on that country built alone, with corrections. `current` for `problems` is the description built from the copy. For the UK's first list it is the live version's, which came from the old way.
  2. Anything wrong: that country takes its copy, and `held` gets `"GB: <the first problem, and how many more>"`. The copy, with corrections, must pass `problems` without a comparison. No copy: throw.
  3. No country with a new list, and neither `sameLists` nor `again`: publish nothing.
  4. Build all rows together with `creditsFor` and `countries`. Check sizes, IDs that appear twice, also across `row[0]` and `row[10]`, and `sameLinks`.
  5. With a bucket: `keepCopy` for each new list, then `release`. The version's `release` is the newest of its lists.

- [ ] **Step 5: Run both, and `test/release.test.ts`.** Expected: PASS.
- [ ] **Step 6: Commit** as `feat(place-data): publish each country from its clean list, or its last good one`.

### Task 5: The command and the workflow, switched off

**Files:**
- Modify: `place-data/src/publish.ts`, `place-data/package.json`, `.github/workflows/places.yml`
- Create: `place-data/src/compare-builds.ts`, `place-data/test/compare-builds.test.ts`

**Interfaces:**
- Consumes: `publishLists`, `folderInbox`
- Produces: options `--lists FOLDER`, `--same-lists`, `--only GB`, `--accept-changes`, and `--out FOLDER` for a dry run, which is `out/` when left out
- Produces: `npm run compare-builds -- OLD NEW`, and `compareRows(before: PlaceRow[], after: PlaceRow[]): { gone: string[]; added: string[]; changed: Record<string, string[]>; chainMenus: number }`

- [ ] **Step 1: Write the failing test for `compareRows`:** a place only in one, a changed name, kind, food, address, position, score, website, and a menu that only comes from `chainMenu`, which counts in `chainMenus` and not in `changed`. The same rows in another order are no difference. Implement it. It reads the `.json.gz` files of two folders, prints counts with five IDs each, and ends with 1 if anything but `chainMenus` isn't zero. Run it. Expected: PASS.
- [ ] **Step 2: Add the options to `publish.ts`.** One branch right after `--use`: with `--lists` or `--same-lists`, call `publishLists`, write the dry run's files as today, and, if `held` isn't empty, throw after everything else is done, as `unchecked` does. Refuse `--lists` with `--websites`, `--same-lists` with `--lists` or `--dry-run`, and `--only` for an unknown country. If `GITHUB_OUTPUT` is set, append `held=GB` with country codes only. The code below that branch doesn't change, apart from `out`.
- [ ] **Step 3: Change `places.yml`,** all of it off until someone sets the repository variable `CLEAN_LISTS` to `yes`. **Nobody sets it now.**
  - Job `websites`: add `&& vars.CLEAN_LISTS != 'yes' && !inputs.same_lists` to its `if`.
  - Step `publish`: add to `env` `LISTS` (`--lists=<runner.temp>/lists` if the variable is `yes` and `same_lists` isn't ticked, else empty), `SAME_LISTS`, `ACCEPT_CHANGES` and `ONLY`, and to `run` `$LISTS $SAME_LISTS $ACCEPT_CHANGES ${ONLY:+--only "$ONLY"}`. Pass inputs through `env` only, as `USE` is.
  - New inputs, all off or empty: `same_lists`, `accept_changes`, `only`.
  - Job `publish`: `outputs: held`. The issue gets one more line, `Kept its last list: GB`, only when it isn't empty.
  - No step that fetches the lists. Part 4 adds it with the inbox and its key. If the variable were set before that, every list would be missing, so nothing would be published and an issue would open.
- [ ] **Step 4: Prove that the old way is the same.** With every new value empty, the shell line must give the arguments of before: run the old and the new line with `npm run publish-places --` replaced by `printf '[%s]\n'`, for a scheduled run and for `use`. Expected: the same output. `git diff main -- place-data/src/{overture,websites,check-websites,release,bucket}.ts` is empty.
- [ ] **Step 5: Commit** as `feat(place-data): take clean lists with an option that is off`.

### Task 6: The comparison, the documents and the pull request

**Files:**
- Create: `docs/adr/2026-12-31-place-files-come-from-clean-lists.md`
- Modify: `docs/place-data.md`, `docs/runbook.md`, `docs/outside-services.md`, `CLAUDE.md` (one line under Commands)

- [ ] **Step 1: Compare both ways on the VPS,** where the list is. First see that no other run is on there. Neither side gets `--websites`, so both have websites as Overture has them. A list made before today's Overture release needs a new `--rules today` run first. No key is there, and a dry run writes to no bucket.

```sh
scripts/on-vps.sh npm --prefix place-cleaner run clean -- GB --rules today
scripts/on-vps.sh bash -c 'mkdir -p place-data/out/lists/GB && cp place-cleaner/out/GB/today/{list.ndjson.gz,about.json} place-data/out/lists/GB/ \
  && cd place-data && npm ci && npm run publish-places -- --dry-run --out out/old \
  && npm run publish-places -- --dry-run --accept-drop --lists out/lists --out out/new \
  && npm run compare-builds -- out/old out/new'
```

Expected: `gone`, `added` and every `changed` are 0. `chainMenus` isn't, because the old way finds menus only with `--websites`. Explain or mend anything else before going on. Then the same with the real clean list, without comparing: note its problems, places and size. Delete `place-data/out` there afterwards.

- [ ] **Step 2: Write the documents.**
  - `place-data.md`: a section "From clean lists" (off for now, the options, what a problem in one country does, copies in `lists/`, what the eleventh value holds), and in "Links for the server" that old IDs are there too.
  - `runbook.md`: "Take a place away at once": change `corrections.json` in a pull request, then run **UK places** with `same_lists`. Until the first clean list is out there is no copy, so use `owners-wishes.ts` as before. Also how to go back with `use`, and to switch `CLEAN_LISTS` off.
  - `outside-services.md`: the hygiene register as a source: who runs it, its licence, and that without it the cleaning goes on and nothing counts as gone.
  - The ADR: a stranger's file, one country at a time, copies where the VPS can't reach, what stops it, and what was rejected (trusting the VPS, holding back all countries for one).
- [ ] **Step 3: Whole check, once:** `scripts/one-at-a-time.sh npm --prefix place-data run check`. Expected: PASS.
- [ ] **Step 4: Commit** as `docs(place-data): say how clean lists become place files`. Push the branch and open the pull request, starting with "Changes nothing about the monthly job until `CLEAN_LISTS` is set" and the comparison's numbers. Turn on Auto-fix. **Don't merge it.**

## What can't be done tonight

- Reading `places-inbox`, and the issue that says that the VPS is off: they need the bucket, its key and the variable (part 4).
- The checks against last month with real data: there is no copy until the first list is out.
- The first clean version: it needs Lucas's yes, and the app release for lists with joined places.
- If `place-cleaner/test/well-known.json` isn't there yet, the new way treats the UK's list as a problem and says why. It should be a JSON array of IDs. Tests bring their own.
- A name on 5% or a new website on 5% may turn out too strict in an ordinary month. Nobody can know before two real lists exist. `--accept-changes` is the way through.
- `credits.changes` still says what the old way does. Before the first clean list, it should also say that places listed twice were joined and closed ones left out. The app's words must change with it, because a test compares them, so that is a small pull request of its own.
