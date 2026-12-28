# Meals Together Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tagging someone you share meals with shows them that meal, and they can say they weren't there.

**Architecture:** Sharing meals is a second, separate yes on the pair that already shares scores. Both yeses give the pair an `agreement` key. A visit names who sees it in a new optional field, `sharedWith`, with that key. The server files those in `meal_people` and shows a meal through one rule, `maySeeMeal`. The phone keeps the meals it was given, like lists.

**Tech Stack:** Cloudflare Worker, Hono, D1; Expo, React Native, SQLite.

**Spec:** `docs/superpowers/specs/2026-12-27-people-you-eat-with-design.md` (part 4), and set 2 of `2026-12-27-people-you-eat-with-privacy-words.md`.

**Two pull requests:** the server (tasks 1 to 6, branch `meals-server`, from `main`), then the app (tasks 7 to 12, branch `meals`, on top of `eat-with-scores`).

## Global Constraints

- Words: "Share meals with Ana", "Sharing meals", "Stop sharing", "Meals together". Never friend, follow, connection or link.
- The privacy page has set 2 word for word before anything ships.
- Whoever shares scores today is asked again before any tag shares a meal.
- Never given: price, a note without `noteShared`, the lists it is in, names of people who don't share meals with the author.
- At most 20 people tagged in a visit. No switch to hide a meal.
- `forOthers` for lists doesn't change. Dish ratings stay private there.
- Migration 0039 must suit the code that runs before it. New visit fields are optional.
- Not in this part: "Add how it was", joined meals, "Same meal?" (part 5).

## Decisions the spec leaves open

- **`sharedWith` is `[{ id, name, agreement }]`.** `name` is the exact text in `people`. If an older app takes the name off, the entry no longer counts.
- **`agreement` is a random key, made when the second of the two says yes to meals.** Stopping deletes it with the pair. Agreeing again makes a new one, so no old meal comes back without a new yes.
- **Someone who blocked another guest** is counted, not named, for that guest.
- **"I wasn't there" lowers the count too,** because that name was wrong.
- **The notification** goes only for a visit of today or the two days before, and once for each meal. Sharing 12 earlier meals stays quiet.
- **An invite, request or yes from an app that doesn't say `meals: true`** is about scores only.

## Review Focus

1. Sharing stops and starts again: no earlier meal shows until its author shares it again.
2. An older app edits a tagged visit: removing the name stops sharing, and any other edit keeps it.
3. A guest blocks another guest, or the author is suspended: nobody sees what they shouldn't, also through photo and face addresses.
4. A tag made without signal, for someone who stopped sharing meanwhile: it is saved in the diary and shared with nobody.
5. A meal with 20 people and 6 photos, and a person with 1,000 meals: pages stay quick, at most 25,000 rows read for one answer.

---

### Task 1: The second yes (server)

**Files:** Create `server/migrations/0039_meals.sql`. Modify `server/src/sharing.ts`, `server/src/safety.ts`, `server/test/migrations.test.ts`. Test `server/test/sharing-meals.test.ts`.

**Produces:** `sharesMeals(one: string, other: string): string` in `safety.ts`. `GET /sharing` people gain `meals: { mine: boolean; theirs: boolean }` and `agreement: string | null`. `requests` gain `meals: boolean`. `POST /sharing/look` gains `meals: boolean`. `PUT /sharing/people/:person/meals` answers 204, or 404 `no_person`.

- [ ] Write failing tests: "is asked again, although they share scores"; "starts once both said yes, with one key for both"; "an invite from an older app is about scores only"; "a yes from an older app to a newer invite is about scores only"; "a new key after stopping and agreeing again"; "one yes shows the other that they are asked".
- [ ] Run `npx vp test run test/sharing-meals.test.ts`. Expected: FAIL, 404 and missing fields.
- [ ] Migration: `sharing.meals`, `sharing_links.meals`, `sharing_requests.meals` (`INTEGER NOT NULL DEFAULT 0`), `sharing.agreement TEXT`; table `meal_people (person_id, visit_id, other_id, not_there, added_at)`, primary key on the first three, foreign key to `diary` with cascade, index on `(other_id, person_id, visit_id)`; `devices.meals INTEGER NOT NULL DEFAULT 0`.
- [ ] Implement. Whenever a yes is written, one more step in the same batch sets the same new key on both rows if both have `meals = 1` and no key.
- [ ] Tests pass, with `sharing.test.ts` and `migrations.test.ts`. Commit `feat(server): let two people agree to share meals`.

### Task 2: Filing who a meal is shared with (server)

**Files:** Create `server/src/meals.ts`. Modify `server/src/diary.ts`, `server/src/safety.ts` (stop and block). Test `server/test/meals.test.ts`.

**Consumes:** `sharesMeals`. **Produces:** `fileMeals(db, personId, ids): D1PreparedStatement[]`.

- [ ] Failing tests: "a tag with today's key is filed"; "not with an old key, a name that isn't on the visit, or someone who doesn't share"; "an older app that takes the name off stops it"; "an edit that keeps the field keeps it"; "a deleted visit goes"; "at most 20"; "stopping and blocking delete them both ways"; "wasn't there stays when the visit changes".
- [ ] Implement as `fileInLists` does: delete what the visit no longer names (never `not_there = 1`, unless the visit is deleted), then insert what is new. Runs in the batch of `POST /diary/changes`. A malformed `sharedWith` shares with nobody and never stops the visit from being saved.
- [ ] Tests pass with `diary.test.ts`. Commit `feat(server): note who a meal is shared with`.

### Task 3: Seeing a meal (server)

**Files:** Modify `server/src/meals.ts`, `server/src/safety.ts`, `server/src/lists.ts` (`know`), `server/src/log.ts`, `server/src/index.ts`. Test `server/test/meals.test.ts`.

**Produces:** `maySeeMeal`, on the visit in `diary` for person `?1`. `GET /meals?person=&after=` answers `{ meals: [{ personId, id, body, guests: [{ id, name, photo }], others: number, hiddenPhotos? }], more }`, 200 to a page. `GET /meals/:person/:visit/photos/:photo`. `PUT /meals/:person/:visit/not-there` answers 204, or 404 `no_meal`. `forGuests(text)` gives `forOthers` plus `dishRatings`.

- [ ] Failing tests: "gives place, day, score, dishes, ratings and photos"; "never the price, a private note, lists, or a name that doesn't share"; "guests who don't share with each other are named"; "two who blocked each other aren't"; "nothing while either is suspended"; "goes at once after not there, and the count goes down"; "a reported meal hides"; "a photo and a face open only for those at the meal"; "a place added by hand is in it"; "reads at most 25,000 rows for a page of 200 meals with 5 guests".
- [ ] Implement. Every query uses `maySeeMeal`. Addresses hold only random IDs. Add the routes to `docs/our-own-address.md`.
- [ ] Commit `feat(server): show a meal to those who were tagged`.

### Task 4: Photos and reports (server)

**Files:** Create triggers in `0039_meals.sql`. Modify `server/src/photo-checks.ts` (`claim`), `server/src/reports.ts`, `server/src/hold.ts`, `server/src/safety-actions.ts`. Test `server/test/photo-checks.test.ts`, `server/test/reports.test.ts`.

- [ ] Failing tests: "a photo of a meal waits for its check"; "one added later too"; "is checked although it is in no list"; "a reported meal keeps what its guests could see, with ratings"; "taking a reported visit down takes it from meals too".
- [ ] Implement: `meal_added_checks` after insert on `meal_people`, and `photo_added_checks` made again to cover meals.
- [ ] Commit `feat(server): check the photos of meals, and keep what is reported`.

### Task 5: "Sam added a meal with you" (server)

**Files:** Modify `server/src/notices.ts`, `server/src/meals.ts`, `server/src/diary.ts`. Test `server/test/notices.test.ts`.

- [ ] Failing tests: "names the person and nothing else"; "only for a new tag, on a visit of the last three days"; "only to a phone that wants them"; "within the day's limits".
- [ ] Implement: a fourth kind, `meals`. The title is "TasteDiary", the body "Sam added a meal with you". It opens Sam's page.
- [ ] Commit `feat(server): tell someone about a meal with them`.

### Task 6: Privacy words and docs (server)

**Files:** Modify `server/src/privacy-page.ts`, `docs/privacy-promises.md`, `docs/architecture.md`, `server/test/privacy-page.test.ts`. Create `docs/adr/2026-12-27-tagging-someone-shares-the-meal.md`.

- [ ] Put set 2 on the page word for word, with a test for each paragraph. Say what each promise rests on. The ADR says what it replaces in "Dishes and people are names on a visit" and "Dish ratings are private".
- [ ] `npm run check` in `server/`. Expected: 0. Independent review of the server branch, one fix pass, pull request.

### Task 7: Fields on the phone (app)

**Files:** Modify `app/src/db.ts` (last step), `app/src/records.ts`, `app/src/places.ts`, `app/src/sharing.ts`. Test `app/test/records.test.ts`, `app/test/sharing.test.tsx`.

**Produces:** `SharedWith = { id: string; name: string; agreement: string }`; `Visit.sharedWith: SharedWith[]`; `sharesMeals(sharer): boolean`; `agreeToMeals(id)`.

- [ ] Failing tests: a visit goes to the account and back with the field; an unknown field that waited is read after the update; a new sign-in to another account clears it, as `lists`.
- [ ] Implement. The database step asks for the whole diary again, as `note_shared` did.

### Task 8: Agreeing to meals (app)

**Files:** Modify `app/src/app/together.tsx`, `app/src/app/with.tsx`, `app/src/ui/share-scores.tsx`, `app/src/ui/request-card.tsx`.

- [ ] Failing tests: the page has the spec's words for meals; someone who shares scores sees "Share meals with Ana" and what is new about it; an invite about scores only shows the words for scores; "Stop sharing" says that meals go too.

### Task 9: Tagging (app)

**Files:** Modify `app/src/ui/people-part.tsx`, `app/src/ui/visit-form.tsx`, `app/src/places.ts`.

- [ ] Failing tests: the line "Ana and Tom will see this meal", and "Only you see Grandma's name"; saving writes `sharedWith` for those only; taking Ana off takes it out; sharing a note can be chosen for a tagged visit in no list; voice and drafts do the same.

### Task 10: Earlier meals (app)

- [ ] Failing tests: after both agreed, "Share 12 earlier meals with Ana?" starts at none, shows the list, and shares only those ticked, each with `noteChange`.

### Task 11: Seeing meals (app)

**Files:** Create `app/src/meals.ts`, `app/src/app/meal/[person]/[visit].tsx`, `app/src/ui/meal-*.tsx`. Modify `app/src/app/with.tsx`.

- [ ] Failing tests: "Meals together" on Ana's page has both people's meals, newest first; the meal's page has cups, faces, dishes with ratings, photos, "and 1 other"; it works for 20 people; without signal it shows the last answer; it goes when sharing stops; report works.
- [ ] "I wasn't there" asks first, then the meal goes at once.

### Task 12: Notifications and docs (app)

- [ ] A switch "Meals with you" in Notifications, off for someone who has them all off. A tap opens the person's page. Update `docs/spec.md`, `docs/architecture.md`, `AGENTS.md`.
- [ ] `npm run check` in `app/`. Independent review, one fix pass, pull request that says what wasn't seen on an iPhone.
