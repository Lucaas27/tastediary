# The Rest of the VPS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A clean list goes from the VPS to phones without anyone carrying it, websites are checked there a part each day, and Lucas can watch it from anywhere.

**Architecture:** The VPS puts each list in a locked-down bucket, `places-inbox`, and a copy of its memory in another, `places-memory`. GitHub takes it from there with a key that can only read, and publishes with the key it has today. The website check runs in a third container that has no writable folder and no key: it gets addresses on its input and gives findings on its output. A tunnel with Cloudflare's login shows Dagster.

**Tech Stack:** Node 24, `aws4fetch` (new in `place-cleaner/`, already in `place-data/`), `node:test`, bash, systemd, Docker, Dagster, `cloudflared`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-29-clean-places-design.md`: "Websites", "On the VPS", "The keys it has", "Publishing", "Moving over without a gap", "How we'll know it works". This is part 4 of its step 1.

## What needs Lucas's yes

Each row stands alone: a yes to one is no yes to another. The letter is the stage below. **Nothing here has been done.**

| # | Exact change, and where | Why | What it can reach | Without it | How to undo |
|---|---|---|---|---|---|
| A1 | **Cloudflare:** two private buckets. `places-inbox` for lists: they can't be changed or deleted for 30 days, and go after 100. `places-memory` for copies of the memory: 14 and 45 days | Lists get to GitHub, and a lost VPS can be rebuilt | Nothing by themselves. The memory names places that may be homes, so it has a bucket of its own that GitHub never sees | Lists are carried by hand | Take the locks off, empty them, delete them |
| A2 | **Cloudflare and VPS:** a key with "Object Read & Write" for `places-inbox` and `places-memory` only. It lies in a new folder `/data/places-keys`, outside what the containers see. Only the sending gets it | To send | Read, write and list those two. Not `places`, so not phones | As A1 | Delete the key at Cloudflare, then the folder |
| A3 | **Cloudflare and GitHub:** a second key, "Object Read only", for `places-inbox` alone, as `INBOX_ACCESS_KEY_ID` and `INBOX_SECRET_ACCESS_KEY` in the environment `places` | To fetch. The step that fetches then never holds the key that publishes | Read the lists. Never the memory | We would widen today's publishing key to read the inbox too. Works, but is worse | Delete both |
| A4 | **App and place files:** the credits also say that double places were joined and closed ones left out. Needs a TestFlight build | The licences ask us to say what we changed | Words only | The first list waits, as `docs/place-data.md` says | Another change |
| A5 | **GitHub:** the variable `CLEAN_LISTS` becomes `yes`. **This also stops GitHub's monthly website check** | Publishing from clean lists | The monthly job then uses only clean lists. If none is good, nothing is published and an issue opens | The old way goes on | `gh variable set CLEAN_LISTS --body no` |
| A6 | **Phones:** publish the first clean UK list, after Lucas saw the numbers and 30 examples of what goes | The aim of it all | Everyone's map: about 319,000 shown instead of 391,000 | Phones keep today's places | Run **UK places** with `use` and the version before. Takes about a day to reach everyone |
| B1 | **Website:** new words on `tastediary.app/bot`, [below](#words-for-the-page-about-the-bot) | The check will do things that the page doesn't say yet | Words only | No second try within days, and no looking for "we have closed" | Another change, after the check stops doing it |
| B2 | **VPS:** a third container, `places-web`, with 1024 MiB and 0.25 core, and [a new split](#memory-and-processor) of the same 7 GB | Checks websites | The internet. No folder it can write in, no key, no Docker controls | No new website or menu from the VPS. GitHub's check would have to go on | Stop the timer, delete the unit files and the network |
| B3 | **VPS:** the wall around it: a network of its own, and a systemd group `placesweb.slice` that refuses all private addresses. Two small files in `/etc/systemd/system`. **No firewall rule** | A stranger's page can't lead it to the machine's settings (`169.254.169.254`) or other programs | Only processes in that group. Docker, firewalld and other programs stay as they are | The check in our code is the only wall. We don't start B2 without this | Delete the two files, `systemctl daemon-reload` |
| B4 | **VPS:** a timer, each night at 01:20 UTC, for at most 3 hours | A part of the websites each day | Starts B2, and the cleaner's container for a few minutes before and after | Started by hand | `systemctl disable --now places-websites.timer` |
| C1 | **VPS and Cloudflare:** the program `cloudflared` in a fourth container, 128 MiB and 0.1 core, with a tunnel key in `/data/places-keys` | Seeing Dagster from anywhere | Connects outwards only. Can reach Dagster and nothing else of ours | `ssh -L`, as now | Delete the container and the tunnel |
| C2 | **Cloudflare:** a login (Access application) for that address, for Lucas's own email address only, 24 hours. **Made before C3** | Dagster has no login | Nobody else gets in | C3 must not happen | Delete C3 first, then this |
| C3 | **Cloudflare:** the address `places.lucasgomes.dev` on the tunnel, with "Protect with Access" on | Somewhere to open it | Whoever passes C2 can start and stop runs | As C1 | Delete the route |
| C4 | **VPS:** Dagster moves to a network of its own with `cloudflared`, and its port `127.0.0.1:3070` goes | Another page in Lucas's browser can't press its buttons any more | Less than today | Both gaps stay | Run the older `set-up.sh --dagster` |
| D1 | **VPS:** each night it takes the newest code from `main` | Fixes arrive without a person | Whatever is merged to `main` runs there, next to key A2 | Someone sends the code with `on-vps.sh` | Write an older commit in `code/current`, stop the timer |
| D2 | **VPS:** Dagster's schedule on: the 26th, 03:00 UTC, and it sends the list. Dagster's container then sees key A2 | A month without anyone | As A2 | Someone starts it each month | Switch it off on Dagster's page |
| D3 | **Repository:** the old website check goes from `places.yml` and `place-data/`, after a month that worked | One set of rules, not two | Nothing | Two copies to keep the same | Bring the commit back |

### Memory and processor

Today's agreement is at most 7,000,000,000 bytes together, with 1.5 GB left for other programs. **Proposal: the total stays, the split changes.**

| Container | Now | Proposed | Measured so far |
|---|---|---|---|
| `places-dagster` | 3600 MiB, 0.75 core | 3008 MiB, 0.75 | About 0.6 GB itself, and a run at most 1.8 GB |
| `places-work` | 3072 MiB, 0.75 | 2496 MiB, 0.75 | At most 1.8 GB, for a first month |
| `places-web` | | 1024 MiB, 0.25 | Nothing yet. Task 7 measures it |
| `places-tunnel` | | 128 MiB, 0.1 | Nothing yet |
| **Together** | 6672 MiB, 1.5 cores | **6656 MiB (6,979,321,856 bytes), 1.85 cores** | |

A second month reads the memory too and may need more. If the January run comes above 2.2 GB, we ask Lucas for **8.0 GB in total** and give back what we took from the first two. The processor does go up: 0.15 of a core is left if all four are busy, which only happens in the night of the 26th. `places-web` and `places-tunnel` get a low `--cpu-shares`, so they give way.

### Words for the page about the bot

"What it does", whole:

> Usually once a month, **and again a few days later if it didn’t open,** it opens the page we have for each place, and up to a few more to find its menu. A chain has a page for each branch, so there it opens more. On each website, it opens one page at a time, with a pause between them. **It also looks for a sentence saying that the place has closed for good, so that we can take it off our map, and for signs that the page is about that place and that people can visit it.**

"What we keep", after its first sentence:

> **If your website says that the place has closed for good, we keep that too, and whether it names the place and gives opening hours.**

### Who types which key where

**No key is ever in the chat, in a file of the repository, in a command or in a log.** An agent sees names and "saved", nothing else.

| Key | Lucas makes it | Lucas types it |
|---|---|---|
| A2, inbox, write | Cloudflare, R2, Manage R2 API tokens: **Object Read & Write**, only `places-inbox` and `places-memory` | In a pane of its own that runs `place-cleaner/vps/put-key.sh inbox`. Hidden, and it goes through `ssh` on standard input |
| A3, inbox, read | The same page: **Object Read only**, only `places-inbox` | In the secret pane: `secret-pane.sh INBOX_ACCESS_KEY_ID INBOX_SECRET_ACCESS_KEY --env places` |
| C1, tunnel | Cloudflare, Networking, Tunnels, "Tunnel token" | As A2, with `put-key.sh tunnel` |
| His email address, for C2 | | Cloudflare's own page. It is never in the repository |

Everything else at Cloudflare goes through `npx cf` in `server/`, with Lucas's sign-in, after his yes. Read each command's `--help` first. Never run `cf tunnels token get`: it prints the key.

## The order, and what each stage gives

| Stage | Tasks | What Lucas gains | Needed for Sweden by 31 January 2027? |
|---|---|---|---|
| **A. A list gets out, by hand** | 1 to 3 | The clean UK on phones. One command on the VPS, one button on GitHub | **Yes.** If it is late, the spec's way out: GitHub runs the cleaning by hand |
| **B. Websites** | 4 to 8 | Dead links go within days. "We have closed" counts. GitHub no longer opens websites | **Wanted.** Without it Sweden goes out without website buttons, because we only show a website that somebody opened. Start by 20 January |
| **C. Seeing it** | 9 | Dagster from the phone, behind a login | No |
| **D. By itself** | 10, 11 | Nobody has to remember the 26th | No. In January and February the run can be started by hand |

Dates that matter, from [Overture's calendar](https://docs.overturemaps.org/release-calendar/), which may move: releases on 20 January, 24 February and 24 March. The job on GitHub runs on the 28th.

- **If A5 is done before 28 January,** someone starts the cleaning on 26 or 27 January. Otherwise the list is too old, nothing is published and an issue opens.
- **If stage A isn't done by 28 January,** leave `CLEAN_LISTS` alone. The old way then publishes January as always.
- Sweden itself, its row in the tables and its words, has a plan of its own.

## Global Constraints

- **Each task starts only after the yes that it names.** Merging a pull request changes nothing on the VPS or at Cloudflare.
- `place-cleaner/` never imports from `app/`, `server/` or `place-data/`, nor they from it. Rules are copied. `test/apart.test.ts` says so.
- On the VPS touch only the user `places`, `/data/places`, `/data/places-keys`, containers and networks called `places-*`, and unit files called `places*`. `set-up.sh --remove` takes all of them away.
- The website container never sees a key, a writable folder or a private address. What it says is read as if a stranger wrote it.
- The key that publishes to phones never leaves GitHub.
- An answer that isn't there, isn't whole or isn't fresh changes nothing: the last good one stays.
- Nothing runs on Lucas's Mac but git, `aicommit`, `gh`, `ssh` and `npx cf`. Tests of `place-cleaner/` run through `scripts/on-vps.sh`, and those of `place-data/` one file at a time.
- Tests use made-up places and never the network. No list, sample or memory is ever committed.
- Commits: `type(scope): summary` with `aicommit "..., do not push" </dev/null`. No full stop, no AI attribution.

## Review Focus

1. **A list that was cut off while it was sent:** it is never taken for a whole one. Task 1.
2. **The VPS's own name lookup is at `169.254.169.254`:** the wall must block it, and names must still be found. Task 7.
3. **A night in which our own network fails:** hundreds of good websites don't count as failed. Task 6.
4. **The website memory changes at night while Dagster is in the middle of a run:** the run goes on with what it started with. Task 6.
5. **A website shared by many places says "we have closed":** none of them goes. Task 8.

## What we read, and what we couldn't confirm

| Question | Answer | Where |
|---|---|---|
| Can a key be for some buckets only? | Yes, for one or more that we name. "Object Read & Write" may read, write and list. "Object Read only" may read and list. Both work only on the S3 address | [R2 tokens](https://developers.cloudflare.com/r2/api/tokens/) |
| Can that key delete? | The page doesn't say. **Assume yes.** The lock stops it anyway: no overwriting or deleting, and changing the lock needs a stronger key. A lock is also stronger than the rule that deletes old files | [Bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) |
| Price of both buckets | 10 GB a month are free for all of Lucas's apps together. Then $0.015 for each GB, and $0.0185 from 15 March 2027 | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Price of the login for one person | Free up to 50 people. Cloudflare still asks for payment details when Zero Trust is first set up | [Setup](https://developers.cloudflare.com/cloudflare-one/setup/) |
| Login before address? | Yes. Without it "the published application will be available to anyone on the Internet" | [Self-hosted applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) |
| "Protect with Access" | `cloudflared` itself checks the signed login of each request. Leave the signing at `RS256`, the only kind it can check | [Origin settings](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/), [checking](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) |
| What can a tunnel key do? | Run that tunnel. It can be read from a file since version 2025.4.0 | [Tunnel tokens](https://developers.cloudflare.com/tunnel/reference/tunnel-tokens/), [run parameters](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/) |
| Can another page use Lucas's login? | The cookie can be kept from other sites (`SameSite`) | [Access cookie](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/) |
| Another name server for one container | `--dns`. Docker then asks from inside the container's own network | [Docker networking](https://docs.docker.com/engine/network/) |
| A wall without a firewall rule | systemd's `IPAddressDeny=` holds for every process in a group and the groups in it. Docker puts a container there with `--cgroup-parent NAME.slice` | [systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html), [dockerd](https://docs.docker.com/reference/cli/dockerd/) |

**Not confirmed:**

- **That systemd's rule really holds for a Docker container on Oracle Linux 9.** It should, but no page shows this very use, and systemd warns that the rule does nothing on a machine without support for it. So the check tries the wall itself before each run and stops if it is open.
- **Whether Docker's own chain, `DOCKER-USER`, would last.** That is why it is only the second choice. Docker's page doesn't say whether rules there survive a restart, others report that firewalld's reload clears them, and it doesn't cover what goes from a container to the VPS itself. Using it needs a new yes.
- How large the copy of the memory is once compressed, and how much memory the check and `cloudflared` need.

---

## Stage A: a list gets out, by hand

### Task 1: Send a list to the inbox (pull request)

**Files:** Create `place-cleaner/src/inbox.ts`, `src/send.ts`, `vps/put-key.sh`, `test/send.test.ts`. Modify `place-cleaner/package.json` (`send`, `aws4fetch`), `scripts/on-vps.sh`, `vps/set-up.sh` (`--remove`), `docs/place-cleaner.md`.

**Interfaces:**

```ts
export type Inbox = {
  /** Name to MD5, for all files that start like this. */
  list(prefix: string): Promise<Map<string, string>>;
  /** Fails on anything but "stored". Never writes over a file. */
  put(key: string, body: Buffer): Promise<void>;
};
/** "2027-01-07T03:12:00.123Z" becomes "20270107T031200123Z". */
export const folderOf: (made: string) => string;
export function send(country: string, out: string, inbox: Inbox, memory: Inbox): Promise<string[]>;
/** Reads three lines: key ID, secret, account. Errors never show a value. */
export function readKey(path: string): Promise<{ id: string; secret: string; account: string }>;
```

- Order: `GB/FOLDER.db.gz` to `places-memory`, `lists/GB/FOLDER/list.ndjson.gz` to `places-inbox`, then there **last** `lists/GB/FOLDER/about.json`. A folder without `about.json` doesn't count.
- The memory is copied with SQLite's `VACUUM INTO`, so a copy is whole.
- `scripts/on-vps.sh --with-inbox-key COMMAND` adds `--mount type=bind,src=/data/places-keys/inbox,dst=/run/inbox-key,readonly`. No other call gets it.
- `put-key.sh NAME` takes only `inbox` or `tunnel`. It asks with `read -rs`, sends the values on standard input, and makes `/data/places-keys` (`root:places`, `750`) and the file (`440`). `tunnel` belongs to the user number that `cloudflared` runs as, not to `places`.

- [ ] **Step 1: Write the failing tests.**

```ts
test("the description goes last, so a list that was cut off never counts", async () => {
  assert.deepEqual((await send("GB", out, inbox, memory)).map((key) => key.split("/").at(-1)),
    ["20270107T031200123Z.db.gz", "list.ndjson.gz", "about.json"]);
});
test("nothing more is sent after a failure", ...);             // put() of the list rejects: no about.json
test("sending the same list twice changes nothing", ...);      // the same MD5: no second put
test("another file under the same name is an error", ...);     // it is locked, so say so
test("a list and a description that don't belong together stay here", ...); // rows differ from about.places
test("the memory never goes to the inbox", ...);              // GitHub can read that one
test("an error never shows a key", ...);                       // neither id nor secret in message or stack
```

- [ ] **Step 2: Run** `scripts/on-vps.sh npm --prefix place-cleaner test`. Expected: FAIL, `send.ts` is missing.
- [ ] **Step 3: Implement.** Region `auto`, address `https://ACCOUNT.r2.cloudflarestorage.com/BUCKET/`. Compare each file's MD5 with `list` afterwards.
- [ ] **Step 4: Run it again.** Expected: PASS. Then `bash -n` and `shellcheck` on the scripts, and `put-key.sh wrong`: it stops before asking. Commit as `feat(place-cleaner): send a finished list to the inbox`.

**Undo:** revert. Nothing uses it yet.

### Task 2: Take it out on GitHub (pull request)

**Files:** Create `place-data/src/fetch-lists.ts`, `test/fetch-lists.test.ts`. Modify `place-data/src/bucket.ts`, `inbox.ts`, `list-problems.ts`, `publish.ts`, `publish-lists.ts`, `credits.ts`, their tests, `app/src/ui/credits.tsx` and its test, `.github/workflows/places.yml`, `docs/place-data.md`, `docs/runbook.md`.

**Interfaces:**
- `fetchLists(from: Lister, codes: string[], to: string, now: Date): Promise<string[]>` writes `TO/GB/list.ndjson.gz` and `about.json`, as `folderInbox` reads them. `npm run fetch-lists -- --to FOLDER`.
- It takes the newest folder that matches `/^\d{8}T\d{9}Z$/`, isn't in the future and has `about.json`. `made` inside must match the folder. At most 100 MB for a list and 1 MB for a description. Every other name is ignored and counted in the log.
- `Accept` gets `first: boolean`, and `publish-places` gets `--first-list`. **This ends a debt:** today the first list needs `--accept-drop`, which also skips every comparison with what phones have. From now on `--accept-drop` doesn't let a first list through, and `--first-list` skips nothing else.
- **Another debt:** nobody has read a copy back from the real bucket. `publishLists` now calls `readCopy` after `keepCopy`, before `release` switches phones.
- In `places.yml`:
  - New boxes `first_list` and `try_lists`.
  - In `publish`, before "Build, check and publish": a step that runs only with `CLEAN_LISTS` on and neither `use` nor `same_lists`. It alone gets `INBOX_*`, and has `continue-on-error`, because a missing list is a problem that the publisher already names.
  - A job `try`, for `try_lists` only: fetch, then `publish-places -- --dry-run --lists`. It never gets the publishing key. `websites` and `publish` don't run then.

- [ ] **Step 1: Write the failing tests.**

```ts
test("the newest whole folder is taken", ...);      // a newer one without about.json is passed over
test("a folder from the future is never taken", ...);
test("a name with ../ or a space writes nothing", ...);
test("a description of another time is refused", ...);
test("a list that is too large is refused before it is read", ...); // by Content-Length, and while reading
test("--first-list still compares with what phones have", ...);     // websites down 40%: refused
test("--accept-drop doesn't let a first list through", ...);
test("a copy that can't be read back stops before phones are switched", ...); // current.json is never written
```

- [ ] **Step 2: Run** `node --test test/fetch-lists.test.ts test/list-problems.test.ts test/publish-lists.test.ts` in `place-data/`. Expected: FAIL.
- [ ] **Step 3: Implement.** The credits, word for word in both places: `TasteDiary kept only UK food and drink places, joined those listed twice, left out those that have closed, shortened their addresses, …`, the rest as now.
- [ ] **Step 4: Run it again,** and the test of the credits in `app/`. Expected: PASS. The existing test that the old way makes the same files must pass unchanged. Commit as `feat(place-data): take clean lists from the inbox`, and the app's words as `chore: say that double and closed places are left out`. Merge the app's part only when no TestFlight build is being tested.

**Undo:** revert. With `CLEAN_LISTS` unset nothing here runs.

### Task 3: Buckets, keys and the first list (server step)

**Needs yes:** A1 to A6, each when its step comes.

- [ ] **Step 1 (A1): Make both buckets.** `npx cf r2 buckets create`, then `r2 buckets locks replace` for each (`{"condition":{"type":"Age","maxAgeSeconds":2592000},"enabled":true,"id":"lists","prefix":"lists/"}`, and 1209600 for all of `places-memory`), then `r2 buckets lifecycle replace` for 100 and 45 days. `replace` drops all other rules, so keep the default one that ends half uploads. Read all of them back. Check that neither has a public address.
- [ ] **Step 2 (A2, A3): Lucas makes and types the keys,** as in the table above.
- [ ] **Step 3: Prove what the keys can't do.** Through `on-vps.sh --with-inbox-key`, a small script outside the repository prints only status codes: list `places-inbox` 200, list `places` 403, write a test file under `lists/test/` 200, write it again 409, delete it 409. With GitHub's key, in a run of `try_lists`: `places-inbox` 200, `places-memory` 403.
- [ ] **Step 4: Make and send a list.** `clean -- GB --websites place-cleaner/out/websites.json --first`, then `send -- GB`. After 20 January's release the same without `--first`: the memory then knows December. Note the size of the memory's copy.
- [ ] **Step 5: Get the memory back once.** `npx cf r2 objects get` into a temporary folder on the VPS, unpack, `PRAGMA integrity_check`, and count the places. This is the proof that a lost machine can be rebuilt. Write the way in `docs/runbook.md`. Delete the file.
- [ ] **Step 6: Run "UK places" with `try_lists`.** It says how many places and publishes nothing.
- [ ] **Step 7: Compare,** as "The first clean list" in the runbook says: two dry runs and `compare-builds`, on the VPS through `on-vps.sh`. Show Lucas the numbers and 30 examples, in the chat only, never in a file: some may be homes.
- [ ] **Step 8 (A4, A5): See that the testers have an app with the new credits,** at least 1.53.0 for joined places. Then set `CLEAN_LISTS`. Start **UK places** without `first_list`: it must refuse only because it is the first.
- [ ] **Step 9 (A6): Publish** with `first_list`. The list must be at most seven days old.
- [ ] **Step 10: Look.** `/places/current` names the new version and `countries.GB`. On a simulated iPhone: a shown place, one that is search only, one that was joined, and a menu of a chain. Then run `same_lists` once: it proves that taking a place away at once works, with the real bucket.

**Undo:** `use` with the version before, then `CLEAN_LISTS` to `no`.

## Stage B: websites

### Task 4: The words about the bot (pull request)

**Needs yes:** B1. **Files:** `server/src/bot-page.ts`, `server/test/bot-page.test.ts`.

- [ ] **Step 1: Write the failing test:** the page has `again a few days later if it didn’t open`, `closed for good, so that we can take it off our map` and `gives opening hours`.
- [ ] **Step 2: Run** `npx vp test run test/bot-page.test.ts`. Expected: FAIL. **Step 3:** put in the words above, exactly. **Step 4:** Expected: PASS. Commit as `docs(server): say what else the website check looks for`. Look at it on the test server, in dark and light. It must be live before tasks 7 and 8 start anything.

### Task 5: Copy the check, without a place to write (pull request)

**Files:** Create `place-cleaner/src/web/*.ts` and their tests, copied from `place-data/`. Modify `src/tidy.ts` (export `siteOf`), `test/apart.test.ts`, `docs/place-cleaner.md`.

**Interfaces:**

```ts
/** One line of input. Menus are looked for only where we want them: not in Sweden. */
export type Asked = { url: string; whose: Whose[]; wantsMenu: boolean };
/** One line of output, between {"day":"2027-01-21"} and {"done":true}. */
export type Look = { url: string; found: "works" | "refused" | "gone" | "failed" | "unsafe" | "unsure";
  to?: string; menu?: string; isMenuUnsure?: true; why?: string };
export const wallsHold: (tries: { host: string; port: number }[]) => Promise<boolean>;
```

- `check.ts` reads `Asked` lines from standard input, writes `Look` lines to standard output, and only counts to standard error: never an address or a word of a page. Options `--minutes 180` and `--at-once 20`.
- `lanesOf`, `openAll`, `looker`, `getOnce`, the robots rules and all menu rules come over unchanged. `linksOf` and the reading of Overture don't: the list of websites comes in.
- **The crash of Node 24:** copies use `webAddress` from `src/tidy.ts`, which never changes a URL. `place-data/src/links.ts` still does `url.hash = ""` and can end the whole program on some names. No file in `src/web/` may set a part of a URL.
- `walls.ts` tries `169.254.169.254:80` and port 22 of the container's own gateway. If either answers, even by refusing the connection, `check.ts` ends with 3 before it opens anything.

- [ ] **Step 1: Write the failing tests:** the copied ones for `look`, `lanes`, `robots`, `menu-link` and `deeper`, and:

```ts
test("no file of the check sets a part of a URL", ...);        // /\.(hash|search|hostname|href)\s*=[^=]/
test("a name that makes Node crash is left out, and the rest goes on", ...); // in a child process
test("only the check's own files, tidy.ts and htmlparser2 are used", ...);   // walks the imports of check.ts
test("it stops before the first website when a wall is open", ...);          // exit 3, only the first line written
test("what the check says of itself has no address in it", ...);
test("sites that asked us to stay away are the same in both projects", ...); // reads place-data's file as text
test("without wantsMenu only one page is opened", ...);
```

- [ ] **Step 2: Run** `scripts/on-vps.sh npm --prefix place-cleaner test`. Expected: FAIL. **Step 3:** implement. **Step 4:** PASS. Commit as `feat(place-cleaner): check websites without a key or a folder to write in`.

### Task 6: A part each day, and what we learn (pull request)

**Files:** Create `place-cleaner/src/websites/{asked,part,learn,command}.ts` and tests. Modify `src/evidence.ts`, `src/clean.ts`, `src/clean-list.ts`, `package.json` (`websites`), `place-data/src/clean-list.ts`, `publish-lists.ts`, `publish.ts`, and tests.

**Interfaces:**
- `npm run websites -- plan` writes `out/websites/part.ndjson`. When Overture has a new release, it first reads all websites with `collect` and `tidy` into `out/websites/asked.ndjson.gz`.
- `npm run websites -- learn` reads `out/websites/looks-DAY.ndjson` and brings `out/websites.json` up to date.
- `WebsiteMemory` gets `looked?: string`, the last day somebody opened it.
- `partFor(all: Asked[], memory: WebsiteMemory, today: string, most = 12_000): Asked[]`, in this order:
  1. Never looked at, and not in the memory.
  2. Failed, not dead yet, and looked at two days ago or longer. This is the second try that decides.
  3. Looked at 28 days ago or longer, longest first. The 198,000 from the old `websites.json` have no day: each gets one of 28 by a hash of its address, so about 7,100 a night.
- `learn` takes each look only if its day is later than `looked`. So the same file twice, or an old one after a new one, changes nothing.
- **A night doesn't count at all** when: the first or last line is missing; a line isn't one we asked for or isn't well formed; or more than 45% of at least 200 websites that weren't in trouble before now fail. The rules for each answer are those of `after` in `place-data/src/websites.ts`.
- **Hand-over:** the new file is written beside the old one and renamed. The one before stays as `websites.before.json`.
- **In the cleaning:** `collect` copies `websites.json` to `out/GB/websites.json`, and all later stages read that copy. So a night's work can't break a run that is going.

| What the cleaning finds | What it does |
|---|---|
| A file that can't be read | Uses `websites.before.json`, and says so. If that is broken too, it stops. Nothing is handed over |
| No look for more than 10 days | Goes on with the last good links. `about.json` has `websitesLooked`, the newest day |
| `websitesLooked` older than 10 days, seen by the publisher | Publishes, then fails the run, so that an issue opens. A list without the field says nothing |

- [ ] **Step 1: Write the failing tests.**

```ts
test("new ones come first, then second tries, then the oldest", ...);
test("one that failed yesterday waits, and one that failed two days ago doesn't", ...);
test("all of the old memory has had its turn after 28 days", ...);
test("the same night twice, or in the wrong order, changes nothing", ...);
test("a night in which our network failed changes nothing", ...);     // 60% of the good ones fail
test("dead ones that are still dead don't make a night look bad", ...);
test("a line about a website that we didn't ask for spoils the night", ...);
test("__proto__ and constructor are only addresses", ...);
test("a run goes on with the websites it started with", ...);         // websites.json changes after collect
test("old looks still publish, and then the run fails", ...);         // place-data
```

- [ ] **Step 2: Run both projects' tests.** Expected: FAIL. **Step 3:** implement. **Step 4:** PASS. Commit as `feat(place-cleaner): check a part of the websites each day`, and place-data's part by itself.

### Task 7: The walls and the timer (pull request, then server step)

**Needs yes:** B2, B3, B4. **After** task 4 is live and `CLEAN_LISTS` is `yes`, so that no website is opened by both.

**Files:** Create `vps/websites.sh`, `placesweb.slice`, `places-websites.service`, `places-websites.timer`. Modify `vps/set-up.sh` (`--websites`, `--remove-websites`, the new split, `--remove`), `scripts/on-vps.sh` (2496 MiB), `test/walls.test.ts`, `docs/place-cleaner.md`, `docs/outside-services.md`.

```ini
# placesweb.slice. No dash in the name: that would put it inside another group.
[Slice]
IPAddressAllow=127.0.0.11
IPAddressDeny=0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 168.63.129.16 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/3 ::/0
```

- **Finding names:** the container gets `--dns 1.1.1.1 --dns 8.8.8.8`. It asks Docker at `127.0.0.11`, and Docker asks those two. The VPS's own name server stays blocked. Not a filtering service such as Quad9: it says "no such name" for sites it dislikes, and we would call them gone for good. Both services then see which public websites we look up. That goes in `docs/outside-services.md`.
- **The container:** `docker run --rm --interactive --name places-web --network places-web --cgroup-parent placesweb.slice --memory 1024m --memory-swap 1024m --cpus 0.25 --cpu-shares 128 --pids-limit 128 --user 65534:65534 --cap-drop ALL --security-opt no-new-privileges --read-only --log-driver none`, and `src/`, `node_modules/` and `package.json` read-only. Never `out/`. The network has `com.docker.network.bridge.enable_icc=false` and no IPv6.
- **One night, `websites.sh`:** `plan` in the container `places-work`; the check, with `part.ndjson` on its input; `learn` in `places-work`. The output goes through `head -c 20000000`, written as the user `places` to `looks-DAY.part`, and gets its name only when all of it succeeded. If `places-work` is busy it waits up to two hours, then leaves the night out. Before it starts, each folder it mounts must be its own real path.

- [ ] **Step 1: Write the failing test:** every network in `notPublic` of `src/web/safe-get.ts` is in `placesweb.slice`, and the only one let through is `127.0.0.11`.
- [ ] **Step 2: Implement, run the tests and `shellcheck`,** commit as `feat(place-cleaner): a walled-off container for the website check`, merge.
- [ ] **Step 3: The new split.** Before anything changes: `docker stats` during a run, and free memory. `check_memory` counts all four. Then `set-up.sh --dagster`, and one full run in Dagster with 3008 MiB. It must give the same list.
- [ ] **Step 4: The wall, with proof both ways.** From a container **without** the slice, in the same network: `169.254.169.254:80` and the gateway's port 22 answer. This shows that the test can fail. **With** the slice: both refused, a neighbour container and Dagster refused, `https://example.com` opens, and a name that doesn't exist says so. Then again after `firewall-cmd --reload`. **If the slice doesn't hold, stop and go back to Lucas** with the `DOCKER-USER` way.
- [ ] **Step 5: Look from inside:** no `/data`, no key, no Docker socket, nothing writable but memory.
- [ ] **Step 6: A small night by hand,** `--most 200`, then a whole one. Note minutes, memory, how busy, and the share that fails, beside December's from GitHub. A share more than 5 points higher means that websites treat this machine differently: look before going on.
- [ ] **Step 7: Switch on the timer.** After three nights: three files, `websites.json` changed, and `free` as before. At the VPS's next restart see that Dagster and the timer are back. We don't restart it for this: his other programs run there.

**Undo:** the timer off. The last good links stay. For good: `set-up.sh --remove-websites`.

### Task 8: "We have closed", and whose page it is (pull request)

**Needs:** task 4 live. This fills `saysClosed`, `saysShop` and `isAbout`, which are read today and never written.

**Files:** Create `src/web/signs.ts`, `test/signs.test.ts`. Modify `src/web/{page,look,check}.ts`, `src/websites/learn.ts`, `docs/place-cleaner.md`, `docs/adr/2026-12-28-links-of-places-are-checked-once-a-month.md`.

- `Look` gets `saysClosed?: true`, `saysShop?: true` and `isAbout?: number[]`: **places in the `whose` that we asked with, never words from the page.** `learn` turns the numbers into our own IDs. A number that isn't in the list spoils the night.
- `saysClosed`: `words.en.closed`, in text that people can see, on a page of the site itself, **only when one place has this website** and the page names it or its postcode.
- `saysShop`: opening hours or "visit us", **and** the place's own postcode on the same page. It can put a possible home back on the map, so it is strict. A home in the register stays off whatever the page says.
- **A night with more than 2% "closed" doesn't count,** so a tricked check can't empty the map. The 3% rules of the cleaner and the publisher come after it.

- [ ] **Step 1: Write the failing tests:** "We have now closed for good." counts; "our Leeds branch has closed for good", "closed for good on Mondays", and the sentence in a comment or script don't; a website of two places never counts; a postcode without hours isn't a shop; `isAbout: [7]` with two places spoils the night; 3% closed changes nothing.
- [ ] **Step 2: Run, implement, run.** FAIL, then PASS. `learn` keeps the three out of `websites.json` until `areSignsRead` in `learn.ts` is `true`, and it starts as `false`. Commit as `feat(place-cleaner): see when a website says that the place has closed`.
- [ ] **Step 3: After two weeks, read them:** 100 random "closed" and 50 "shop", in the chat's scratch folder only. At most 2 of the 100 may be open, and none of the 50 may be a home. Then a second pull request sets it to `true`. Otherwise mend the words and read 100 others.

## Stage C: seeing it

### Task 9: The tunnel, the login and Dagster's own network (pull request, then server step)

**Needs yes:** C1 to C4. **Files:** `vps/set-up.sh` (`--tunnel`), `docs/place-cleaner.md`, `docs/runbook.md`, `docs/outside-services.md`.

- Dagster and `places-tunnel` share the network `places-page`, and nobody else is in it. **This ends two debts:** Dagster on Docker's default network, and its page on `127.0.0.1`, where another page in the browser could press its buttons. `check_dagster` then asks from inside the container. In an emergency `ssh -L` to the container's own address still works.
- `places-tunnel`: `cloudflare/cloudflared` by digest, version 2026.11.0 or later and at least two weeks old. `tunnel --no-autoupdate run --token-file /run/tunnel-token`. Read-only, no rights, no other folder, 128 MiB, restarts by itself.

- [ ] **Step 1: Write the pull request,** with `shellcheck`. Commit as `feat(place-cleaner): show Dagster through a tunnel with a login`.
- [ ] **Step 2 (C4): Move Dagster.** Port 3070 is gone from `ss`, a run works, and from `places-web` and from a container in the default network it can't be reached.
- [ ] **Step 3 (C2): The login first.** Lucas makes the application for `places.lucasgomes.dev`, all paths, with one rule: allow his address. No bypass, no other rule. Session 24 hours, `SameSite` Lax, `HttpOnly` on, binding cookie on, signing `RS256`. If this account has no Zero Trust yet, he chooses the free plan and gives the payment details himself. Read it back with `cf zero-trust access applications get`: exactly one rule.
- [ ] **Step 4 (C1): The tunnel without an address.** He types its key. It says "healthy", and leads nowhere.
- [ ] **Step 5 (C3): The address,** to `http://places-dagster:3070`, with "Protect with Access", the team and this application's tag in the same step. Read the tunnel's configuration back: `access.required` is `true`, and everything else ends in `http_status:404`.
- [ ] **Step 6: Try to get in without the login.** `curl` for `/`, `/graphql` (also POST), `/server_info`, `//graphql` and `/x/../graphql`: each gives the login page or a refusal, never a word of Dagster. From another page, a form that posts to `/graphql` starts no run. Another email address gets no code that works. A request straight to the tunnel's own `cfargotunnel.com` name gives nothing.
- [ ] **Step 7: Lucas opens it on his phone** and starts nothing.

**Undo:** delete the address first, then the container, then the login. Never the login first.

## Stage D: by itself

### Task 10: Code from `main`, and the month without anyone (pull request, then server step)

**Needs yes:** D1, D2. After one full month in which stages A and B worked.

**Files:** Create `vps/code-from-main.mjs` and a test. Modify `dagster/definitions.py`, `dagster/test_definitions.py`, `src/clean.ts` and `src/websites/command.ts` (`PLACES_OUT`), `vps/websites.sh`, `vps/set-up.sh`, `docs/place-cleaner.md`, and an ADR, `the-vps-offers-lists-and-checks-websites.md`.

- `websites.sh` starts with `code-from-main.mjs` in `places-work`: it asks GitHub for the newest commit of `main`, without a key, downloads that very commit, keeps `place-cleaner/` and `.nvmrc`, runs `npm ci --ignore-scripts --omit=dev`, and puts it in `/data/places/code/COMMIT`. Last it writes the commit into `code/current`. If anything fails, the code of the day before stays. It keeps three.
- Dagster has no npm, so it only reads `code/current`. **`collect` notes the commit in `out/GB/code`, and the later stages of that run use the same one.** If `dagster/` or `.nvmrc` in it differ from what runs now, `collect` stops and says to run `set-up.sh --dagster`.
- `PLACES_OUT` stays `/data/places/work/place-cleaner/out`, so nothing has to move. `about.json` names the commit without `-dirty`.
- A new dataset `send` after `hand_over`, for each country. A failed `is_safe` keeps it from starting. Only then does Dagster's container get the inbox key, read-only.
- `every_month` becomes `DefaultScheduleStatus.RUNNING`.

- [ ] **Step 1: Write the failing tests:** a commit that isn't 40 hex characters is refused; a download that is cut off leaves `current` alone; a run keeps its code when `current` changes; `send` doesn't start after a refused list; `send` never shows a key; the schedule is on.
- [ ] **Step 2: Run** both test suites through `on-vps.sh`. FAIL, implement, PASS. Commit as `feat(place-cleaner): run each month by itself, with the code from main`.
- [ ] **Step 3 (D1): One night,** then see the commit in `code/current`.
- [ ] **Step 4 (D2): Start `clean_country` once by hand,** with the list in the inbox at the end. Stop it halfway once, and go on: the list has the same places as without the stop.
- [ ] **Step 5: Wait for the 26th,** then the 28th. Nobody touches anything.
- [ ] **Step 6: The test that matters most:** the next month, with Lucas's yes for that day, stop `places-dagster` before the 26th. On the 28th an issue must open and phones must notice nothing. Then start it, run it and publish: the issue closes itself.

**Undo:** the schedule off on Dagster's page. By hand, as in stage A.

### Task 11: Take the old check away (pull request)

**Needs yes:** D3. **After** one month in which the new way worked from end to end.

**Files:** `.github/workflows/places.yml` (the job `websites`, `skip_websites`), `place-data/src/` (`check-websites`, `look`, `lanes`, `robots`, `page`, `deeper`, `menu-link`, `safe-get`, and what only they use), their tests, `docs/place-data.md`, `docs/runbook.md`, `docs/outside-services.md`, the ADR about checking links.

- [ ] **Step 1:** Take them out. Keep `chain-menus.ts`, `owners-wishes.ts` and `websites.json` in the bucket: going back to the old way still needs the last good links.
- [ ] **Step 2:** `node --test` for what is left, then `actionlint`. A run with `try_lists` works. Commit as `refactor(place-data): websites are checked on the VPS now`.

## What can go wrong, and who notices

| What | Who notices, from outside | What phones get | What to do |
|---|---|---|---|
| The VPS is off, or the run of the 26th never started | The job of the 28th: the list is missing or over seven days old. The monthly issue opens | The last list | Start the VPS, run it, start **UK places** |
| The job on GitHub itself never starts | **Nobody.** GitHub may drop a planned run, and [stops them after 60 days without activity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows). As today | The last list | Look at the Actions tab after a quiet spell |
| The timer has stopped, or each night is refused | The publisher: `websitesLooked` is over 10 days old. Places go out, then the issue opens | New places, last good links | `journalctl -u places-websites` |
| The website check was tricked | Its answers can only be about what we asked. Then: 45%, 2%, 3% and 5% rules | At worst a few wrong links or missing places | Go back with `use`, delete that night, correct by hand |
| **The inbox key leaked** | Maybe nobody. A stranger's list must pass the checks. A newer junk list makes the 28th fail | The last list, or a list with a few changed links | New key first, then delete the old one. Look at every folder in `lists/` that Dagster doesn't know. With the VPS's key, copies of the memory could have been read too: possible homes, nothing about users. With GitHub's key only the lists could |
| **The tunnel key leaked** | Cloudflare's page shows a second connection | No change | Rotate it with "Also disconnect existing replicas". Someone could show Lucas a false Dagster until then |
| **The tunnel is set up wrongly,** the login is gone | The other check, in `cloudflared`, still refuses. Nobody is told | No change | Delete the address. Task 9, step 6, after every change there |
| The wall is open after an update of the VPS | The check tries it each night and stops. Then as "the timer has stopped" | Last good links | Task 7, step 4 |
| Someone fills the inbox | The bill: above 10 GB each GB costs about 2 cents a month | No change | Delete the key. The locks hold the junk for up to 30 days unless they are taken off |
| A bad change is merged to `main` | The checks on its pull request, `is_safe`, and the publisher | The last list | Revert it. The next night takes the revert |

## Going back, stage by stage

| Stage | How | What is lost |
|---|---|---|
| A | `use` with the version before, `CLEAN_LISTS` to `no`, both keys deleted | The cleaning. The 28th takes Overture's places again, and GitHub opens the websites again |
| B | Timer off, `CLEAN_LISTS` can stay `yes` | Links grow old. Set `CLEAN_LISTS` to `no` to have GitHub check them, until task 11 |
| C | Address, container, login, in this order | Only the view |
| D | Schedule off | Someone starts it by hand |

Everything on the VPS: `set-up.sh --remove`. **It also deletes the memory.** The copy in `places-memory` is then the only one, and it goes after 45 days.

## Rough effort

In work sessions of an agent, with its review. No person builds, but Lucas is needed for keys, the login and each yes.

- **Tasks 1, 2, 3, 8 and 9:** 1 each. Task 3 takes more if the comparison shows something, and task 8 half of one more two weeks later.
- **Tasks 5, 6, 7 and 10:** 1 to 2 each. In task 7 the wall is the unknown.
- **Tasks 4 and 11:** less than 1 each.
- **Waiting, not work:** three nights in task 7, two weeks in task 8, a month before task 10 and one before task 11.

## Honest limits

- **A few changed links can still slip through** if someone takes over the VPS or a website lies. The limits count thousands, not single places.
- **Two debts are only moved:** a list that is a little wrong each month passes all comparisons, and nobody is told when GitHub's job doesn't start.
- The VPS is one machine at one address. A website that dislikes it looks dead after two tries, within days instead of two months. Second tries come from the same address.
- `websites.json` doesn't say when a website turned us down, so such a one still counts as working. This plan doesn't change that.
- 7,100 websites a night at 0.25 core is a calculation: 198,000 took one of GitHub's machines 125 minutes. Task 7 measures it. For Sweden we don't know how many websites there are.
- Whoever is root on the VPS, or controls Docker there, can read everything here, the keys too. The walls are between our containers.

## Open questions for Lucas

1. **Memory:** keep 7 GB with the new split (our pick), or 8.0 GB at once?
2. **The build for the credits (A4):** make one for it, or wait for the next shared build? Our pick is to wait, if that comes before 20 January.
3. **Sweden's websites:** may they go out a few days after Sweden's places, if there isn't time for a first round?
4. **The address:** is `places.lucasgomes.dev` right?
5. **Task 10, step 6:** may we stop Dagster once on purpose, to see that the issue opens?

## What differs from the spec

The spec has one bucket for lists and memory. Here they are apart, so that GitHub's key can't read about possible homes.

The spec saves the memory once the list is in the inbox. Here `hand_over` saves it, as built, and `send` follows. A failed `send` is simply repeated, and running a month again gives the same memory. The website container is stricter than the spec: it has no folder to write in at all.
