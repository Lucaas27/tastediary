# AGENTS.md

TasteDiary is an iPhone-first app for logging the places you eat and drink. `docs/spec.md` is the approved product; `docs/architecture.md` shows how the parts fit together; `design/` holds the approved screens in dark and light.

## Project Instructions

- Read the matching ADRs in `docs/adr/` before changing an area, and work within them.
- Never put made-up places in the app itself. Tests may use them.

## Where Things Live

- `server/`: Cloudflare Worker (Hono) and its D1 database. Settings are in `cloudflare.config.ts`. It also shows the website: words in `src/site-words.ts`, look in `src/site-look.ts`, pictures and video in `public/site/`. Run `node site/name-files.ts` after changing one of those files.
- `app/`: Expo app. Screens are in `src/app/`, shared parts in `src/ui/`, colours in `src/theme.tsx`, saved places and visits in `src/places.ts`, the people on them in `src/people.ts`, names that stand for an account in `src/linked.ts`, agreeing to share meals with them in `src/sharing.ts`, invites that wait in `src/invited.ts`, account codes in `src/account-code.ts`, everyone on the "Your table" page in `src/table-people.ts`, who sees a visit in `src/tagging.ts`, the meals others tagged you in in `src/meals.ts`, their scores that wait for yours in `src/hidden-scores.ts`, the one fact on the card after saving in `src/after-saving.ts`, whose taste is closest to yours in `src/twin.ts`, several past meals from photos in `src/past-meals.ts`, the regular places on "Log a visit" in `src/same-again.ts`, the order behind "Your best ramen" in `src/best-dishes.ts`, which dishes count as the same in `src/dish-groups.ts`, friends' orders in `src/best-with.ts`, the search for real places in `src/uk-places.ts`, location in `src/search-area.ts`, what other apps share in `src/from-other-apps.ts`, planned visits in `src/plans.ts`, every alert that the phone sets for itself in `src/phone-alerts.ts`, the weekly reminder in `src/reminder.ts`, the month to look back on in `src/recap.ts`, the place you haven't been back to in `src/been-a-while.ts`, the account in `src/account.ts`, saving to it in `src/sync.ts`, reading menus in `src/menu.ts` with its native part in `modules/menu-reader/`, logging by voice in `src/voice.ts`, and the towns that someone says in `src/spoken-town.ts`, with its native part in `modules/visit-listener/`.
- `place-data/`: the job that copies UK places from Overture Maps to the `places` bucket. See `docs/place-data.md`.
- `place-cleaner/`: the job that cleans Overture's places into a list, with a reason for each. It runs on the VPS only, never on this Mac: use `scripts/on-vps.sh`. It imports nothing from the other projects. See `docs/place-cleaner.md`, and `docs/superpowers/specs/2026-12-29-clean-places-design.md` for the design.
- `release/`: works out the app's version from commit messages, and checks how they are written.
- `.claude/hooks/guard.mjs`: stops Claude Code from editing a database step that is on `main`, using the `booted` simulated iPhone, running the full checks here instead of on GitHub, running other heavy work outside the queue, and putting AI attribution on a pull request. The rules hold for every agent, with or without it. Its tests are in `release/`.
- `docs/privacy-promises.md`: what each promise on the privacy page (`server/src/privacy-page.ts`) rests on. Read it before changing what is kept, shared, logged or sent to another company, and change the page first.
- `docs/launch.md`: everything that must happen before launch. Tick it there.
- `docs/our-own-address.md`: the live server's two addresses, and what may never be part of one. Read it before adding a route.
- `docs/runbook.md`: what to do when the server, the data or a key goes wrong. Read it before changing the live database by hand.
- `docs/outside-services.md`: what we rely on that others run, their terms, and what happens when one stops. Add to it with any new service.
- The five are separate npm projects. Run `npm install` inside the one you are changing.

## Commands

- `npm run setup`: install all but `place-cleaner/`. `npm run check`: format, lint, types and tests for the same ones. GitHub and `scripts/on-vps.sh` check `place-cleaner/`, which never runs on this Mac.
- `npm run check` or `npm run format` inside `server/`, `app/` or `place-data/` for one of them.
- Only the tests for what you changed: `npx jest --findRelatedTests FILE...` in `app/`, `npx vp test run FILE...` in `server/`, `node --test FILE...` in `place-data/` and `release/`.
- `cd place-data && npm run publish-places -- --dry-run`: build and check the place files without uploading them. Needs no key.
- `cd place-data && npm run publish-places -- --dry-run --lists FOLDER --out FOLDER`: the same from clean lists. `npm run compare-builds -- OLD NEW` compares two dry runs. See `docs/place-data.md`.
- `cd app && npm run ios`: build and open on a simulated iPhone. Expo Go can't run it, because the map needs native code.
- `cd app && npm run test:main-path` or `npm run test:upgrade`: try the real app on a simulated iPhone of its own, on this Mac and through the queue below. See `docs/testflight.md`.
- `scripts/one-at-a-time.sh COMMAND`: wait for this Mac's one queue for heavy work, then run the command.
- `scripts/queue.sh`: show what runs and waits in that queue. On a Mac, a Terminal window shows it by itself while there is work. `QUEUE_WINDOW=no` leaves the window out.
- `app/simulator/big-diary/run.sh`: measure the app with a very large made-up diary. See `docs/big-diary.md`.

## Gotchas

- Use the project's own `cf` (`npx cf`, inside `server/`), not a global one. Never add a Wrangler config.
- A push to `main` deploys the test server, `tastediary-staging`, then the live one if the first is healthy. A pull request that changes `server/` goes to the test server by itself once its checks pass, so try it there before merging. There is only one, so the latest pull request wins.
- CI never creates Cloudflare resources. Create a new database or bucket by hand first, then add its name and ID to `cloudflare.config.ts`.
- `app/ios` and `app/android` are generated and ignored by git. Change `app.json` instead.
- `server/migrations/` holds the server's database steps. A push to `main` runs new ones just before the new code, so they must also suit the old code. Never edit one that has shipped.
- The app uses the test server in development and the live one in TestFlight builds. `EXPO_PUBLIC_SERVER` names another, such as one on this Mac. See `app/src/server.ts`.
- `app/src/db.ts` holds the phone's database steps. Add new ones to the end; never edit one that has shipped.
- A visit's fields in an account only ever grow, and every new one is optional. Older versions of the app pass on the ones they don't know (`unknownIn` in `app/src/records.ts`). A version that starts to know one adds it to the lists there, and asks for the whole diary again in its database step, as `note_shared` did.
- Tests run the phone's SQL on Node's SQLite, so only a simulated iPhone proves the real one. `npm run test:upgrade` does, for a new database step.
- Add app libraries with `npx expo install`, which picks the version that fits this Expo release.
- An iPhone keeps 64 alerts for each app. Set one only through `addAlerts` in `app/src/phone-alerts.ts`, which gives them to the soonest.
- Any code that changes a visit or place to try must call `noteChange` from `app/src/outbox.ts` in the same database step, or the account never hears of it.
- `app/src/squares.ts` and `app/src/postcode-pack.ts` are shared with `place-data/`, which runs them in Node, so they must not import anything.
- Published place files never change. To fix one, publish a new version with `--again`.
- TestFlight builds start by hand, from `main`. See `docs/testflight.md`. The part that builds must never get a secret.
- Several sessions share this Mac. Start every iPhone build and simulator, and a whole test suite if you need one here, through `scripts/one-at-a-time.sh`. Never use it inside itself: it would wait forever. Name a simulated iPhone by its ID, never `booted`, which can be the one with Lucas's own entries.
- Finished app changes from all sessions share one TestFlight build, tested once. Between the start of its phone tests and the start of the build, nobody merges anything into `app/`.
- Installing fails if a package wants to run a script that `allowScripts` in that `package.json` doesn't name. Look at what the script does, then `npm approve-scripts <package>`, or name it with `false` if it works without.
- Every action in a workflow is pinned to a full commit ID, with its version in a comment.
- Secrets live in GitHub secrets. Never put one in a file here.

## Commits

Write every commit as `type(scope): summary`. A check on each pull request enforces it, because the app's version comes from these. Give `aicommit` this rule in its instructions.

| Start with | For | App version |
|---|---|---|
| `fix:` | Something that was wrong and people would notice | 1.0.0 to 1.0.1 |
| `feat:` | Something new people can do | 1.0.0 to 1.1.0 |
| `feat!:` | A change that breaks what people already had | 1.0.0 to 2.0.0 |
| `docs:` `test:` `refactor:` `build:` `ci:` `chore:` | Everything else | Stays the same |

- Use the scope `server`, `place-data` or `place-cleaner` for a change to only that part. It never raises the app's version. For the app, leave the scope out or use `app`.
- The summary of a `feat` or `fix` appears in the release notes, and later in the App Store, so write it for the people using the app. Each release adds them to `CHANGELOG.md` by itself. Never edit that by hand for a new version.

## Pull Requests

- Never push to `main`. Only a release does, to add its notes. Put each piece of work on its own branch and open a pull request. Merge it once its checks pass and you are confident in it; otherwise leave it for Lucas and say why. Merging deploys the server.
- Dependabot's small security fixes merge by themselves. The ones assigned to Lucas need a person: see `docs/adr/2026-12-25-small-security-fixes-merge-themselves.md`.
- Keep each pull request to one change. Start the description with what changed and how to try it, in a few short lines.
- No AI attribution in commits or pull requests.
- When a screen changes, show simulator screenshots in dark and light in the description. `gh` can't upload images, so push them to the `screenshots` branch, which is never merged, in a folder named after the work branch. Embed them with their `raw.githubusercontent.com` URLs.
- The repo is public. Screenshots must show only made-up data.

## Validation

GitHub runs the full checks on every pull request, so don't run them on this Mac before a commit. Here, run `npm run format`, `npm run typecheck` where there is one, and the tests for what you changed. Nothing merges until GitHub's checks pass. Phone tests and iPhone builds stay on this Mac. For a change people can see, also look at it on a simulated iPhone in dark and light.
