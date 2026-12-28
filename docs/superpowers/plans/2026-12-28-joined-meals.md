# Joined Meals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone tagged in a meal can add how it was for them, and everyone there sees one meal with each person's score.

**Architecture:** What Ana adds is an ordinary visit in her diary, with one new optional field, `joins`, that names the meal. The server files it in `meal_parts` and gives it to those at the meal through one rule, `maySeePart`. The phone puts the parts together, so a visit that is part of a meal never shows as a second one.

**Tech Stack:** Cloudflare Worker, Hono, D1; Expo, React Native, SQLite.

**Spec:** `docs/superpowers/specs/2026-12-27-people-you-eat-with-design.md` (part 5), and screen 8 of `people-you-eat-with-mockup.html`.

**One pull request.** Merging puts the server live. The app follows with the next TestFlight build.

## Global Constraints

- Words: "Add how it was", "Same meal?", "Meals together", "Not yet", "What everyone had". Never friend, follow, connection or link.
- Never joined without a yes.
- Never given: price, a note without `noteShared`, the lists a visit is in, names of people who don't share meals with the author.
- Two cups: yours and the other person's. With three scores or more, the second is everyone's average, yours included.
- Dishes: most people first, four, then "See all". Names: up to three, then "and 5 others".
- `forOthers` for lists doesn't change.
- Migration 0041 must suit the code before it. The new visit field is optional. The phone's step asks for the whole diary again.
- Lucas approves the new privacy words before this is merged.

## Decisions the spec leaves open

- **`joins` is `{ person, visit, agreement }`,** whose meal, which visit, and the key the two have. As with tags, agreeing again doesn't bring it back.
- **Tags stay as they are.** Ana's visit still names Sam and shares with him. So an older app shows it as a meal of its own, and taking it out of the meal loses nothing. The phone leaves out a meal that is part of another it shows.
- **A visit is a meal or a part, never both.** The server refuses to join a meal that is itself a part, and a visit that has parts. The first of two that join each other wins, and the phone ignores `joins` on a visit that has parts.
- **One part for each person.** If two phones each joined one, the first filed counts.
- **"Same meal?" is asked** about a meal you were tagged in and a visit of yours at the same place that day, also when yours doesn't tag them. It is asked on their page and on the meal's. A no is kept on this phone.
- **Once you added yours,** "Change how it was" replaces "I wasn't there". The menu has "Take mine out of this meal".
- **When the author deletes the visit or takes the tag off,** the meal ends for that person. Their own visit stays in their diary.
- **The notification** for a joined visit says "Ana added to a meal with you", under the same switch and limits. It still names Ana's visit, which an older app can open.

## Review Focus

1. Two people join each other's visit at the same time: both still see one meal with both scores.
2. A guest who blocked another, or was suspended or reported: no score, dish, photo or face of theirs, also by address.
3. Sharing stops, or "I wasn't there" after adding: the part goes from everyone else and stays in the diary.
4. An older app edits a joined visit: it stays joined.
5. A meal with 20 people who all added 6 photos and 10 dishes: one answer reads at most 25,000 rows, and the page is usable.

---

### Task 1: Filing what someone added (server)

**Files:** Create `server/migrations/0041_meal_parts.sql`. Modify `server/src/meals.ts`, `server/src/diary.ts`, `server/src/safety.ts` (`endMeals`). Test `server/test/meal-parts.test.ts`.

**Produces:** table `meal_parts (person_id, visit_id, author_id, meal_id, taken_out, added_at)`, key on the first two. `fileParts(db, personId, ids): D1PreparedStatement[]`.

- [ ] Failing tests: "files a visit that joins a meal its author tagged them in"; "not with an old key, or a meal they aren't tagged in"; "not one's own"; "an edit that keeps the field keeps it, and one that drops it ends it"; "of two that join each other, the first wins"; "a deleted visit goes"; "stopping and blocking end it"; "a malformed `joins` never stops the visit from being saved".
- [ ] Implement in the batch of `POST /diary/changes`, before the last step, which `diary.ts` reads for tags. `taken_out` stays until the visit is deleted.
- [ ] `npx vp test run test/meal-parts.test.ts` passes.

### Task 2: Everyone sees one meal (server)

**Files:** Modify `server/src/safety.ts`, `server/src/meals.ts`, `server/src/log.ts` if needed. Test `server/test/meal-parts.test.ts`.

**Produces:** `maySeePart` in `safety.ts`. Each meal of `GET /meals` gains `parts: [{ personId, id, body }]`, others' only. `GET /meals/mine?after=` answers `{ meals: [{ id, guests, others, parts }], more }` for the visits this person tagged others in. The photo address opens for a part too.

- [ ] Failing tests: "the author and every guest get the part, with ratings and photos"; "never its price or a private note"; "not for someone who blocked, was suspended or reported it"; "not once its author wasn't there"; "a photo of a part opens only for those at the meal"; "one part for each person"; "20 people with 6 photos read at most 25,000 rows".
- [ ] Implement. Tests pass.

### Task 3: Photos, reports and notifications (server)

**Files:** Triggers in 0041. Modify `server/src/photo-checks.ts`, `server/src/meals.ts` (`isAMeal`, `tellGuests`), `server/src/hold.ts`, `server/src/safety-actions.ts`. Test the same file.

- [ ] Failing tests: "a photo of a part waits for its check, and one added later"; "a reported part keeps what others saw"; "taking it out hides it for good, also after an edit"; "says 'added to a meal with you'".
- [ ] Implement. All server tests pass.

### Task 4: Privacy words and docs

**Files:** `server/src/privacy-page.ts`, its test, `docs/privacy-promises.md`, `docs/our-own-address.md`, `docs/spec.md`, `docs/safety.md`, `docs/adr/2026-12-28-what-you-add-joins-the-meal.md`.

- [ ] Add to "People you share meals with": "If you add how it was to a meal you're tagged in, everyone named there sees that too." To what we keep, add "and which visits are one meal". Test both word for word.

### Task 5: The field on the phone (app)

**Files:** `app/src/db.ts` (last step), `app/src/records.ts`, `app/src/places.ts`, `app/src/sync.ts`. Tests beside those for `sharedWith`.

**Produces:** `Joins = { person: string; visit: string; agreement: string }`; `Visit.joins?: Joins`; `NewVisit.joins?`; `joinMeal(visitId: string, joins?: Joins): void`, which takes it out when there is none.

- [ ] Failing tests: goes to the account and back; an edit keeps it; what waited in `unknown` is read after the update; another account clears it; `joinMeal` calls `noteChange`.

### Task 6: One meal from its parts (app)

**Files:** `app/src/meals.ts`, create `app/src/whole-meal.ts`. Test `app/test/whole-meal.test.tsx`.

**Produces:**
- `Meal.parts: Part[]`, `Part = { personId; id; visit: Meal["visit"] }`.
- `WholeMeal = { personId; id; place; day; group: Group; others: number; parts: Part[]; mine?: Entry }`, parts with yours first.
- `useWholeMeal(person, visit): WholeMeal | undefined`, also when it is given a part.
- `useMealsWith(sharer)`: rows without doubles.
- `sameMealFor(meal, entries): Entry | undefined`, `sayNotSame(meal, entry)`.
- `dishesOf(parts): { name; people: string[]; loved: number; notAgain: number }[]`.

- [ ] Failing tests: one row when joined, from both sides; both joined each other; yours counts in the average with three; dishes grouped by name without capitals, most people first; "Same meal?" only for the same place and day, never when joined, answered no, or yours has parts; blocked people's parts go at once.

### Task 7: The meal's page (app)

**Files:** `app/src/ui/meal-details.tsx`, `app/src/app/meal/[person]/[visit].tsx`, `app/src/ui/meal-row.tsx`, `app/src/app/with.tsx`, `app/src/app/place/[id].tsx`. Test `app/test/meals.test.tsx`.

- [ ] Failing tests: two cups; a face for each with a score or "Not yet"; tapping one shows only theirs; "What everyone had" with counts; "See all 5 dishes"; "Tom hasn't added how it was."; your own shared visit opens it; "Same meal?" with yes and no; reporting one person's part; "Take mine out of this meal".

### Task 8: "Add how it was" (app)

**Files:** `app/src/draft.ts`, `app/src/app/log.tsx`, `app/src/ui/visit-form.tsx`, `app/src/app/visit/[id].tsx`. Test `app/test/meals.test.tsx`.

- [ ] Failing tests: place, day and names are filled in; the place can't be changed; "Everyone at this meal will see it" on a new visit and when changing it; saving joins it and it is in the diary; a kept draft still joins; a meal that has gone meanwhile saves as an ordinary visit; the note can be shared.

### Task 9: Check it all

- [ ] `npm run check`, `test:upgrade` and `test:main-path`. Two people on the simulator, dark and light. One independent review of the whole branch, one fix pass, pull request. Ask Lucas for the privacy words and the merge.
