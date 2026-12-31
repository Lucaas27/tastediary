# Place Cleaner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command on Lucas's VPS turns Overture's newest release into a clean list of UK places, with a reason for every place that is shown, search only or removed.

**Architecture:** A new npm project, `place-cleaner/`, with six stages: collect, tidy, evidence, join, decide, hand over. Each stage is a pure function between two saved files, so a run can stop and go on. A small SQLite file remembers each place from one release to the next. It runs in a container on the VPS, never on Lucas's Mac. Nothing here touches Cloudflare or the app.

**Tech Stack:** Node 24 running TypeScript directly, `@duckdb/node-api` to read Overture, `node:sqlite` for the memory, `htmlparser2` for the register's XML, `node:test`, oxfmt, oxlint.

**Spec:** `docs/superpowers/specs/2026-12-29-clean-places-design.md`

## Where this plan sits

Step 1 of the spec is four parts. Each gets its own plan, written when the one before it is done:

1. **This plan:** the cleaning itself, started by hand on the VPS.
2. **The publisher:** `place-data/` reads clean lists and builds today's files from them, one country at a time. It writes `replaces` and 0.4 for search only.
3. **The app and server:** asking for a version once a day, `replaces`, and no search-only places among suggestions.
4. **The rest of the VPS:** the website check in its container, the tunnel with Cloudflare Access, `places-inbox`, and Dagster's monthly schedule. Dagster itself comes in task 11 here. It needs Lucas's yes before anything changes there.

Nothing reaches a phone until part 2, so this one is safe to merge alone. If part 4 is late, parts 1 and 2 are enough to send Sweden out by hand.

## Global Constraints

- `place-cleaner/` never imports from `app/`, `server/` or `place-data/`.
- Removing needs proof. Without it a doubtful place is `search`. The one exception is a possible home kitchen.
- Search only is written as `sure: 0.4`. Shown is at least `0.5`. Good evidence lifts shown to at least `0.9`.
- Double entries are at most 100 m apart and share something hard.
- A worse answer needs the same evidence in two of Overture's releases, unless the proof is `overture-closed`, `website-closed` or `by-hand`.
- Overture's categories, the register and websites are written by strangers: never put their text in SQL, a path or a command.
- Tests use made-up places only. No test reads the network.
- The repository is public: no key, and never who asked for a correction.
- Only small, checked samples are committed. Everything a run makes goes to `place-cleaner/out/`, which git ignores.
- Commit with `aicommit "<instructions>" </dev/null`, form `type(place-cleaner): summary`, no full stop, no AI attribution, "do not push".
- Work on a branch from `main`, in a worktree.
- **Nothing runs on Lucas's Mac:** no install, test, build, download or full run. Files are written there and sent to the VPS. Every command in this plan runs through `scripts/on-vps.sh` (task 0), and GitHub runs the full checks on the pull request. Only git, `aicommit`, `gh` and `ssh` run on the Mac.
- On the VPS, touch only `/data/places` and the user `places`. Never read or change Lucas's other files, programs or containers. It gets no key in this plan.

## Review Focus

1. **Two different places with one name, side by side** (two Costas in a station): both stay in the list, and nobody's visits can end up at the wrong one. Task 5.
2. **A run cut off while it writes a file:** the next run doesn't take half a file for a whole one. Task 2.
3. **The register is down, or one council's file is missing:** nobody there counts as "lost from the register". Task 4.
4. **The same release cleaned twice in a day:** it doesn't count as two months of evidence. Task 7.
5. **A name in another alphabet, or one that is only an emoji:** it isn't joined to others whose name also comes out empty. Task 3.

## Files

| File in `place-cleaner/` | What it does |
|---|---|
| `src/types.ts` | The types below, and nothing else |
| `src/countries.ts` | The table of countries. The UK only, for now |
| `src/stages.ts` | Runs a stage, or uses its saved result |
| `src/collect.ts` | Reads Overture |
| `src/kinds.ts` | Kinds and foods from categories, moved from `place-data/src/place.ts` |
| `src/tidy.ts` | Names, addresses, links, phone numbers |
| `src/names.ts` | Compares names, streets and distances |
| `src/register.ts` | Downloads, reads and matches the hygiene register |
| `src/evidence.ts` | Everything we know about one place, in one object |
| `src/join.ts` | Double entries |
| `src/decide.ts` | The answer and its reason |
| `src/words.ts` | Lists of words for each language |
| `src/memory.ts` | What we knew last time |
| `src/corrections.ts`, `corrections.json` | Corrections by hand |
| `src/clean-list.ts` | Writes and checks the clean list |
| `src/clean.ts` | The command |
| `src/sample.ts` | Random places to look up by hand |

`place-data/` keeps its own copies until part 2 no longer needs them.

## Shared types (`src/types.ts`)

```ts
export type Position = { longitude: number; latitude: number };

/** As Overture has it. */
export type Found = Position & {
  id: string; name: string; categories: string[];
  street: string | null; town: string | null; postcode: string | null;
  confidence: number;
  status: "open" | "permanently_closed" | "temporarily_closed" | null;
  websites: string[]; socials: string[]; phones: string[];
  /** Different datasets, without "Overture" itself. */
  sources: string[];
};

export type Tidied = Position & {
  id: string; name: string; kind: string; food?: string; address: string;
  street: string; postcode: string; categories: string[]; confidence: number;
  status: Found["status"]; sources: number;
  website?: string; instagram?: string; hasSocial: boolean; phone?: string;
};

export type Evidence = {
  /** "unread" when that council's file, or the whole register, is missing this time. */
  register: "public" | "home" | "lost" | "never" | "unread";
  /** Another business in the register has this door now, and Overture lists it too. */
  isReplacedAtDoor: boolean;
  website: "works" | "dead" | "refused" | "unknown" | "none";
  saysClosed: boolean;
  saysShop: boolean;
  /** It names the place or its postcode. */
  isAboutPlace: boolean;
  menu?: string;
  /** Overture's releases in a row without it. 0 when it is there. */
  missing: number;
  /** At least five places in the country have this name. */
  isChain: boolean;
};

export type Answer = "shown" | "search" | "removed";
export type Reason =
  | "fine" | "good-evidence"
  | "overture-closed" | "website-closed" | "left-register" | "replaced-at-door"
  | "closed-for-now" | "maybe-closed" | "one-weak-source" | "low-score" | "gone-from-overture"
  | "not-food" | "maybe-not-food" | "maybe-home" | "double" | "maybe-double" | "by-hand";
export type Decision = { answer: Answer; reason: Reason; sure: number };
export type Old = Position & { id: string };
export type Cleaned = Tidied & Decision & { menu?: string; replaces: Old[] };
```

---

### Task 0: A place to work on the VPS

**Lucas said yes to this on 29 December 2026,** for the user, the folder and one container, without seeing the script first. It is the only task that uses `sudo` there. Anything more needs a new yes.

**Files:**
- Create: `scripts/on-vps.sh`, `place-cleaner/vps/set-up.sh`, `place-cleaner/vps/Dockerfile`

**Interfaces:**
- Produces: `scripts/on-vps.sh COMMAND...`, which sends the working copy of the branch to `/data/places/work` and runs the command there in the container. It sends only files that git knows or would add, so no ignored file or secret goes along. `out/` stays on the VPS from one run to the next.

- [ ] **Step 1: Write `set-up.sh`.** It makes a user `places` without a login, a password or `sudo`, and the folder `/data/places`, which only that user can read. It builds an image from `Dockerfile` (Node of `.nvmrc`, for ARM). Running it twice changes nothing more. `set-up.sh --remove` takes the user, folder and image away.
- [ ] **Step 2: Limits for the container:** 5 GB of memory, 1.5 processors, as the user `places`, without Docker's socket or extra rights, and with only `/data/places` inside. Docker's own files are on the main disk, which has 8.5 GB free, so the image must stay below 1 GB. Stop if less than 5 GB would be left.
- [ ] **Step 3: Have a fresh reviewer read the script,** then run it.
- [ ] **Step 4: Try it.** `scripts/on-vps.sh node --version` prints the version in `.nvmrc`. From inside, Lucas's home folder can't be read. Lucas's other containers still run.
- [ ] **Step 5: Commit** as `build(place-cleaner): ...`.

### Task 1: The project, and reading the UK

**Files:**
- Create: `place-cleaner/` with `package.json`, `package-lock.json`, `tsconfig.json`, `.gitignore`, `.npmrc`, `.oxfmtrc.json`, `.oxlintrc.json` (as in `place-data/`), `src/types.ts`, `src/countries.ts`, `src/collect.ts`, `test/fixtures.ts`, `test/collect.test.ts`, `test/apart.test.ts`
- Modify: `package.json` (`setup`), `scripts/check.sh`, `.github/workflows/check.yml` (a `place-cleaner` job like `place-data`'s, and in the last job's `needs`), `.github/dependabot.yml`, `.github/workflows/security-updates.yml` (the pattern of files), `release/src/version.js:5` and its test, `CLAUDE.md`

**Interfaces:**
- Produces: `type Country = { code: "GB"; name: string; box: { west: number; east: number; south: number; north: number }; fewest: number; language: "en"; hasRegister: boolean; addsTakeaways: boolean }`, `countries: Record<string, Country>`
- Produces: `latestRelease(): Promise<string>`, `queryFor(country: Country, release: string, source?: string): string`, `collect(country: Country, release: string, known: Set<string>, source?: string): Promise<Found[]>`. `source` is what `read_parquet` opens, so that a test can give a local file.
- Produces: in `test/fixtures.ts`, `found(changes?: Partial<Found>): Found`, `tidied(changes?: Partial<Tidied>): Tidied`, `evidence(changes?: Partial<Evidence>): Evidence`. Their defaults are a fine café: score 0.9, two sources, website works and is about it, register `"public"`.

- [ ] **Step 1: Set up the project.** `package.json` is named `tastediary-place-cleaner`, with the scripts `format`, `test` and `check` as in `place-data/`. Dependencies: `@duckdb/node-api`, `htmlparser2`, at the versions `place-data/` has. `.gitignore` has `node_modules` and `out`.
- [ ] **Step 2: Write the failing tests.** `apart.test.ts` reads every file in `src/` and fails on an import that contains `../../`. `collect.test.ts` writes a small Parquet file with DuckDB into a temporary folder and reads it back:

```ts
test("takes food and drink with a score of at least 0.5", async () => {
  assert.deepEqual(await ids([{ id: "a", score: 0.5 }, { id: "b", score: 0.49 }]), ["a"]);
});
test("takes a place we knew, whatever its score and although it closed", async () => {
  const rows = [{ id: "a", score: 0.2 }, { id: "b", score: 0.9, status: "permanently_closed" }];
  assert.deepEqual(await ids(rows, new Set(["a", "b"])), ["a", "b"]);
});
test("leaves out other countries, other categories and places without a name", async () => {
  assert.deepEqual(await ids([{ id: "a", country: "FR" }, { id: "b", category: "shopping" }, { id: "c", name: " " }]), []);
});
test("refuses a release that isn't one", () => {
  assert.throws(() => queryFor(countries.GB!, "2026-12-16.0'; DROP"));
});
```

- [ ] **Step 3: Run them.** `cd place-cleaner && npm test`. Expected: FAIL, `collect.ts` is missing.
- [ ] **Step 4: Implement.** Start from `place-data/src/overture.ts`. Add `phones`, `operating_status AS status`, and the distinct `dataset` names in `sources` without `Overture`. A place that Overture marks as closed for good is read too, so that it gets an answer and a reason. Known IDs go in through a DuckDB table and a join, never as text in the query. The three categories of `also-food.ts` are read when `addsTakeaways` is true.
- [ ] **Step 5: Run the tests, `npm run format` and `npx tsc`.** Expected: PASS.
- [ ] **Step 6: Teach `release/` the scope.** Add `"place-cleaner"` to `elsewhere` in `release/src/version.js`, with a test beside the one for `place-data` that `feat(place-cleaner): x` leaves the app's version alone. Run `node --test` on that file in `release/`. Expected: PASS.
- [ ] **Step 7: Name the new folder in `CLAUDE.md`** under "Where Things Live", and change "The four are separate npm projects" to five.
- [ ] **Step 8: Commit** as `build(place-cleaner): ...`.

### Task 2: Stages that save their results

**Files:**
- Create: `place-cleaner/src/stages.ts`, `test/stages.test.ts`

**Interfaces:**
- Produces: `type Run = { folder: string; key: string }`, `runKey(parts: { release: string; code: string; corrections: string; country: string; register: string; websites: string }): string` (SHA-256, first 16 letters)
- Produces: `stage<T>(run: Run, name: string, work: () => Promise<T[]>): Promise<T[]>`. It saves to `<folder>/<name>.ndjson.gz` with the counts beside it in `<name>.json` as `{ key, rows, seconds }`.

- [ ] **Step 1: Write the failing tests:**

```ts
test("uses a saved result with the same key", ...);        // work runs once in two calls
test("does the work again when the key changed", ...);     // work runs twice
test("does the work again when a stage before it did", ...);
test("doesn't trust a file that was cut off", ...);        // truncate the .gz: work runs again
test("leaves nothing that counts when the work throws", ...); // next call runs the work
test("keeps text in any alphabet as it was", ...);         // "Café 寿司 🍜" comes back the same
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Write to a temporary name in the same folder, then rename. The `.json` is written last, and a result without it doesn't count. Read and write as streams, a line at a time: the UK is about 400,000 lines.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-cleaner): ...`.

### Task 3: Tidy, and comparing names

**Files:**
- Create: `place-cleaner/src/kinds.ts`, `src/tidy.ts`, `src/names.ts`, `src/words.ts`, `test/tidy.test.ts`, `test/names.test.ts`
- Read: `place-data/src/place.ts`, `links.ts`, `same-place.ts`, `also-food.ts` and their tests

**Interfaces:**
- Produces: `tidy(place: Found): Tidied`, `toKind(categories: string[]): string` (one of the seven exact kinds), `toFood(categories: string[]): string | undefined`
- Produces: `plainName(name: string): string`, `coreName(name: string, language: string): string` (without company endings), `isSameName(a: Tidied, b: Tidied, language: string): boolean`, `doorOf(street: string): { numbers: string; street: string; unit?: string } | undefined`, `metresBetween(a: Position, b: Position): number`
- Produces: `words: Record<string, { company: RegExp; notFood: RegExp; food: RegExp; closed: RegExp; homeKitchen: RegExp; wideCategories: string[] }>`, with `en`

- [ ] **Step 1: Bring over the tests** of `toKind`, `toFood`, `toAddress`, `webAddress` and `instagramPage` from `place-data/test/`, changed to the new names.
- [ ] **Step 2: Add the new ones:**

```ts
test("knows one name written in two ways", () => {
  for (const [a, b] of [["The Café & Bar", "cafe and bar"], ["Example Grill Ltd", "Example Grill"], ["Example Grill Limited", "EXAMPLE GRILL LTD."]])
    assert.ok(isSameName(tidied({ name: a }), tidied({ name: b }), "en"));
});
test("knows a name with its street or town added", () => {
  const plain = tidied({ name: "Example Pizza", address: "1 Mill Street, Leeds" });
  assert.ok(isSameName(plain, tidied({ name: "Example Pizza Leeds", address: "1 Mill Street, Leeds" }), "en"));
  assert.ok(!isSameName(plain, tidied({ name: "Example Pizza Express", address: "1 Mill Street, Leeds" }), "en"));
});
test("never calls two empty names the same", () => {
  assert.ok(!isSameName(tidied({ name: "🍜" }), tidied({ name: "🍕" }), "en"));
  assert.ok(isSameName(tidied({ name: "寿司" }), tidied({ name: "寿司" }), "en"));
});
test("reads the door", () => {
  assert.deepEqual(doorOf("12-14 Mill Street"), { numbers: "12-14", street: "mill st" });
  assert.deepEqual(doorOf("Unit 3, 12 Mill St"), { numbers: "12", street: "mill st", unit: "3" });
  assert.equal(doorOf("Mill Street"), undefined);
});
test("writes a phone number in one way", () => {
  assert.equal(tidy(found({ phones: ["0161 496 0000"] })).phone, tidy(found({ phones: ["+441614960000"] })).phone);
});
```

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** Copy `kindOf`, `foodOf`, `toAddress`, `webAddress` and `instagramPage`; only the exact kind is kept, because old kinds are the publisher's business. `doorOf` shortens streets as `doorOf` in `app/src/uk-places.ts` does. A phone number without a country gets `+44` for the UK. `sources` becomes how many there are.
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit** as `feat(place-cleaner): ...`.

### Task 4: The hygiene register

**Files:**
- Create: `place-cleaner/src/register.ts`, `test/register.test.ts`, `test/register.xml` (made-up)

What the real files look like, seen on 29 December 2026: `https://ratings.food.gov.uk/open-data` links to `/api/open-data-files/FHRS209en-GB.xml`, one for each council, and to Welsh copies ending in `cy-GB`. An entry has `FHRSID`, `BusinessName`, `BusinessType`, `AddressLine1` to `4`, `PostCode`, `LocalAuthorityCode` and `Geocode`. **Homes have no address, postcode or position:** in Blaby, 166 of 702 entries.

**Interfaces:**
- Consumes: `isSameName`, `doorOf`, `metresBetween`
- Produces: `type Registered = { id: string; council: string; name: string; type: string; street: string; postcode: string; position?: Position; isHome: boolean }`
- Produces: `readCouncil(xml: string): Registered[]`, `download(folder: string): Promise<{ entries: Registered[]; councils: string[]; failed: string[] }>`
- Produces: `matcher(entries: Registered[], language: string): { find(place: Tidied): Registered | undefined; atDoor(place: Tidied): Registered[] }`

- [ ] **Step 1: Read the register's terms** at `https://ratings.food.gov.uk/terms-and-conditions`. Put the exact credit line it asks for in `docs/place-data.md`, under "What the app must credit". If it doesn't allow this use, stop and tell Lucas.
- [ ] **Step 2: Write the failing tests:**

```ts
test("reads an entry, and knows a home by its missing address", ...); // &amp; becomes &; isHome true and false
test("matches by name within 150 m, or by name and postcode", ...);
test("doesn't match the same name in another town", ...);
test("matches a home only by a name that one entry in the register has", ...); // two "Tasty Bakes": undefined
test("prefers a public entry to a home with the same name", ...);
test("finds who has the same number and street now", ...);
test("says which councils failed", ...); // one of three downloads answers 500: failed has its code, the others are read
```

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** `htmlparser2` in XML mode. Take the English files only, each once, four at a time, with a second try after ten seconds. Fewer than 300 councils counts as "the register can't be read". Entries of schools, hospitals, manufacturers, importers, distributors and farmers count for `atDoor` never, and for `find` only when nothing else fits.
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Try the real one, once:** `node src/register.ts out/register`. It prints councils, entries, homes and failures. Expected: more than 300 councils and more than 400,000 entries. Write the real numbers in the commit message.
- [ ] **Step 7: Commit** as `feat(place-cleaner): ...`.

### Task 5: Joining double entries

**Files:**
- Create: `place-cleaner/src/join.ts`, `test/join.test.ts`

**Interfaces:**
- Consumes: `isSameName`, `doorOf`, `metresBetween`
- Produces: `type Joined = Tidied & { replaces: Old[]; isMaybeDouble: boolean }`
- Produces: `join(places: Tidied[], before: Map<string, { answer: Answer; replaces: Old[] }>, language: string): Joined[]`

- [ ] **Step 1: Write the failing tests:**

```ts
test("joins two entries with one name and one phone number within 100 m", ...);
test("joins by the same number and street, and by the same page of a website", ...);
test("doesn't join by a page that a place more than 100 m away has too", ...); // a chain's front page
test("doesn't join across different numbers or units, whatever else they share", ...);
test("keeps both when nothing hard is shared, and marks the less sure one", ...); // two Costas in a station
test("keeps the entry that was shown last month, though another is surer", ...);
test("takes a website, phone or address that the winner lacks, never replaces one", ...);
test("keeps the IDs that were replaced in earlier months", ...);
test("doesn't chain: a is like b, b is like c, but c is 180 m from a", ...); // c stays
test("gives the same result whatever the order of the places", ...); // shuffled input
test("never lists an ID in replaces that is still a place", ...);
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Look only among neighbours in a grid of 100 m. A phone number or page counts as hard only if everyone who has it is within 100 m of each other. Winners are chosen in this order: shown before, then more of (website, phone, street, food), then score, then ID. Every other entry is compared with the winner only.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-cleaner): ...`.

### Task 6: Deciding

**Files:**
- Create: `place-cleaner/src/evidence.ts`, `src/decide.ts`, `test/evidence.test.ts`, `test/decide.test.ts`

**Interfaces:**
- Consumes: `matcher` (task 4), `Joined` (task 5), `words` (task 3)
- Produces: `type WebsiteMemory = Record<string, { isDead?: true; failed?: string; menu?: string; to?: string; saysClosed?: true; saysShop?: true; isAbout?: string[] }>`. The first four are what `websites.json` has today. Part 4 adds the rest.
- Produces: `evidenceFor(place: Joined, known: { register?: ReturnType<typeof matcher>; websites?: WebsiteMemory; before?: { wasInRegister: boolean; missing: number }; chains: Set<string>; places: (at: Registered) => boolean }): Evidence`
- Produces: `decide(place: Joined, evidence: Evidence, language: string): Decision`, `chainsIn(places: Tidied[], language: string): Set<string>`, the core names that at least five places share

- [ ] **Step 1: Write the failing tests for `decide`, one for each row.** The first rule that fits wins, in this order:

| Place and evidence | Answer | Reason |
|---|---|---|
| `status: "permanently_closed"` | removed | `overture-closed` |
| `saysClosed` | removed | `website-closed` |
| register `lost`, website `dead` or `none` | removed | `left-register` |
| `isReplacedAtDoor`, website not `works` | removed | `replaced-at-door` |
| missing from 6 releases, website not `works`, register not `public` | removed | `gone-from-overture` |
| register `home`, and not a chain | removed | `maybe-home` |
| `custom_cakes_shop`, or a `homeKitchen` name; register not `public`, no `saysShop`, not a chain | removed | `maybe-home` |
| kind Bakery; register `never`, website `none` or `dead`, not a chain | removed | `maybe-home` |
| name says not food; register not `public`, no menu, no food word, only a wide category | removed | `not-food` |
| `status: "temporarily_closed"` | search | `closed-for-now` |
| register `lost`, website `works` | search | `maybe-closed` |
| website `dead`, score below 0.6, register not `public` | search | `maybe-closed` |
| missing from 2 to 5 releases | search | `gone-from-overture` |
| one source, score below 0.6, no website, no social page, register not `public` | search | `one-weak-source` |
| score below 0.5, register not `public`, website not `works` | search | `low-score` |
| a company's name, or name says not food, and only a wide category; register not `public`, no menu | search | `maybe-not-food` |
| `isMaybeDouble` | search | `maybe-double` |
| register `public`, or website `works` and `isAboutPlace` | shown, at least 0.9 | `good-evidence` |
| anything else | shown, at least 0.5 | `fine` |

And these:

```ts
test("a dead website alone never takes a place off the map", ...);        // score 0.8: shown
test("never having been in the register takes nothing away", ...);       // a café, score 0.8: shown
test("a register that couldn't be read is not the same as never", ...);  // a bakery with "unread": shown
test("'The Old Post Office' is a pub", ...);                             // a narrow category: shown
test("a branch of a chain is never a home", ...);
```

- [ ] **Step 2: Write the failing tests for `evidenceFor`:** `lost` only when `wasInRegister` and the council was read this time; `unread` for a place whose council failed or when there is no register; `unknown` for a website that isn't in the memory; `isReplacedAtDoor` only when the other business is also a place in Overture and has another name.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement** `decide` as a list of rules in the table's order, so that the order can be read. `wideCategories` starts with `food_and_drink`, `restaurant`, `casual_eatery`, `eatery`, `food_delivery_service`; check the names against the real data. The rules of `also-food.ts` move into the `not-food` rule for its three categories, with their tests.
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Commit** as `feat(place-cleaner): ...`.

### Task 7: Memory and corrections by hand

**Files:**
- Create: `place-cleaner/src/memory.ts`, `src/corrections.ts`, `corrections.json` (`{}`), `test/memory.test.ts`, `test/corrections.test.ts`

**Interfaces:**
- Produces: `type Remembered = { id: string; answer: Answer; reason: Reason; waiting?: { reason: Reason; release: string }; wasInRegister: boolean; missing: number; firstRelease: string; lastRelease: string; place: Tidied; replaces: Old[] }`
- Produces: `openMemory(file: string): Memory` with `all(country: string): Map<string, Remembered>`, `save(country: string, release: string, places: Remembered[]): void`, `close(): void`
- Produces: `settle(now: Decision, before: Remembered | undefined, release: string, isFirst: boolean): { decision: Decision; waiting?: Remembered["waiting"] }`
- Produces: `type Correction = { answer?: Answer; name?: string; website?: string | null; menu?: string | null; why: string }`, `readCorrections(text: string): Map<string, Correction>`, `correct(place: Cleaned, correction?: Correction): Cleaned`

- [ ] **Step 1: Write the failing tests:**

```ts
test("a worse answer waits for a second release", ...);      // shown → search: stays shown, waiting is set
test("the same release twice counts once", ...);
test("a second release with the same reason makes it so", ...);
test("another reason starts the wait again", ...);
test("proof doesn't wait", ...);                             // overture-closed, website-closed, by-hand
test("a better answer comes at once", ...);
test("the first run doesn't wait", ...);
test("a place that Overture left out once stays as it was", ...);  // missing 1, from place in the memory
test("saving one country leaves the other as it was", ...);
test("a save that fails halfway changes nothing", ...);
test("a correction wins over every rule, and says by-hand", ...);
test("null takes a link away", ...);
test("refuses a correction without why, with an unknown field or with an unknown answer", ...);
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `node:sqlite`, a table for each kind of thing and one transaction for `save`. From worst to best: removed, search, shown.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** as `feat(place-cleaner): ...`.

### Task 8: The clean list and the command

**Files:**
- Create: `place-cleaner/src/clean-list.ts`, `src/clean.ts`, `test/clean-list.test.ts`, `test/clean.test.ts`, `docs/place-cleaner.md`
- Modify: `place-cleaner/package.json` (script `clean`)

**Interfaces:**
- Produces: `out/GB/list.ndjson.gz`, one line for each shown or search-only place: `{ id, name, kind, food?, address, longitude, latitude, website?, menu?, instagram?, answer, reason, sure, replaces? }`, in the order of their IDs
- Produces: `out/GB/about.json`: `{ format: 1, country, release, made, commit, places, answers: Record<Answer, number>, reasons: Record<Reason, number>, joined: number }`
- Produces: `problems(list: Cleaned[], before: Map<string, Remembered>, country: Country, options: { isFirst: boolean; accept: boolean }): string[]`
- Produces: `npm run clean -- GB [--again-from STAGE] [--rules today] [--websites FILE] [--first] [--accept]`

- [ ] **Step 1: Write the failing tests for `problems`,** one for each: more than 3% of shown places gone; more than 5% changed between shown and search only; more than 1% joined; an ID in `replaces` that is a place, or is there twice; fewer places than `country.fewest` (300,000 for the UK); a place outside the box. `--first` and `--accept` skip the first three only.
- [ ] **Step 2: Write the failing test for the whole command,** on a made-up country of 30 places in a local Parquet file, a register of 10 and a website memory of 5. It compares the list with one that is written out in the test. Then:

```ts
test("a run stopped after any stage goes on to the same list", ...); // for each of the six stages
test("a place that Overture left out goes on from the memory", ...);  // left out twice, and a new entry is the same place: replaced
test("the memory is saved last", ...);  // hand over fails: the memory is as it was
test("removed places are in the memory with their reason, never in the list", ...);
test("--rules today gives what place-data lets through", ...); // no removals, no joins, score at least 0.5
```

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** `--rules today` skips joining and every rule but Overture's own mark, the score of 0.5 and `also-food.ts`. It is for comparing now, and for sending a country out before its cleaning is approved. Places in the memory that Overture left out join the others after tidying, with `missing` one higher, but only once for each release. Every stage prints one line with its counts.
- [ ] **Step 5: Run them.** Expected: PASS.
- [ ] **Step 6: Run the UK both ways:** `scripts/on-vps.sh npm --prefix place-cleaner run clean -- GB --rules today`, then with `--first`. Note the time and the most memory it took, because Dagster must fit beside it in task 11. Compare the first with the live version's 391,000 or so places: the same IDs, within 0.1%. Explain any difference before going on.
- [ ] **Step 7: Write `docs/place-cleaner.md`:** what each stage does, the options, the numbers from step 6 for each reason, and how to correct a place by hand.
- [ ] **Step 8: Commit** as `feat(place-cleaner): ...`.

### Task 9: Measure, and mend the rules

**Files:**
- Create: `place-cleaner/src/sample.ts`, `test/sample.test.ts`, `place-cleaner/test/checked-places.json`, `place-cleaner/test/well-known.json`
- Modify: `src/words.ts`, `src/decide.ts`, `docs/place-cleaner.md`

**Interfaces:**
- Produces: `sample(places: Tidied[], seed: number, sizes: { below: number; score: number }[]): Tidied[]`. The same seed gives the same places.
- Produces: `npm run sample -- baseline|removed|shown`

- [ ] **Step 1: Write the failing test** that a seed gives the same places whatever the order of the input, and the right number from each group. Implement it. Run it. Expected: PASS.
- [ ] **Step 2: Get what we know about websites.** The VPS has no key for the `places` bucket. Lucas allowed one read of `websites.json` on 29 December 2026, with the sign-in that `npx cf` in `server/` has. Send it straight on to the VPS, into `out/`, and leave no copy on the Mac. If the sign-in doesn't work, go on without the file and say so. It holds public addresses of businesses. Don't commit it.
- [ ] **Step 3: Look up 600 places from today's list:** 200 with a score below 0.6, 200 from 0.6 to 0.8, 200 above. For each: `open`, `closed`, `not-food`, `double`, `home` or `unsure`, and where that was seen. Use the place's own pages and ordinary web pages. Never sign in anywhere, and never copy opening hours, reviews or ratings. **Never commit one that is a home**, because its ID leads to an address: those stay in `out/`, and only their number is written down. Of the others, commit only ID, answer and one of the words `website`, `register`, `news`, `social` or `other` for where.
- [ ] **Step 4: Split them by whether the ID's hash is even.** Mend the words and rules with the even half only. Every change to a rule gets a test with a made-up place.
- [ ] **Step 5: See what the new list does with the odd half,** and write the numbers in `docs/place-cleaner.md`. At least half of its closed places should be off the map.
- [ ] **Step 6: Read 200 that our rules removed** (without `overture-closed`) and 200 shown ones. The targets: at most 4 of the removed were real and open, at most 2 of the shown aren't food, at most 2 are listed twice.
- [ ] **Step 7: Count `maybe-home` alone,** and look up 50 of them. In December 2026, about 5,900 UK bakeries had no website in Overture, so this rule could take many real shops. If more than 10 of the 50 are ordinary shops, do what Lucas chose on 29 December 2026: remove only places with a real sign of a home kitchen (register `home`, `custom_cakes_shop`, or a `homeKitchen` name). The other bakeries become search only, with the reason `maybe-home`. Change the table in task 6 and its tests to match.
- [ ] **Step 8: Compare with OpenStreetMap** in Haggerston, Shrewsbury and Hawes, as `docs/place-data.md` says. No area may lose more than 2 points.
- [ ] **Step 9: Pick 200 well-known places** in all parts of the UK that must never go missing. Put their IDs in `well-known.json`, and add a check to `problems` with a test.
- [ ] **Step 10: Commit** as `feat(place-cleaner): ...`, then open the pull request with the numbers first.

### Task 11: Dagster, private to the VPS

Do this after task 8, and before task 10. Lucas said yes on 29 December 2026 to Dagster on the VPS without a public address. The tunnel and Cloudflare Access come later, with him.

**Files:**
- Create: `place-cleaner/dagster/definitions.py`, `place-cleaner/dagster/requirements.txt` (exact versions), `place-cleaner/dagster/test_definitions.py`, `place-cleaner/vps/dagster.Dockerfile`
- Modify: `place-cleaner/src/clean.ts` (`--only STAGE`), `test/clean.test.ts`, `place-cleaner/vps/set-up.sh` (also its `--remove`), `docs/place-cleaner.md`, `.github/workflows/check.yml`

**Interfaces:**
- Consumes: the `clean` command, and each stage's `{ key, rows, seconds }` file and `about.json`
- Produces: `npm run clean -- GB --only STAGE`, which runs one stage and fails when the one before it has no saved result

- [ ] **Step 1: Look at the memory** that the full run took in task 8, and at what is free. The two together get at most 7 GB, and at least 1.5 GB stays free for Lucas's other programs. If that can't be, or the image would leave less than 5 GB on the main disk, stop this task and report the numbers.
- [ ] **Step 2: Write the failing tests** for `--only`, then implement it.
- [ ] **Step 3: Write the failing test** that the definitions load, with six datasets for each country (`collect`, `tidy`, `evidence`, `join`, `decide`, `hand_over`) in that order, and a blocking check on `hand_over` that fails when `problems` finds something. Then implement them. Read Dagster's current docs first. The datasets are divided by country. Each starts our command and shows its counts, and `decide` shows a count for each reason. No rule of ours is in Python.
- [ ] **Step 4: Run it in one container** as the user `places`, with only `/data/places` inside, without Docker's socket or extra rights. Its history goes to `/data/places/dagster`. The page listens on `127.0.0.1:3070` of the VPS only. Turn off what Dagster sends home about its use. The monthly schedule is written but switched off.
- [ ] **Step 5: Try it.** Run the UK from Dagster and compare: the list is the same as from the command alone. Stop it in the middle and go on from the stage that failed. From outside, the VPS's public address doesn't answer on port 3070, and `ss -ltn` shows it on `127.0.0.1` only.
- [ ] **Step 6: Write in `docs/place-cleaner.md`** how to open it: `ssh -L 3070:127.0.0.1:3070 vps`, then `http://localhost:3070`. Also how to stop, update and remove it.
- [ ] **Step 7: Commit** as `feat(place-cleaner): ...`.

### Task 10: Show Lucas

- [ ] **Step 1: Make a page** with the numbers against the targets, how many places each reason takes, and 30 examples: 10 closed, 10 not food or home, 5 joined, 5 search only. Each says why. Real places are public, but it stays private to Lucas.
- [ ] **Step 2: Ask for his yes** to the rules. Without it, part 2 is still built, and uses `--rules today`.
- [ ] **Step 3: Write the decision** about cleaning and its three answers in `docs/adr/`, and the new paragraph in the one about matching by ID.
- [ ] **Step 4: Write the plan for part 2.**
