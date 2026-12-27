# Agreeing to Share Scores Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two people who eat together can agree, once, to share scores, and either can stop, hide a place's score or block the other.

**Architecture:** The server holds who shares with whom, invites, requests and hidden places, and every query that shows one person to another uses `areApart`. The app shows it on the person's page, on a page that an invite opens, at the top of Lists, and on a place's page. Which names in the diary are the other person is worked out on the phone and kept with the link.

**Tech Stack:** Hono and D1 (`server/`), Expo Router (`app/`).

**Spec:** `docs/superpowers/specs/2026-12-27-people-you-eat-with-design.md`, and the words in `2026-12-27-people-you-eat-with-privacy-words.md`, set 1.

## Global Constraints

- Words: "Share scores with Ana", "Sharing scores", "Stop sharing". Never friend, follow, connection or link. "Meals" waits for part 4.
- An invite works for one person, once, for 14 days. At most 20 invites and requests wait. At most 20 people. A no lasts 30 days.
- The app never says whether someone has an account. Only someone in a list with you can be asked without an invite.
- An invite's address is `https://tastediary.app/together#CODE`. The design said `/with`, which is now the page for a name.
- Only the hash of a code is kept. Codes and places travel in a body, never in an address.
- Hidden places are real places, by their Overture ID. Places added by hand are never shared, so they need no hiding.
- No `app/` merge or phone build before the Features session says its builds are out. Phone tests go through its queue.

## Review Focus

1. Two people open the same invite at once: only the first gets in. (Task 1)
2. Ana asks Sam while Sam's own request to Ana waits: they share at once, and neither waits. (Task 1)
3. Someone opens their own invite: it says so, and the invite still works. (Tasks 1 and 3)
4. Sam blocks Ana with a request or invite waiting: neither can bring them together. (Task 1)
5. Someone signs in for the first time from an invite: they come back to it, and nothing is shared until they tap yes. (Task 3)

## Order

- Pull request 1, branch `share-scores-server`: Tasks 1 and 2. Safe alone, because no app asks for it yet.
- Pull request 2, branch `share-scores`, on top of `who-was-there` and the first: Tasks 3 to 6.

---

### Task 1: The server knows who shares scores

**Files:** create `server/migrations/0036_sharing.sql`, `server/src/sharing.ts`, `server/test/sharing.test.ts`; modify `server/src/index.ts`, `safety.ts` (blocking also ends sharing), `lists.ts` (`know` also takes people you share with, so they can be invited and their photo seen).

**Interfaces, all signed in except `look`:**

| Route | Body | Answer |
|---|---|---|
| `GET /sharing` | | `{ people: [{ id, name, code, photo, names }], requests: [{ id, name, code, photo }], asked: [{ id, name }], links: number, hidden: string[] }` |
| `POST /sharing/links` | `{ names }` | `{ code }`, or 409 `too_many_links` |
| `DELETE /sharing/links` | | 204. Ends unused invites and unanswered requests |
| `POST /sharing/look` | `{ code }` | `{ from }`, or 404 `no_invitation` |
| `POST /sharing/join` | `{ code, names }` | `{ id }`, or 404 `no_invitation`, 409 `own_invitation`, 409 `too_many_people` |
| `PUT /sharing/requests/:person` | `{ names }` | 204, 404 `no_person`, 409 `asked_already` or `too_many_links` |
| `POST /sharing/requests/:person/yes` | `{ names }` | 204, or 404 `no_person`, 409 `too_many_people` |
| `DELETE /sharing/requests/:person` | | 204. A no |
| `PUT /sharing/people/:person` | `{ names }` | 204, or 404 `no_person` |
| `DELETE /sharing/people/:person` | | 204. Ends it both ways |
| `PUT /sharing/hidden` | `{ place, hidden }` | 204 |

`names` is at most 20 texts of 1 to 50 letters. `sharesWith(one, other)` is exported SQL, for parts 3 and 4.

- [ ] Write the tests: each route, each limit, each line of the Review Focus, blocking, suspension and deleting an account. Watch them fail.
- [ ] Write the migration and the routes. `npm run check` in `server/`, exit 0.

### Task 2: The invite's page, and the privacy page

**Files:** modify `server/src/join-page.ts` (serve `/together` with its own words), `app-links.ts` (`/together`), `privacy-page.ts` (set 1, exactly), their tests, `docs/privacy-promises.md`, `docs/our-own-address.md`, `docs/spec.md`; create `docs/adr/2026-12-27-people-agree-once-to-share-scores.md`.

- [ ] Tests first: the page passes `tastediary://together?code=`, iPhones are told about `/together`, and the privacy page has each approved sentence.
- [ ] Implement, `npm run check`, independent review, one fix pass, pull request.

### Task 3: Saying yes in the app

**Files:** create `app/src/sharing.ts` (asks, keeps the last answer in `answers`), `app/src/similar-names.ts`, `app/src/app/together.tsx`, `app/test/sharing.test.tsx`; move `Page` out of `join.tsx` so that both use it.

**Produces:** `useSharing()`, `refreshSharing()`, `makeInvite(names)`, `joinSharing(code, names)`, `askToShare(id, names)`, `answerRequest(id, names | undefined)`, `stopSharing(id)`, `hideScore(place, hidden)`, `similarNames(name: string, people: Person[]): Person[]`.

- [ ] `similarNames`: the same first name, one that starts with the other, or one letter different in names of four letters or more; closest first. Tests: Sam finds Sam, Sammy and Samantha; Anna finds Ana's page only through "one starts with the other" failing and "four letters" failing, so not at all; Priya finds Pryia no, Priyo yes.
- [ ] The page for agreeing, then "Which of these are Sam?" only when some are similar, the closest ticked, several allowed, or "None of these".

### Task 4: Their page

**Files:** modify `app/src/app/with.tsx`; create `app/src/ui/share-scores.tsx` (Ask, code to scan, send).

- [ ] "Share scores with Ana" offers Ask for people in your lists, a code drawn with `react-native-svg`, and Send an invite. Once shared: photo, "Sharing scores", lists you share, "Also in your diary as", "Stop sharing". A linked person's names count as one everywhere (`eachPerson` in `people.ts`).

### Task 5: Requests, and everyone in one place

- [ ] Requests wait at the top of Lists. Your profile has "People" instead of "You share with". A list can invite someone you share scores with. Linked people have their photo in the picker, search and Taste.

### Task 6: "Hide my score"

- [ ] In the menu of a real place's page, for everyone with an account. `docs/spec.md`. Phone look in dark and light, main path through the queue, independent review, pull request.
