# People in Your Diary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everyone you eat with gets a page that opens from their name, and "Who was there?" works however many people you know.

**Architecture:** A person is still a name on a visit (ADR `2026-12-23-dishes-and-people-are-names-on-a-visit.md`). The page is worked out on the phone from the diary's entries. Nothing is stored, sent or shared, so there is no database step, server change or new privacy promise.

**Tech Stack:** Expo Router, React Native, Jest with React Native Testing Library. No new library.

**Spec:** `docs/superpowers/specs/2026-12-27-people-you-eat-with-design.md`, step 1 of "Order of work", and the picker under "A meal together".

**Mockup:** `docs/superpowers/specs/people-you-eat-with-mockup.html`, screens 1 and 6.

## Where this fits

The design is five pieces of work. Each gets its own plan, written once the one before it has merged:

1. **This plan.** Two pull requests: the page (Tasks 1 and 2), then the picker (Task 3).
2. **Agreeing to share scores:** invites, the code to scan, requests, "Which of these are Sam?", hiding a score, stopping and blocking. Its privacy words need Lucas's yes first.
3. **"Who's eating?"** from the scores of people you share with.
4. **Meals together:** tagging shares the meal, the meal's page, "I wasn't there". Its privacy words need Lucas's yes first.
5. **"Add how it was",** joined meals and "Same meal?"

## Global Constraints

- One branch and pull request for Tasks 1 and 2 (`people-pages`), another for Task 3 (`who-was-there`). Never push to `main`.
- **Don't merge anything in `app/` until the "Features" session says its two TestFlight builds are out.** Preparing pull requests is fine.
- Run `npm run check` in `app/` before every commit. Commit only with `aicommit "<instructions>, do not push" </dev/null`, with no attribution lines.
- Never show "Share meals", "Link" or "Friends" yet: nothing can be shared until the second plan.
- Tests use made-up places and people only. So do screenshots.
- Every button is at least 44 points high and has a spoken name. Text grows with the phone's setting.
- `app/src/app/person/[id].tsx` is for accounts. Leave it alone.

## Review Focus

1. The same person written "Sam" and " sam ": one page with all the visits. (Task 1)
2. One visit that has the name twice counts as one visit. (Task 1)
3. A name with an accent, a slash, `%` or an emoji, such as "Zoë / Mum 50%": its page opens and has the visits. (Task 2)
4. The last visit with someone is deleted while their page is open under it: the page says there are no visits, and Back works. (Task 1)
5. A name typed but not added when Done, or the space outside the sheet, is tapped: it is added, as today. (Task 3)

## Files

| File | Holds |
|---|---|
| `app/src/people.ts` (new) | `visitsWith` and `oftenWith`, plain functions over the diary |
| `app/src/app/with.tsx` (new) | The page for a name, at `/with?name=Ana` |
| `app/src/ui/person-row.tsx` (new) | A row with a face, name and count that opens the page |
| `app/src/ui/initial.tsx` (new) | `Initial`, moved out of `people-sheet.tsx` because three screens now use it |
| `app/src/ui/who-with.tsx` (new) | "With Priya and Alex" on a visit, as a button |
| `app/src/ui/people-sheet.tsx` | The picker, rewritten in Task 3 |
| `app/test/people.test.tsx` (new) | Tests for all of it |

---

### Task 1: A person's page

**Files:**
- Create: `app/src/people.ts`, `app/src/app/with.tsx`, `app/src/ui/initial.tsx`, `app/test/people.test.tsx`
- Modify: `app/src/places.ts` (`peopleIn`), `app/src/app/_layout.tsx` (add `<Stack.Screen name="with" />` after `person/[id]`), `app/src/ui/people-sheet.tsx` and `app/src/ui/visit-form.tsx` (import `Initial` from its new file)

**Interfaces:**
- Consumes: `Entry`, `Person`, `useEntries()`, `countOf` from `places.ts`; `sameName`, `plainName` from `names.ts`; `FoundVisit`, `ProfileTop`, `PictureButton`, `StatusBarOverPicture`, `usePastPicture`.
- Produces: `visitsWith(entries: Entry[], name: string): Entry[]`, in the order given; the route `{ pathname: "/with", params: { name } }`; `Initial({ name, size })` from `ui/initial`.

- [ ] **Step 1: Write the failing tests** in `app/test/people.test.tsx`, saving visits with `saveVisit` as `app.test.tsx` does:

```tsx
it("finds every visit with someone, however their name is written", async () => {
  // Corner Cup 2026-03-02 with ["Sam"], Noodle Arch 2026-02-01 with [" sam ", "Priya"],
  // Pasta Corner 2026-01-05 with ["Samantha"]
  await open("/with?name=Sam");
  expect(await screen.findByRole("header", { name: "Sam" })).toBeOnTheScreen();
  expect(screen.getByText("2 visits together")).toBeOnTheScreen();
  expect(screen.getByText("Corner Cup")).toBeOnTheScreen();
  expect(screen.getByText("Noodle Arch")).toBeOnTheScreen();
  expect(screen.queryByText("Pasta Corner")).toBeNull();
});
it("counts a visit once when it has the same name twice", () => {
  // One visit with ["Sam", "sam"]
  expect(visitsWith(entries, "Sam")).toHaveLength(1);
  expect(peopleIn(places)).toEqual([{ name: "Sam", visits: 1 }]);
});
it("says so when there are no visits left with someone", async () => {
  await open("/with?name=Sam"); // then deleteVisit() of the only one, inside act()
  expect(await screen.findByText("No visits with Sam in your diary.")).toBeOnTheScreen();
  await press("Back");
});
it("opens a visit's place from someone's page", async () => {
  // Press the "Corner Cup" row, then expect the place's page
  expect(screen).toHavePathname(`/place/${placeId}`);
});
```

- [ ] **Step 2: Run them.** `cd app && npx jest test/people.test.tsx`. Expected: FAIL, `Cannot find module '../src/people'`.
- [ ] **Step 3: Implement.**
  - `visitsWith` filters on `visit.people.some((one) => sameName(one, name))`. `peopleIn` skips a name it has already counted for the same visit.
  - `with.tsx` is a `FlatList` of `FoundVisit`, so that 3,000 visits scroll well. Its header is `ProfileTop` with the name as most recently written on a visit (or the one in the address when there are none), "1 visit together" or "2 visits together", and `Initial` at size 76, then the heading "Your visits with Sam". Back works as in `person/[id].tsx`, falling back to `/`.
- [ ] **Step 4: Run them again.** Expected: PASS. Then `npm run check` in `app/`: exit 0.
- [ ] **Step 5: Commit** as `feat: see every visit with someone on a page of their own`.

### Task 2: Open it from every name

**Files:**
- Create: `app/src/ui/person-row.tsx`, `app/src/ui/who-with.tsx`
- Modify: `app/src/ui/visit-timeline.tsx`, `app/src/app/(tabs)/taste.tsx` (`Habits`), `app/src/app/search.tsx` (`Matches`), `app/src/ui/diary-answer.tsx`, `app/src/diary-search.ts`
- Test: `app/test/people.test.tsx`

**Interfaces:**
- Consumes: the `/with` route and `Initial` from Task 1; `peopleIn`, `listed`.
- Produces: `PersonRow({ person, onPress? }: { person: Person; onPress?: () => void })`, spoken as "Sam, 2 visits together", which opens the page; `searchPeople(text: string, people: Person[]): Person[]` in `diary-search.ts`; `WhoWith({ people }: { people: string[] })`.

- [ ] **Step 1: Write the failing tests:**

```tsx
it("opens the page of the one person on a visit", async () => {
  await press("With Sam");
  expect(screen).toHavePathname("/with");
  expect(await screen.findByRole("header", { name: "Sam" })).toBeOnTheScreen();
});
it("asks which one when several people were there", async () => {
  await press("With Priya and Alex");
  await press("Alex, 1 visit together");
  expect(await screen.findByRole("header", { name: "Alex" })).toBeOnTheScreen();
});
it("opens the page of the person you go out with most", async () => {
  await press("Most often with Sam, 5 visits"); // on /taste
  expect(screen).toHavePathname("/with");
});
it("finds people in the search, before visits", async () => {
  // Type "sa" with Sam, Samantha and Priya in the diary
  expect(await screen.findByRole("header", { name: "People" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Sam, 2 visits together" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: /^Priya,/ })).toBeNull();
});
it("offers someone's page when a question names one person", async () => {
  // Ask "When did I go out with Sam?"
  expect(await screen.findByRole("button", { name: "Sam, 2 visits together" })).toBeOnTheScreen();
});
it("opens the page of a name with letters that addresses use", async () => {
  // A visit with "Zoë / Mum 50% 🍜", pressed on its place's page
  expect(await screen.findByRole("header", { name: "Zoë / Mum 50% 🍜" })).toBeOnTheScreen();
  expect(screen.getByText("1 visit together")).toBeOnTheScreen();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, no button "With Sam".
- [ ] **Step 3: Implement.**
  - `WhoWith` keeps today's words, "With Priya and Alex", as one button. One person opens their page. Several open a `Sheet` titled "Who was there" with a `PersonRow` each, which closes as the page opens. The price moves to a line of its own under it. Update tests that expect them joined by a comma.
  - `searchPeople` matches when every typed word is in the name, with the same folding as `searchDiary`, and gives up to 5, most visits first. They are a section "People" above the visits.
  - `DiaryAnswer` shows one `PersonRow` under its title only when exactly one filter is a person.
  - In `Habits`, the person's row uses the same pressable row as the place's. Generalise `ToPlace` to take an `href`.
- [ ] **Step 4: Run** `npx jest test/people.test.tsx`, expected PASS, then `npm run check`, exit 0.
- [ ] **Step 5: Look at it** on a simulated iPhone with made-up data, in dark and light and with the largest text: a person's page, a visit with three people, the search and Taste.
- [ ] **Step 6: Update** `docs/spec.md` (line on search, "Your habits", and a new line "A person's page") and `CLAUDE.md`'s "Where Things Live" (`src/people.ts`).
- [ ] **Step 7: Commit** as `feat: tap a name to see your visits together`. Push, and open the pull request with the screenshots.

### Task 3: "Who was there?" for any number of people

**Files:**
- Modify: `app/src/ui/people-sheet.tsx` (rewrite), `app/src/people.ts`, `app/test/app.test.tsx` ("says who was there"), `docs/spec.md`
- Test: `app/test/people.test.tsx`

**Interfaces:**
- Consumes: `usePeople()`, `Initial`, `CheckTag`, `spokenCheck`.
- Produces: `oftenWith(people: Person[], without: string[]): Person[]`: up to 10, most visits first, and the most recent first among equals. `PeopleSheet` keeps its props, so `visit-form.tsx` doesn't change.

- [ ] **Step 1: Write the failing tests:**

```tsx
it("offers the ten people most often with you, without those already picked", () => {
  // 12 people, person N with N visits
  expect(oftenWith(people, ["Person 12"]).map(({ name }) => name)).toEqual(
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((n) => `Person ${n}`),
  );
});
it("finds anyone by typing, and adds them with a tap", async () => {
  // 12 people. "Person 1" isn't among the ten offered
  expect(screen.queryByRole("button", { name: "Person 1" })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Find or add a name"), "person 1");
  await press("Person 1");
  expect(screen.getByRole("button", { name: "Remove Person 1" })).toBeOnTheScreen();
  expect(screen.getByLabelText("Find or add a name").props.value).toBe("");
});
it("adds a new name, and takes one away", async () => {
  await fireEvent.changeText(screen.getByLabelText("Find or add a name"), "Kit");
  await press("Add “Kit”");
  await press("Remove Kit");
  expect(screen.queryByRole("button", { name: "Remove Kit" })).toBeNull();
});
it("adds what was typed when the sheet closes", async () => {
  await fireEvent.changeText(screen.getByLabelText("Find or add a name"), " alex ");
  await press("Close");
  expect(await screen.findByRole("button", { name: "With, Alex" })).toBeOnTheScreen(); // Known as "Alex"
});
it("marks a name that was only heard", async () => {
  // toCheck={["Sam"]}, people={["Sam"]}
  expect(screen.getByRole("button", { name: `Remove Sam, ${spokenCheck}` })).toBeOnTheScreen();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, `oftenWith` isn't exported.
- [ ] **Step 3: Implement**, as on screen 6 of the mockup:
  - The title is "Who was there?". One card holds a chip for each person picked (face, name, ×) and the field, which wrap together. The chips scroll inside it once they pass three lines.
  - With nothing typed: the heading "Often with you" and a sideways row of faces. Tapping one picks them.
  - While typing: up to 6 people whose name has the typed words, by `searchPeople`, as rows. `Add “Kit”` comes last, unless someone has exactly that name.
  - Under it, always: "Only you can see these names."
  - A picked name uses the spelling the diary already has. Done, Return, and closing all add what is typed, as today.
- [ ] **Step 4: Update** "says who was there" in `app.test.tsx`: `checkbox` becomes the buttons above, and the saved result, "With Priya and Alex", stays the same.
- [ ] **Step 5: Run** `npx jest test/people.test.tsx test/app.test.tsx`, expected PASS, then `npm run check`, exit 0. Then `npm run test:main-path`, which logs a visit on a simulated iPhone. Fix its steps if they use this sheet.
- [ ] **Step 6: Look at it** in dark and light, with the keyboard up, with 12 names picked, and with the largest text.
- [ ] **Step 7: Commit** as `feat: find who was there quickly, however many people you know`. Push, and open the pull request with the screenshots.
