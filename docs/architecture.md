# Architecture

How TasteDiary works today. The [decisions](adr/) explain why, and the [spec](spec.md) says what comes next.

```mermaid
flowchart LR
  overture[Overture Maps] -->|monthly| job[place-data job on GitHub]
  job -->|a new version| bucket[(R2 bucket: places)]
  bucket --> server[Server on Cloudflare]
  server -->|map squares near you| app[iPhone app]
  tiles[OpenFreeMap] -->|map| app
  app --> phone[(Visits and photos, on the phone)]
  app <-->|if you sign in| server
```

## The three parts

- **The app** does nearly all the work. It saves visits, searches places and draws the map.
- **The server** hands out place files and looks after accounts. Its D1 database holds people, how they sign in, which phones are signed in, each person's diary, with one row for each visit or place to try, and lists with who is in them. Photos are in a private bucket.
- **The website** at `tastediary.app` comes from the same server. Its pictures, font and video are in `server/public/site/`. See [the decision](adr/2026-12-27-the-website-comes-from-the-same-server.md).
- **The place-data job** turns Overture's data into small files, once a month. Before that, it opens each place's website, without any key, to leave out dead ones and find menus.

Each is its own npm project, and so is `release/`, which works out the app's version. The app and the job share `app/src/squares.ts`, which defines the map squares and the layout of a place file, and `app/src/link-format.ts`, which writes and reads the links in it.

## The addresses

The live server answers at `tastediary.app` and at a `workers.dev` address. The app uses the first for everything except the files of UK places, because Cloudflare records what is asked for there. Versions up to 1.24 use the second for everything. The ones after that, before 1.35.0, used `tastediary.lucasgomes.dev`, which is gone, so they can’t reach the account. `app/src/server.ts` names both, and `server/src/own-address.ts` refuses what may not be recorded. See [our own address](our-own-address.md).

## What the phone keeps

| What | Where | If it's lost |
|---|---|---|
| Places, visits and "want to try" | `tastediary.db`, in SQLite | Comes back from the account. Without one, it's gone. |
| Photos | Files in the app's `photos` folder. The database holds their names. | Comes back the same way |
| Your session key, name and how you sign in | The phone's keychain | Sign in again |
| The photo of you | A file in the app's `profile` folder | Downloaded again |
| UK places near you | `uk-places.db`, in the cache folder | Downloaded again |

## What opens by itself

When the app starts it may have several things to say: this version is too old, the rules have to be accepted, the account was suspended, something went wrong last time, a visit was left half-written, or someone tapped the weekly reminder or the notification about their month. `app/src/ui/start-questions.ts` shows them in that order, one at a time, and never over a form someone is in, except for the first. Add anything new that opens by itself there. The card after saving a visit (`app/src/ui/saved-card.tsx`) isn't one of these: it answers a tap. It is a layer above the screens, and the iPhone's own questions wait until it has closed.

Something shared from another app opens before all of these, because the person is waiting for it. The rest wait until that screen closes.

## When something breaks

- **A screen that can't be drawn** says so in its own place, with a way to try again. The menu and the other screens stay. The root layout sets this for every screen, in `app/src/app/_layout.tsx`.
- **The next start** offers to send us what went wrong, through the form in Settings. `app/src/last-error.ts` keeps only the kind of error, the versions and where in the code it was. It never keeps the error's own words, which could name a place or a person. Nothing is sent without a yes.
- **A diary that can't be opened** is left exactly as it is, and never deleted or made again. `app/src/db.ts` keeps the reason, and the app shows only a page to try again or write to us.
- **The copy of UK places** is thrown away and made again if it can't be opened.
- **A saved account that doesn't look like one** counts as signed out.

## Signing in

1. The app asks the server for a one-time code, then opens Apple's or Google's own sign-in with it.
2. Apple or Google returns a signed token with the code inside. The app sends it to the server, which checks it and returns a session key.
3. Every later request about the account carries that key. If the server no longer knows it, the app signs out.
4. If the phone holds a diary from another account, the app asks before it adds it to this one.

Settings lists the devices that are signed in (`/me/devices`), by model and the day each was last used, and can sign out one or all of the others. They keep the diary already on them. The app sends its model in a `Device-Model` header, so a device with an older version is listed as unknown. A phone that isn't used for a year is signed out, and the server forgets it, with its address for notifications, at the next sign-in by anyone.

The code is in `app/src/sign-in.ts` and `app/src/account.ts`, and in `server/src/accounts.ts`. Google opens in the phone's secure browser sheet through `expo-auth-session`, because the usual Google library charges for one-time codes.

## Logging a visit

1. The app finds the map square you're in, or the one you chose on the map, and the eight around it. It downloads any it doesn't have.
2. The search runs on the phone, so what you type is never sent. So does "Same again" above it: `app/src/same-again.ts` works out the regular places from the diary and where the search looks, and keeps nothing.
3. Photos are remade as small copies without location or camera details.
4. The visit, the place's details and the photos are saved together, or not at all.

Closing a form with something in it asks first. A new visit is also kept as a draft while it is being written, in `app/src/draft.ts`, because iOS can end the app at any time. The next start offers it, and its photos stay until it is saved or thrown away. There is only ever one. Changes to a saved visit and new places to try aren't kept that way.

### Several past meals

`app/src/app/past-meals.tsx` goes through several meals from one pick of photos ([the decision](adr/2026-12-28-past-meals-are-sorted-by-day-and-place.md)).

1. The diary or the form opens the library and leaves what was picked in `app/src/past-meals.ts`, in memory only.
2. The screen makes all the small copies, deletes the originals, and sorts the photos into meals.
3. Each meal has a form of its own (`app/src/ui/past-meal.tsx`), with the same first step (`app/src/ui/which-place.tsx`, which holds voice for both) and the same visit form as any other. Each is saved by itself, so it goes to the account like any visit.
4. The summary comes at the end. Closing the screen deletes the copies that weren't used, and only then may the iPhone ask about notifications.

## Logging a visit by voice

The server's part. It has been on since 26 December 2026.

1. The app asks `GET /voice` whether to show the microphone. Anyone may ask, and it reads only the settings.
2. The phone sends the words it heard, the names of places nearby or the one that was chosen, and its own day to `POST /voice`. That needs an account. Nothing else may be in it (`server/src/voice-visit.ts`).
3. The server counts the call before it asks (`server/src/ai-limits.ts`), asks the AI (`server/src/ai.ts`), checks every field of the answer, and sends it back. It waits 15 seconds at most, and the phone 18, because the answer to a full minute of talking is long. The answer may have 1,400 tokens.
4. For every answer but a 200, the ordinary form opens with the words in the note.

**The phone finds the place first,** in `app/src/phone-match.ts`. It knows a place nearby by its short name ("Rosa's"), and tells the one they went to from one they only talked about ("we were going to go to", "better than"). When more than one could be meant, or it could be somebody's ("at Tom's"), it leaves it to the AI, and takes the AI's choice if its name was said. A town they only passed through doesn't move the search (`app/src/other-town.ts`). `app/test/fixtures/natural-visits.json` has long visits as people tell them. When one of those under `keptAside` fails, move it up before fixing it.

Dictation is told up to 100 names to expect: places, people, and then the dishes someone has most (`app/src/listening.ts`). They stay on the phone.

**It learns from corrections,** in `app/src/learned-dishes.ts`. When a visit is saved without a dish that voice filled in, and with exactly one new dish that sounds or is spelled like it, the phone keeps that pair: "Bheri" is "Bhindi". The next time the AI answers "Bheri", the form says "Bhindi", marked to check until it has been saved unchanged once. An ordinary dish, one in the diary, or one said together with the other is never replaced. Saving what was heard after all forgets the pair. At most 200 are kept, in the settings on this phone, for the person who taught them. Turning voice off or signing out clears them. People aren't learned, because `phone-match.ts` already matches them to the diary, and places have rules of their own.

The server saves and logs nothing of it. `voice_counts` holds how often each person used it today, how often everyone did, and what each month cost. Days that are over are deleted by the next call, or by the check that runs three times a day.

**To change a limit, or switch it off,** change `VOICE_A_DAY_EACH`, `VOICE_A_DAY_IN_ALL` or `VOICE_DOLLARS_A_MONTH` in `server/cloudflare.config.ts` and merge. 0 in any of them is off for everyone. To switch it off at once, without a deploy, use Health on [the page for reports](safety.md#on-the-page), which writes it in `switched_off`. Read what a month cost, in millionths of a dollar, in `server/`:

```bash
npx cf d1 query b1394878-f347-4886-b7c2-0fd716cec4f5 --sql "SELECT period, used FROM voice_counts WHERE person_id IS NULL"
```

`npm run try-voice` there asks the real AI about made-up visits and says how many it got right and what it cost, about a cent. It uses `app/src/phone-match.ts` for the phone's half of the work, so the app's packages must be installed, and your own Cloudflare sign-in. `TRY_PHONE` names that file somewhere else. `TRY_SET=natural` asks about six long ones only, for a fraction of a cent. It never runs by itself. See [the decision](adr/2026-12-26-deepseek-on-cloudflare-reads-spoken-visits.md).

## Ask your diary

All of it is on the phone, and nothing is sent. `app/src/diary-question.ts` turns a question into filters, with the dates from `diary-dates.ts` and the town from `spoken-town.ts`. Every word is either understood or given back as missed, so that an answer never quietly leaves something out. `diary-answer.ts` finds the visits and adds them up, `ask-words.ts` says it, and `diary-examples.ts` makes the examples.

`app/test/diary-question.test.tsx` has over a hundred questions as people type them. Add one there before changing a rule. Those under "not tuned on" show how well the rules do on questions they weren't made for, so when one of them fails, move it up before fixing it.

## Where should I eat?

Everything is worked out on the phone, by rules. No AI is asked, and what someone says to it isn't sent.

- `app/src/where-to-eat.ts` finds the ideas and their order, in plain functions. `app/src/eat-words.ts` says why each one is there. `app/src/food-kinds.ts` knows the kind of food of a place, from the place files or its name, and of a dish. `app/src/eat-said.ts` finds the town, the people and the kind of food in what was said.
- **They come from** the diary, places to try, the lists this phone has already read, the averages of people who share scores, and the place files. Without an account or signal, whatever is on the phone is used.
- **The order:** places with a score, highest first; then places to try that nobody scored; then places nearby of a kind that someone likes. The score is that of the people eating, else the average of the others who share scores or a list with whoever asks. Scores in public lists never count: see [the decision](adr/2026-12-28-scores-come-only-from-people-you-share-with.md). One in every three is somewhere none of those eating has been, while there is one.
- **Below 6 of 10 is never an idea,** whosever score it is: an average, somebody eating's own average, or the latest visit. Nor is a place where every dish they rated is "Not again", or one that is nearly all something they never eat. It never says that a place suits a diet.
- **"You like ramen"** takes two good visits, and twice as many good as bad ones, or their own word in "Your taste". A kind of place, such as Coffee, takes three.
- **"We don’t know of a score yet"** shows for a place without one. It never says that nobody has scored it, because the phone may not have heard.
- **The files list some places twice.** Of places nearby that nobody scored, two with the same name, number and street within 1 km show once: the one that Overture is surer of, or your own.
- **The server hears** only the middle of a town from our list, once for each town while the screen is open (`app/src/ui/eat-places.ts`), and only from someone who shares scores with somebody.

## What should I order?

The owner agreed its words and limits on 27 December 2026, and it has been on since that day. The app shows its button only while the server says that it is on (`app/src/order.ts`).

1. The app asks `GET /what-to-order` whether it is on. Anyone may ask, and it reads only the settings.
2. The phone reads the menu itself, and sends its lines with their prices and a short summary of the person's taste to `POST /what-to-order`. That needs an account. Nothing else may be in it (`server/src/order-picks.ts`).
3. The server takes out what clearly holds something the person never eats (`server/src/never-eats.ts`), counts the call, and asks the AI. The AI answers with the numbers of lines and codes of the summary.
4. The server drops every dish that isn't on the menu, every reason that isn't in the summary, and a dish whose ingredients, as the AI gives them, hold what is never eaten. It sends back up to three dishes, up to three to skip, and those it left out.
5. The phone checks them again with the same rules: `app/src/never.ts` reads `server/src/never-eats.ts`, so a change there is a change to the app too. It then writes the reasons itself, from the diary (`app/src/order-reasons.ts`).

**The place is a guess, and optional.** `app/src/seem-here.ts` takes the nearest place on the phone: within 60 m of a good reading, and up to 150 m of a poor one. One of the person's own wins when the reading can't tell it from another. When the phone has never asked about location, it asks on this page, once. The menu can be scanned while it still looks. The place of an order is the one known when the menu was read, and a later guess doesn't change it.

**"Not again" counts only at the place it was said of.** At a new place, or one we don't know, none of those ratings is sent or used, nor a kind of food made from them. "Loved" counts from everywhere.

**"I'm having these"** saves the meal on the phone (`app/src/having.ts`) and opens the diary's list with it at the top. It goes when they dismiss it or log a visit to that place that wasn't in the diary before. Without a place, any new visit of that day counts, and a later one with one of the dishes.

What someone says about their taste is sorted by rules on the phone (`app/src/taste-said.ts`), and never sent. It takes only what is clear. `app/src/food-words.ts` tells where one food ends and the next begins, and leaves words whole when it doesn't know one of them. Use no named groups in patterns there: in the app `matchAll()` loses them, although the tests in Node pass.

| Answer | Means |
|---|---|
| 200 | At least one suggestion. |
| 400 `invalid_order` | Something is wrong with what was sent, or is there that shouldn't be |
| 422 `no_taste` | Nothing they love or fancy was sent, so any reason would be made up. The AI wasn't asked |
| 422 `no_match` | Nothing on the menu fits |
| 429 `you`, `everyone` or `too-fast` | A limit was met |
| 503 `failed` or `off` | The AI didn't answer well, or it is switched off |

Nothing of it is saved or logged. `order_counts` holds the same as `voice_counts` does for voice, for as long, and `server/src/ai-limits.ts` counts for both. The limits are `ORDER_A_DAY_EACH`, `ORDER_A_DAY_IN_ALL` and `ORDER_DOLLARS_A_MONTH` in `server/cloudflare.config.ts`. 0 in any of them is off for everyone.

`npm run try-order` in `server/` asks the real AI about made-up menus, about 2 cents for all of them. It keeps each answer in a file on your Mac that git ignores, so the same question is never paid for twice. `TRY_DOLLARS` is the most that all the kept answers together may cost, and `TRY_DOLLARS=0` only marks them again. See [the decision](adr/2026-12-27-the-ai-answers-a-menu-in-numbers.md).

## Saving a place from another app

1. TasteDiary's part in the iPhone's share sheet leaves the text or link where only the app can read it, then opens the app. `expo-sharing` makes that part, and `app/plugins/share-from-other-apps.js` sets it up.
2. `app/src/from-other-apps.ts` reads it once, on opening or coming back to the app, clears it, and opens `/want` with a name to search for and the link. Nothing fetches the shared page.
3. The link is saved with the place to try as `link`, and syncs with it. It must pass `isWebLink` in `app/src/web-link.ts`.

See [the decision](adr/2026-12-26-a-shared-page-is-kept-as-a-link.md).

## Saving to the account

1. Everything logged, changed or deleted is noted in the `unsent` table in the same step, signed in or not. That way, signing in later sends it all.
2. When someone is signed in, the app sends what is in `unsent`, asks for what is new, then sends and fetches photos. It does this a second after a change, on opening, and again after a wait if it fails.
3. A row leaves `unsent` only once the server has it. If it changed again meanwhile, it stays.
4. Each visit or place to try is one row on the server, with its place inside. The change with the latest time is kept. A phone always gives a change a later time than the one it replaces, even if its clock is slow. A time far ahead of the server's clock is kept as the server's own. If the account passes over a change because it has a later one that the phone had already seen, the phone sends the change again with a later time. A deleted visit stays deleted, even if another phone changes it later.
5. A phone may fetch details that only a newer version of the app knows. It keeps them beside the visit, unread, and sends them back with its next change, so that an older version never erases them. They are dropped if the diary moves to another person's account.
6. Signing out removes the diary from the phone. If the account signs the phone out, the diary stays, unless the account was deleted.

If this phone can't take something from the account, such as a visit that only a newer version of the app can read, it saves the rest and notes that one in the `unread` table. The profile counts them. After an update, the app goes back to just before the first of them and asks again, once for each version.

If something has waited for more than three days, the profile says so. The phone notes when a try first left something behind, and forgets it once everything is sent.

If the account is full, the server names what it had no room for. That stays in `unsent`, isn't sent again until something else was saved or deleted, or the app is opened again, and the profile says so. Changes that the server can never take wait in the same way, without the card.

If the server says that this version of the app is too old, everything waits in `unsent` until the person updates. See [Old versions](old-versions.md).

The lists are in `app/src/outbox.ts`, the sending is in `app/src/sync.ts`, and the server's part is in `server/src/diary.ts`.

## Lists

The server keeps lists and who is in them. The app shows them to people with an account.

1. The owner makes a list, and chooses whether only they, the people in it, or anyone can open it.
2. They send someone a link. It lets one person in, once, within 14 days. It opens without signing in to show who is asking, but joining needs an account.
   - The owner can stop the links that nobody has used. Making the list "Only me", or removing someone, stops them too.
   - iOS opens the link in the app, on its `/join` screen, because `server/src/app-links.ts` and `associatedDomains` in `app/app.json` name each other. Without the app, or in a version up to 1.24, it opens a plain web page, `server/src/join-page.ts`, whose button hands the code to the app.
   - The code comes after a `#`, so opening the link never sends it to the server. The app then sends it in a body.
3. Someone who already shares a list can be asked into another without a link, and says yes or no. A no moves them from `list_people` to `list_refusals`, which only the owner's side reads, so that it still looks unanswered there.

4. Each visit or place to try names the lists it is in, inside its own row. The app offers them as ticks in `app/src/ui/list-ticks.tsx`. When the server keeps a change, it files it in those lists, if the person is in them.
5. The others get only the place, day, score, dishes and photos. `forOthers` in `server/src/list-entries.ts` names what is shared, so anything new stays private. An older version of the app can't read a place whose `kind` it doesn't know, so `kind` keeps the first five kinds and `exactKind` beside it says the newer ones. `server/src/exact-kind.ts` knows which belongs with which. The server leaves out any other, for example after an older version changed the `kind`. `app/src/exact-kind.ts` does the same on the phone, and `app/src/correct-kinds.ts` corrects places saved before the app knew all the kinds: see [the decision](adr/2026-12-28-an-exact-kind-beside-the-old-one.md).
6. When someone leaves, their visits leave the list with them. The owner can also take out a single visit, and then it stays out for good.

7. Comments and reactions belong to one visit in one list. They go when the visit leaves the list, or when whoever wrote them does.
   - "Interested" is kept apart from reactions, in `list_interests` (`server/src/list-interests.ts`). Only people in the list can say it or see it, only about a place to try, and nobody is notified. The row hangs on the person's place in the list, so it goes however they leave.
8. The server counts what others added since someone last looked. The phone sends back the time it got with the list, so nothing added in between is missed.

9. The phone keeps the server's last answers in its `answers` table, so lists can be read without signal. `app/src/lists.ts` is the only file that asks about lists, `app/src/sharing.ts` about who shares what, and `app/src/meals.ts` about meals. Another account on the same phone starts with none.

`mayOpen` in `server/src/lists.ts` is the one rule for who can open a list. Beside it, `isPaused` leaves out what the others put in a list while it is "Only me". `inList` in `server/src/list-entries.ts` uses both.

What people outside a list said there shows only while it is public. `isGuestGone` in `server/src/lists.ts` hides their comments and reactions from its people the rest of the time, and leaves them out of what is new. Nothing is deleted, so making the list public again brings them back.

Everyone else finds public lists by town, in `app/src/app/public/`. The towns come with the app, in `app/src/towns.json`. The server's part is `server/src/public-lists.ts`, where `isShown` is the one rule for what they see: the owner's visits, those of anyone who agreed, and what was said about them while the list was public. They can comment and react too, through the same addresses as the people in the list (`server/src/list-talk.ts`). They get the month of each visit and never the day: `forOutsiders` there sends the first of the month, because versions up to 1.26 need a whole date, and `readPublicList` in `app/src/lists.ts` keeps only the month. The phone never keeps these lists, so one that is made private is gone at once.

A search around a town puts first the lists with the most places that more than one person has been to, plus the people outside the list who reacted, each counted once. The number of places only settles a tie, so invented visits don't lift a list. Both counts use only what whoever searches can see in public lists there (`worth` in `server/src/public-lists.ts`). The query goes through what it found a fixed number of times, never once for each list, and looks up photos only for the lists it gives. `server/test/public-lists-cost.test.ts` checks its answers against the same rules in plain code, and how many rows it reads.

`POST /public/places/scores` gives the real places around a town with their average in public lists. Only versions of the app from before 28 December 2026 ask for it, for "Where should I eat?", and it goes once nobody uses those. It uses the same `shownVisits`. Each person counts once, with their own average there, and whoever asks never counts. A place needs three people, or the answer leaves it out and says nothing about it. All of this comes from phones, so it counts only scores from 1 to 10. The name, kind and address are what most people have, and at least two of them. The position is the middle one, so one person can't rename a place or move it far. Three accounts together still could. D1 counts each row that a query reads, also from its own steps in between, so the query has few of those and picks the name in code.

Blocking, reporting and the softer words are in `server/src/safety.ts`, `server/src/reports.ts` and `server/src/mild-words.ts`. What we do about a report is in `server/src/safety-actions.ts`. The owner's private page (`server/src/owner-reports.ts`, with its sign-in in `server/src/owner.ts`) and the commands in `server/safety/` both use it: see [Reports](safety.md). The app asks for them in `app/src/safety.ts`, and takes someone who was blocked out of the lists it keeps. `areApart` also covers anyone we suspended. `signedIn` in `server/src/signed-in.ts` turns down everything they could change, except their own diary and leaving. Someone can still report what they can no longer see, because whoever posted it may have removed or blocked them. The answer never says whether it is there. Anything new that shows one person something of another's must use `areApart`, and `mild` too if everyone can read it. A photo that people outside a list can see must use `isWaiting`, which holds back those of new accounts and those that two people reported.

Anything that gives one person a photo of another's, or its name, must also use the rule in `server/src/photo-checks.ts`. When checks are on, others get only photos that Google has cleared, and a photo's author gets `hiddenPhotos` or `photoHidden`, which say why others don't see it. Triggers note each photo that others could see in `photo_checks`, and it is checked after the answer to the phone, or by the job that runs every minute on the live server. The test server has no such job, so there a photo that couldn't be checked waits until someone saves something. Checks are off until `check-photos` switches them on: see [Reports](safety.md) and [the decision](adr/2026-12-26-a-computer-checks-shared-photos.md).

Menu, Website and Instagram links of the places in a list come apart from it, so that the list never waits for them: `GET /lists/ID/place-links`, the same under `/public`, and `/meals/place-links` for all shared visits at once (`server/src/place-links.ts`). They use the same rules for who may read, and come only from our place files: `server/src/links-file.ts` reads them from [the links file](place-data.md#links-for-the-server). The phone asks once it has the list (`app/src/shared-links.ts`), follows `next` until there is none, and keeps the answers in memory. See [the decision](adr/2026-12-28-a-places-buttons-never-say-which-place.md).

## Sharing scores

Two people can agree to share scores, without a list. The server's part is `server/src/sharing.ts`. See [the decision](adr/2026-12-27-people-agree-once-to-share-scores.md).

1. Someone makes an invite, asks a person they are in a list with, or asks by an account code (`POST /sharing/codes`). The invite is a link to `/together`, with its code after a `#`, as for lists.
2. The other one says yes. That makes two rows in `sharing`, one for each, with the names that person uses for the other in their diary.
3. Either can stop. Blocking stops it too. Suspending someone hides it until the suspension ends.

`POST /sharing/scores` gives each of those people's average for the real places around a town, for "Where should I eat?". It gives only the place's ID and the score, because the phone has the names from the place files. The index `diary_scores` holds everything it needs, so 20 people with 1,000 visits each cost under 25,000 rows read. `server/test/sharing-scores.test.ts` checks that.

`GET /sharing/table-scores` gives the averages of everyone at the same table for every real place, with the names of those they loved, for "Your taste twin". `app/src/twin.ts` compares them on the phone, so the question names nobody and no place. See [the decision](adr/2026-12-28-the-phone-finds-your-taste-twin.md).

`sharesWith` in `server/src/safety.ts` is the one rule for what they see of each other because of it. They can also ask each other into a list without a link. `hidden_scores` holds the real places whose score someone keeps to themselves.

The answer about an account code is always an empty 204, whether the code is right or not, and someone has ten tries a day (`code_tries`). An invite, and a request of either kind, can name a list that its sender owns: then one yes also puts the other one in that list. The app always asks for both, so a list grows from your table. The server still takes invitations to a list alone, for older versions.

## Names and accounts

Someone can say that a name in their diary is an account they share a list with. `linked_names` in the database and `app/src/linked.ts` hold it, only for whoever said it, and it shares nothing. `readNamed` in `app/src/people.ts` joins the visits of one person for showing them. What someone may see never comes from there, only from `sharing`. See [the decision](adr/2026-12-28-a-name-can-stand-for-an-account.md).

The phone alone remembers which visit an invite came from (`app/src/invited.ts`). It gives each invite a random ID, and the server hands that back to its sender with whoever said yes (`invite_id`). The phone then tags that account on the visit. It never goes by the name, because two people can have the same one, and it can change. It also remembers who left your table and is still in your lists (`app/src/left-table.ts`). Both go with the other answers when someone signs out.

## Sharing meals

People read "at your table" and "visit" for this. The code and the database say "meal".

People who share scores can agree to share meals too. The server's part is `server/src/meals.ts`. See [the decision](adr/2026-12-27-tagging-someone-shares-the-meal.md).

1. Both say yes, with the first yes from a new app or later through `PUT /sharing/people/:person/meals`. The server then gives both the same `agreement`, a random key.
2. The app writes `sharedWith` in a visit: each person's ID, the name for them that is on the visit, and that key.
3. When the visit is saved, `fileMeals` works out `meal_people` from it. Those who are new hear of it, if the meal was today or in the two days before.
4. A visit can also say in `joins` that it is part of a meal its author was tagged in. `fileParts` works out `meal_parts` from it.
5. `GET /meals` gives someone the meals they are tagged in, and `GET /meals/mine` who was at their own, 100 at a time. Both have what others added, in `parts`. `PUT /meals/:person/:visit/not-there` takes them off one, and off what others added to it. The app puts the visits of one meal together in `app/src/whole-meal.ts`.
6. The app hides what the others gave a meal until you add how it was for you. The server doesn't: it gives the same answer either way. `whole-meal.ts` does it for the meal and `app/src/hidden-scores.ts` for lists, averages and best places ([the decision](adr/2026-12-28-their-score-waits-for-yours.md)).

`maySeeMeal` in `server/src/safety.ts` is the one rule for who sees a meal, its photos and the faces at it, and `maySeePart` for what someone added to one ([the decision](adr/2026-12-28-what-you-add-joins-the-meal.md)). `forGuests` picks what they get.

## Three best places

`GET /people/:person/top-three` gives the three places someone scored highest, to the people at their table. `maySeeTopThree` in `server/src/top-three.ts` is the one rule, and the answer is the same empty one whatever the reason. `people.top_three` is null for someone who never chose, which counts as on. `GET /me` says so in `topThree`, and in `topThreeChosen` whether the app still has to tell them. The app never saves the answer. See [the decision](adr/2026-12-28-three-best-places-on-a-profile.md).

## Planned visits

[A plan is not a visit](adr/2026-12-28-a-plan-is-not-a-visit.md), so nothing that counts visits reads one.

1. `app/src/plans.ts` keeps them in the setting `plans`, with those that the account doesn't have yet and the IDs of those that went. `isDone` says when a visit has answered one.
2. With an account, `movePlans` runs at the end of each round of `sync.ts`: it sends what changed, then takes the account's list as it is. An older server answers 404, and everything waits on the phone.
3. `server/src/plans.ts` keeps each as `body` under the person and the plan's ID. `POST /plans/ID/links` makes a code, given once, and `plan_links` holds only its hash. `/plans/look` names each thing that a link shows, and leaves out the other people.
4. A link is `/plan#CODE`. The app opens it (`app/src/app/plan.tsx`), or else the page in `server/src/plan-page.ts`, the same for everyone.
5. A copy that someone added keeps the plan's own ID, so opening the link twice never makes two. Its code is in the keychain, and `refreshSeenPlans` asks again each time the app is opened. Picking another day makes it a plan of their own.
6. Links stop 7 days after the start, and `forgetPlanLinks` deletes them. Those of someone suspended or banned stop at once.

## Your best of a dish

Where a place comes for a dish is a field on one of its visits, `bests`, so it travels with the diary. `app/src/best-dishes.ts` has the rules, `app/src/dish-groups.ts` says which dishes are the same one, and `app/src/after-saving.ts` puts the question on the card. `GET /best-dishes` gives someone whom they chose for each dish, who chose them, and the order of those where both did. `PUT /best-dishes` changes whom they chose. `server/src/best-dishes.ts` is the one place that gives anybody else an order. `best_with` rows go with the table two people share. See [the decision](adr/2026-12-28-your-best-dish-is-kept-on-its-visits.md).

## Surprise dinners

Someone plans a dinner in the app and sends a link. The guest opens it in a browser, without the app or an account. `SURPRISES` in `server/cloudflare.config.ts` switches it off for everyone with anything but "on". To switch it off at once, without a deploy, use Health on [the page for reports](safety.md#on-the-page), which writes it in `switched_off` and can't turn on what the settings have off. Each request reads one row for that. If the database doesn't answer, the routes say `server_error` as others do, and the page goes on asking. While it is off, the routes answer as if they didn't exist, and `/surprise` says that the link doesn't work.

1. `server/src/surprises.ts` keeps the plan and gives the phone a code, once. The database holds only its hash. The code comes after the `#` in `/surprise#CODE`, as in an invitation to a list.
2. The page (`server/src/surprise-page.ts`) is the same for everyone and reads only that switch from the database. Its script sends the code in a body to `/surprises/look`, and asks again when a clue opens and at dinner time.
3. **The place, its address and its kind don't leave the server for the guest before dinner time.** `invitationFrom` names each thing that a guest gets. The page always holds the drawings for every kind of place, so it gives nothing away. `server/test/surprises.test.ts` looks through every answer for them, up to a second before dinner and over both changes of the clocks. Keep it that way when you add a field.
4. Times are UK times (`server/src/surprise-times.ts`). The second clue opens at 9:00 two days before, and the third at 9:00 the day before.
5. A guess goes with the latest open clue that has none. Nobody can change it.
6. The link stops 7 days after dinner. `forgetSurprises` then deletes the row at the next of three checks a day. Links of someone suspended or banned stop at once, and work again if that is lifted.

## The Terms and Conditions

The code calls the Terms and Conditions the rules. They are a page on the server, `/terms` (`server/src/rules-page.ts`). `/me` says which version someone still has to accept, and the app's `/rules` screen sends their yes to `/me/rules`. `server/src/rules.ts` refuses what they can't do in public before that, and the app then opens the screen. See [the decision](adr/2026-12-25-rules-come-before-public.md), and [old versions](old-versions.md) for those that can't ask.

## Deleting an account

1. Apple or Google asks the person to sign in once more, and the server checks that it is the same account. Versions of the app that can't ask are let through: see `docs/old-versions.md`. Apple also gives the phone a code that works once, for five minutes.
2. The server uses the code to take TasteDiary off their Apple account. If that fails, it deletes the account all the same, as Apple asks.
3. The server deletes their photos, then their row in `people`. Everything else about them goes with that row. In the same step, it notes the hash of each signed-in phone's key in `deleted_sessions`, for a year, with nothing about whose they were. If we had banned them, a scrambled code of how they signed in stays too, so that they can't start again.
4. The phone deletes its diary. Any other phone that was signed in does so the next time it connects, when the server answers `signed_out` with `why: "account_deleted"`. The phone that asked gets the same answer if the first one was lost.

Only that exact answer erases a diary, and only one that was in that account. An account that goes in any other way must not write to `deleted_sessions`, so that its phones keep what they have. Versions of the app that don't know the reason sign out and keep their copy.

## Notifications

Settings has a switch for each kind (`app/src/notices.ts`). All are on until someone chooses, but the iPhone asks for permission only once there is a reason: see [the decision](adr/2026-12-28-notifications-start-on.md). After a yes, the phone sends Apple's address for it, and which kinds it wants, to `/me/device` (`server/src/notices.ts`), again at each start because Apple can change the address. The address belongs to the phone's sign-in, so signing out removes it. After an invitation, comment or reaction is saved, the server hands Apple a short notice for each phone that wants it. It names the person and the list, never what was said. An invitation softens strong words in both, as public lists do. To keep to the limits for a day, `notice_counts` holds how many each person's doings sent another today, in UTC. Earlier days are deleted with the next notice, or by the check that runs three times a day.

- Someone hears about a comment on their own visit, or on one they commented on before. The rules in "Lists" decide whether they may see it, and only then are they told.
- Sending happens after the answer to the phone, and a problem there never undoes what was saved. Nothing is tried again.
- When Apple says that a phone is gone, its address is deleted.
- The test server uses Apple's test service, which reaches only development builds. The live one reaches only TestFlight and App Store builds.

Alerts about surprise dinners don't go through the server or Apple. The phone sets them for itself (`app/src/surprise-alerts.ts`), and corrects them each time the app is opened.

Nor does the one about a planned visit (`app/src/plan-alerts.ts`), at 11.00 the morning after.

The weekly reminder is the phone's own too. `app/src/reminder.ts` works out when it comes, and `app/src/reminder-alerts.ts` sets it.

- No code of ours runs when one arrives, so only the next three are ever set. They are worked out again after every change to the diary, a change in Settings, a yes to the iPhone's question and each time the app opens.
- Which three they are follows from when a visit was last saved (`created_at`, which the account keeps too) and from `weekly-reminder-since`: when the iPhone first allowed them, or when someone last changed the time or turned it on. Neither moves when the app is only opened, so three in a row really are the last.
- Each is a day and time on the phone's clock, not a moment, so it still fits in another time zone and after the clocks change.
- An iPhone keeps 64 waiting alerts for each app, and drops the rest without a word. `app/src/phone-alerts.ts` shares them out: every kind registers a prefix and a function that gives all it wants, and the soonest 64 are set, together and one run at a time. Never call `scheduleNotificationAsync` anywhere else. If a kind can't be worked out, what is set of it stays.

"Your December is ready" works the same way. `app/src/recap.ts` works out what a month says and which one is next, and `app/src/recap-alerts.ts` sets the one alert.

- Only one is ever set: for this month once it has three visits, or for last month until 11 am on the 1st. It is worked out again at the same moments as the reminder, and its words with it, because they only promise what the page has.
- The page (`app/src/app/month.tsx`) and the row in Taste work it out again each time, and nothing of it is kept.
- The picture to share (`app/src/ui/share-month.tsx`) is an ordinary view on the sheet, and `react-native-view-shot` makes a JPEG of it on the phone. Its file goes once the share sheet is done with it, as with "Download my diary". "Save Image" on that sheet needs `NSPhotoLibraryAddUsageDescription` in `app.json`. Without it, iOS closes the app.

"It's been a while" in Taste has no alert. `app/src/been-a-while.ts` picks the place, and keeps two things on it in the phone's database: the week when it was last shown, and whether someone asked to stop. Neither goes to the account, so changing them never calls `noteChange`. See [the decision](adr/2026-12-28-a-suggestion-is-remembered-only-on-the-phone.md).

## Writing to us

The form in Settings sends to `/contact` (`server/src/contact.ts`), which emails it to us and keeps nothing. New reports send an email too, without what was said. The live server looks three times a day for a report that has waited two days, and reminds us once a day at most (`remindUs` in `server/src/reports.ts`). Until a report is handled, it keeps what others could see of the visit it is about, with copies of the photos under `people/<person>/reports/`. The same job then lets go of them. A copy of an urgent report, for up to 7 days, and what the law makes us keep for longer are held apart, under `held/` and in tables that don't go with the account: see `server/src/held.ts`. `server/src/mail.ts` sends both, through Cloudflare. It is free, because it only writes to our own inbox, which was confirmed by hand. Writing to anyone else needs Cloudflare's paid plan. Emails from the test server come from "TasteDiary test".

`hello@tastediary.app` is forwarded to the same inbox by Cloudflare’s Email Routing on that domain.

## Secrets

| Secret | What it is |
|---|---|
| `APPLE_PRIVATE_KEY` | The Sign in with Apple key, used only in `server/src/apple.ts` |
| `CONTACT_INBOX` | The inbox for messages and reports. It is somebody's own address, so it is never in the code. |
| `APNS_PRIVATE_KEY` | The key for sending notifications, used only in `server/src/apns.ts` |
| `BAN_KEY` | Any long random text. It scrambles the sign-ins of banned people who delete their account (`server/src/banned.ts`). The server works without it, and then a ban ends with the account. A new key forgets the old bans, so don't change it. |
| `GOOGLE_VISION_KEY` | An API key that may only use Google's Cloud Vision API, used only in `server/src/photo-judge-google.ts`. A different one on each server. The server works without it while photo checks are off. Once they are on, new photos wait without it. |
| `REPORTS_ADDRESS`, `ACCESS_TEAM`, `ACCESS_APP`, `OWNER_EMAIL` | The private page for reports: its name (`reports.tastediary.app`), the team's sign-in address (`https://TEAM.cloudflareaccess.com`), the AUD tag of its Access application, and the one email address that may come in. Used only in `server/src/owner.ts`. Only on the live server. Without all four there is no page. |
| `USAGE_KEY`, `USAGE_ACCOUNT` | A Cloudflare key that may only read analytics (Account, Account Analytics, Read), and the ID of our account. Used only in `server/src/cloudflare-usage.ts`, for Health on the page for reports. Only on the live server. Without them that page says it can't show the usage. |

The two servers have different Apple keys, named in `server/cloudflare.config.ts`. The test one's notification key reaches only Apple's test service and this app. Never put a live key on the test server: it runs pull requests before anyone has read them. Apple allows two Sign in with Apple keys for each app and both are in use, so to replace the live one, revoke the test one first.

Set each secret by hand, on `tastediary-staging` and on `tastediary`, with `npx cf workers secrets bulk-edit --worker NAME --file FILE`, and delete the file afterwards.

### Keys that deploy

Each is called `CLOUDFLARE_API_TOKEN`, and lives in its own environment on GitHub. Building never happens in a step that has one.

| Environment | Who can use it | What its key may do |
|---|---|---|
| `test` | Pull requests from this repository, not from copies of it | Change the test server, and run database steps |
| `live` | `main` only | Change both servers, and run database steps |
| `places` | `main` only | Read and write the `places` bucket |
| `backups` | `main` only | Read and change the databases, and read and write the `tastediary-backups` bucket |

Cloudflare can limit a key to one server or one bucket, but not to one database. See `docs/adr/2026-12-25-each-deploy-has-its-own-key.md`.

## Downloading the diary

1. "Download my diary" in Settings says what the file holds, and how many photos aren't on the phone.
2. `app/src/download.ts` writes a zip to the cache folder, one photo at a time, then the page (`app/src/download-page.ts`) and `tastediary.json`. The server isn't asked for anything.
3. The share sheet opens. The zip is deleted at once if it went nowhere, or after five minutes. Starting the app clears any that is left.

See `docs/adr/2026-12-25-a-download-is-a-copy-to-keep.md`.

## Privacy

Help and safety is `server/src/help-page.ts`, at `/help`. It names buttons and says what they do, so change it with them.

The privacy policy is `server/src/privacy-page.ts`, at `/privacy` on the server. The app's Settings open it over the app, as `openPage` in `app/src/link.ts` does for every web page. Its sentences are promises, so when what is kept, shared or logged changes, change the page in the same pull request. [Privacy promises](privacy-promises.md) says what each one rests on.

- With an account, notes and the names of who was there are stored on the server too. Only that person can read them.
- The app reads your location only while a screen needs it, and never saves it. The diary needs it to say which places to try are near (`app/src/nearby.ts`). That is worked out on the phone, and nothing is sent.
- The server is asked for a square about 3 km across, never your exact position, at the address that keeps no record of which one.
- The map comes from OpenFreeMap, which can see which area of the map you look at. The diary's map opens where you are, so it sees that too, without a name. The app draws it in its own colours, from `app/src/ui/map-style.ts`.

## Getting changes out

| What | How |
|---|---|
| Server | Deploys itself after a merge to `main`, once the app and server checks pass |
| App | Built for TestFlight when someone starts it, with a version worked out from the commits. See [TestFlight](testflight.md). |
| Places | Published on the 28th of each month, or by hand. See [place data](place-data.md). |

There are two servers from the same code: a test one, then the live one. Each has its own database and photos, and both read the same UK places. A push to `main` deploys the test server first, and the live one only if that is healthy.

`server/deploy.sh` does both. If the new version doesn't say it is healthy within about a minute, it puts the one before it back and fails. That doesn't undo database steps.

A version can be healthy and still be wrong. To go back by hand, find the version you want, newest first, then put it back. Run both in `server/`:

```bash
npx cf workers deployments list --worker tastediary
npx cf workers deployments create --worker tastediary --strategy percentage --versions '[{"version_id":"VERSION","percentage":100}]'
```

The next merge deploys `main` again, so undo the bad change there too.

## Backups

`.github/workflows/backup.yml` copies the live database every night to the `tastediary-backups` bucket, after checking that the copy loads. For 28 days nothing in that bucket can be changed or deleted, not even by the key that writes it. After 29 it is deleted, because the privacy policy says 30. Only someone who can change the bucket's own rules could get round that.

Photos have no second copy. Losing the whole Cloudflare account would lose the copies too. See [when things go wrong](runbook.md) for how to bring data back.

## When something fails

| What | How Lucas hears of it |
|---|---|
| The live server, its database or its files don't answer | GitHub asks `/health` at both addresses about every ten minutes, though it can run late, and opens an issue for Lucas. The issue closes itself when the server answers again. See `.github/workflows/live-server.yml`. |
| The nightly copy of the database | GitHub opens an issue, which closes itself after the next good copy. |
| The monthly update of UK places | The same, until a run works. Phones keep the last good places meanwhile. |
| A free limit of Cloudflare is 80% used | An email, once a day for each, or once a month for the files. `server/src/what-runs.ts` looks every half hour, and needs `USAGE_KEY`. |
| A job stopped running, a report waits too long, or notifications fail | Health on [the page for reports](safety.md#on-the-page) shows it, in red. `job_runs` and `notice_problems` hold the times and the counts. It asks GitHub, without a key, when the jobs there last went well. |
| The server answers, but with errors | Cloudflare counts the error lines our own code logs, and emails when there are 5 in 15 minutes. This is a monitor in Cloudflare's dashboard, under Observability, Alerts. |

Neither keeps anything new about people. GitHub only sees whether `/health` answers. `/health` also says which version is running.

To try the first one out, start the workflow by hand with an address that doesn't exist, then again with one that does. GitHub stops a schedule after 60 days without a commit, and emails before it does.

## Limits on the server

They are far above what anyone does by hand, and stop one person or script from filling the server or a public page, or keeping it busy. The phone says in words which one was met, except for how fast it may save: then it waits and tries again.

| What | At most |
|---|---|
| Visits and places to try in an account | 10,000, with 20 MB of text in all |
| Photos in an account | 5,000, of 3 MB each |
| Photos that Google looks at | 5,000 in a calendar month for everyone together, and 200 on the test server, on the same bill. Then new ones wait until the next month |
| Visits logged by voice | 20 a day and about 3 a minute for each person, 1,000 a day for everyone together, and $10 in a calendar month. On the test server 20, 100 and $0.50. In UTC |
| Menus in What should I order? | 10 a day and about 3 a minute for each person, 500 a day for everyone together, and $5 in a calendar month. On the test server 10, 100 and $0.50. In UTC. A menu has at most 200 lines and 12,000 letters |
| Changes of someone's own photo | About 60 a minute, of 1 MB each |
| Visits and places to try of one person in a list | 500 |
| Saving to the account | About 60 batches of changes and 300 photos a minute, and 25,000 database rows a day |
| Changes to lists, invitations, sharing, comments, reactions and "Interested" | About 60 a minute for each person |
| Lists | 100 of your own, and 200 with those of others |
| People in a list | 10, with those who were asked, also after a no |
| Unused links for a list | 20, for 14 days each |
| People you share scores with | 20 |
| Invites and requests to share scores that wait | 20 together. An invite lasts 14 days. A no lasts 30 days, and its request still counts for its sender until they take it back |
| Places whose score someone hides | 1,000 |
| Comments on a visit in a list | 200, of which the last 50 are for people in the list, and 20 from anyone else |
| Surprise dinners | 20 to come for each person, and 100 with those of the last week. Up to 60 days ahead |
| Planned visits | 500 for each account, and 50 links to each. The app allows a day up to 365 days ahead, and the server 370 |
| Opening a surprise dinner, or guessing | 30 a minute from one internet address, together with looking at an invitation or a planned visit |
| Reading public lists, the people in them and the scores of places | 120 a minute for each person, without the photos |
| Asking for the links of places in lists and shared visits | 120 a minute for each person. One looks for at most 500 places, and all for one list at most 2,000 |
| Lists of one person in a search around a town | 3, those that come first |
| Reports | 10 a day for each person, and 10 more that a child may be in danger. The same thing reported again by the same person counts as one. |
| Notifications to one person about another | 5 a minute of each kind, and 20 a day in all |
| Notifications to one person about everyone | 60 a day |
| Notifications of an invitation to the same list | One a day |
| Messages from Contact us | 3 a minute from one internet address, and 20 in all. What the first turns down doesn't count for the second. |
| Codes for signing in | 10 a minute from one internet address |
| Files of UK places | 300 a minute from one internet address. A move of the map asks for up to nine |
| `/health`, `/join`, `/surprise`, `/plan`, `/together`, `/privacy`, `/help`, `/bot`, `/terms`, `/rules`, whether voice or What should I order? is on, and the file that links the app to our address | 60 a minute each from one internet address |

A whole IPv6 network, a /64, counts as one internet address. The server reads the address to count and never logs or saves it. Cloudflare counts in each of its locations separately, and only roughly. We tried it on the test server: a steady stream over one connection was held back, but hundreds of requests over new connections all got through. So these slow a careless script down, and don't stop a determined one.
