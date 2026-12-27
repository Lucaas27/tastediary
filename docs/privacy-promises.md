# Privacy promises

Each promise on the privacy page (`server/src/privacy-page.ts`), and the code, setting or habit that keeps it true. Before you change one of those, change the page, with its date. Lucas approves the words. Then update this list and `server/test/privacy-page.test.ts`.

Read all of it before launch, and whenever a new company, a paid plan or a new kind of log comes in.

## What we keep

| The page says | It rests on |
|---|---|
| No email address, and never a password | `server/src/identity.ts` reads only the provider's code for a person. `sign_ins` has no other column for it |
| When they accepted the Terms and Conditions, and which version | `/me/rules` in `server/src/accounts.ts`, and `rules_version` and `rules_accepted_at` in `people` |
| Your phone's code for notifications goes when they are all off, or on signing out | `server/src/notices.ts`, and `devices`, which goes with the session |
| The model of each signed-in device, the version of the app on it and the day it was last used, until it signs out or a year without use | `model`, `app_version` and `last_used_at` in `sessions`. Health shows only how many devices have each version. `modelOf` in `server/src/signed-in.ts` takes the model and nothing else, never the name someone gave their phone |
| How many notifications each person's activity sends someone, for a day | `notice_counts`, `mostFromOne`, `mostToOne` and `forgetCounts` in `server/src/notices.ts`. It keeps who, whom, a number, and the random ID of a list or meal they were told of, never what was said, and deletes earlier days |
| Unused invitation links, as scrambled codes, for one person once and 14 days, up to 20 per list | `list_links` stores only `code_hash`; `linkLasts` and `mostLinks` in `server/src/lists.ts` set the limits |
| People you share meals with: who they are, their names in your diary, and scores you hide | `sharing`, `sharing_requests` and `hidden_scores`, only through `server/src/sharing.ts`. Each person gets their own names for the other, and never the other's. `sharing.meals` is each one's own yes to meals |
| Who is tagged in each meal, and who said they weren't there | `sharedWith` in the visit, and `meal_people`, which `fileMeals` in `server/src/meals.ts` keeps in step with it. `not_there` stays until the visit is deleted |
| Unused invites stay for 14 days as scrambled codes, and a no to a request for 30 days | `sharing_links` stores only `code_hash`. `linkLasts` and `noLasts` in `server/src/sharing.ts` set the limits, and `forgetSharing` deletes what is over with the daily check. A request that nobody answered waits until it is answered, taken back, or either account goes |
| Surprise dinners: the guest's name, the place, when and where to meet, the clues and the guesses. Anyone with the link sees these and the planner's name, but the place only from dinner time. The link stops a week after the dinner, and everything goes within a day of that | `surprises` holds nothing else but the hash of the code. `invitationFrom` in `server/src/surprises.ts` names what a guest gets, with the planner's name from `people`, and adds the place only from dinner time. `staysFor` in `server/src/surprise-times.ts` is 7 days. `forgetSurprises` runs three times a day, at most 12 hours apart, so it is still within a day if one of them fails. The planner's account takes them with it |
| Why we stopped someone, until when, and a short note, deleted with the account | `reason`, `until` and `note` in `suspensions`. The row goes with the account, and when it is lifted or over (`endSuspensions`) |
| That we stopped someone, and when | `suspensions`. Only `server/src/safety-actions.ts` writes there, for the owner's page and the commands |
| A report keeps the words, and what others could see of a visit or profile with its photos | `keepWhatItIsAbout` in `server/src/reports.ts`, through `forOthers`. A new field that others can see is then kept too |
| Two things a computer decides. The first is the photo check, in the rows below. The second is which photos wait. Three days, two people, until a person has looked | `whyPhotosWait`, `newFor` and `enoughReports` in `server/src/safety.ts`. Anything else that is decided about a person by itself needs a sentence first |
| Shared photos and profile photos are checked for nudity and sexual content before others see them, and a flagged one stays hidden. Older ones show until their turn | Only true while `check-photos` is on: see "Switching it on" in `docs/safety.md`. The triggers in migration `0024_photo_checks.sql` and the rule in `server/src/photo-checks.ts`. A private photo gets no row, so it is never sent |
| Google does the check, gets only the photo, doesn't store it or train on it, and may do it outside the UK | `server/src/photo-judge-google.ts` sends the file and nothing else, by the request that Google says stays in memory. Its [use of data](https://docs.cloud.google.com/vision/docs/data-usage) says the rest. It promises a place only for reading text |
| A flagged photo is hidden in the app from everyone, its author too, and kept in the account | `flaggedPhotos` in `server/src/photo-checks.ts` tells its author's phone. `app/src/flagged.ts` keeps it off every screen, and `changeVisit` in `app/src/places.ts` never drops the file. Versions up to 1.33 still show it to its author. Download my diary has it |
| Someone can ask us once to look again at a flagged photo | `app/src/ui/hidden-photo.tsx`, the contact form, `decided_at` in `photo_checks`, which stops a second time, and `show-photo` in `server/src/safety-actions.ts` |
| We keep the result of the check on each photo, whether they asked us to look again, and what we decided and when | `state`, `said`, `asked_at` and `decided_at` in `photo_checks`. The row goes with the photo, or with the account |
| We count how people use TasteDiary. A computer counts, and we see only totals, never who | `server/src/metrics.ts` and `daily_totals`, which holds a day, what was counted and a number. It never says whose, so it stays when an account is deleted. The database counts who came back from `sessions`, and keeps no new date about anyone. Metrics counts visits and lists from what is in the accounts, and shows no name, place or word from them. Each new number must be a total of everyone, and one of another kind may need a sentence first |
| No ads and no tracking, and nothing is sold | Habit: no advertising, measuring or crash-reporting service in `app/package.json` or on the server. Look at what a new library sends before adding it. The website sets no cookie, counts nobody and loads nothing from another company. It keeps one word in the visitor's own browser, and only if they choose light or dark themselves. All but that last part is what `server/test/site.test.ts` checks |

## Writing to us

| The page says | It rests on |
|---|---|
| The message, the email address, and the versions | `server/src/contact.ts` and `app/src/ui/contact-form.tsx` |
| Details of a problem only if they choose, and they see them first | `app/src/last-error.ts` never keeps an error's own words. The form shows the details above the button, and a switch leaves them out |
| Our server keeps no copy | `server/src/contact.ts` writes to no table, and logs only that sending failed |
| Messages go a year after the last one | Habit: nothing deletes them by itself. Clear the inbox at least once a year, or set a rule in it |

## Who can see it

| The page says | It rests on |
|---|---|
| Prices, unshared notes and, in lists, who was there and how they rated each dish stay with the person | `forOthers` in `server/src/list-entries.ts` picks what others get, one field at a time. `forGuests` in `server/src/meals.ts` adds only the dish ratings, for those tagged. The link that a place to try was saved from isn't one of them |
| Someone's visits show in another person's public list only if they agree | `shown` in `list_people`, and `shownVisits` in `server/src/public-lists.ts` |
| People outside a public list see the month of each visit, not the day | `forOutsiders` in `server/src/public-lists.ts`. It also leaves out when a visit was added and when each reaction came, and lists and photos are put in order by month (`addedIn`). A comment still says when it was written. See [the decision](adr/2026-12-26-strangers-see-the-month-of-a-visit.md) |
| Scores in public lists count in a place's average, which shows no names and needs at least three people | `/public/places/scores` in `server/src/public-lists.ts`, through `shownVisits`. It needs three people besides whoever asks, and says how many but never who. Someone could work out one person's score by blocking them and asking again, but the public list already shows it |
| Name and photo show with a comment or reaction on a public list | `speakers` in `server/src/public-lists.ts` |
| People in a list see its places to try and who is interested in them, and nobody outside does | Lists hold a choice from each person's diary (`docs/adr/2026-12-24-a-list-is-a-choice-from-the-diary.md`). `server/src/public-lists.ts` shows no places to try |
| People who share meals see the meals they are tagged in: place, day, score, dishes and ratings, photos, a note its author chose to share, and who was there | `maySeeMeal` in `server/src/safety.ts` is the one rule, for `/meals`, its photos and the faces of those there. A tag counts only for someone who agreed to meals, by the key both have now, so nothing shared before they stopped comes back |
| Anyone the author doesn't share meals with is counted, not named | `othersAt` in `server/src/meals.ts` gives a number, and `isAtMeal` in `server/src/safety.ts` says who may be named. Names in the visit are never sent. Someone who blocked another guest, or is suspended, is only counted too |
| They also see each other's name, photo, account code and average for each place. Places added by hand have no average | `sharesWith` in `server/src/safety.ts`. `GET /sharing` gives the name, photo and code. `POST /sharing/scores` gives each person's average for the real places around a town, by the place's ID, and leaves out `hidden_scores`. The town comes in the body and isn't kept |
| Both agree first, and either can stop at any time | `shareBoth` in `server/src/sharing.ts` needs an invite or a request from the other one. Meals start only when both said yes to them (`agreeOnMeals`): people from before, and older apps, share scores alone. Stopping or blocking deletes both rows, and `endMeals` their meals together. Someone suspended can stop, hide a score and say that they weren't there: `staysOpen` in `server/src/signed-in.ts` |
| Scores leave the other person's phone within a week | `scoresLast` in `app/src/sharing.ts` is 7 days. Older scores are never used, and `tidyScores` deletes them whenever the app opens or comes back, even without signal. When someone stops, theirs go as soon as the phone hears of it. A phone where the app is never opened keeps them until it is |
| The month someone joined shows on their profile in public lists | `/public/people/:person` in `server/src/public-lists.ts`, only for someone shown in a public list. It sends the month and never the day |
| We look at entries only to act on a report, fix a problem or obey the law | Habit: `docs/safety.md`. Read only what the report is about |

## The phone

| The page says | It rests on |
|---|---|
| We don't store where someone is, and keep no record of the area they looked at | `app/src/search-area.ts` and `app/src/squares.ts` ask for a square of about 3 km. `invocationLogs`, `traces` and `issues` are off in `server/cloudflare.config.ts`. `/places` stays on an address where Cloudflare keeps no record of requests, so don't move it to our own domain or behind another service. The app asks there through `placesAddress` in `app/src/server.ts`, and `server/src/own-address.ts` refuses it anywhere else. The town of a search in public lists or for scores of places, and the place that dishes are suggested for, go in a body and never in an address |
| Looking for public lists or somewhere to eat sends the middle of a town, never where someone is | `townNear` in `app/src/towns.ts` finds the nearest town on the phone, and `findPublicLists` in `app/src/lists.ts` sends only that town. It goes in the body, never in the address |
| Hidden details, such as where a photo was taken, are removed | `preparePhoto` in `app/src/photos.ts` draws every photo again, and `clearOriginals` there deletes the copies iOS leaves, which still have them. Only the new file is saved or sent. Tried on 26 December 2026 with `expo-image-manipulator` 58.0.16, `expo-image-picker` 58.0.10 and a simulated iPhone on iOS 27.2: photos for a visit, for a profile and of a menu. No location, camera, date, name, caption or thumbnail was left. Do it again before launch and after each update of either library: see [Hidden details in photos](testflight.md#hidden-details-in-photos) |
| The phone reads when and where photos added to a visit were taken, only to fill in the day and list places nearby, and never sends the exact spot | `app/src/photo-details.ts` takes the day and the position, and nothing else. The position stays in the memory of the screen, in `app/src/ui/photo-picker.tsx`: never in the diary, the draft or a log. The list asks for the same squares as any search. While photos are there, voice sends no names of nearby places from that screen (`app/src/app/log.tsx`). See [the decision](adr/2026-12-26-photos-suggest-the-day-and-place.md) |
| A place to try being near is worked out on the phone | `app/src/nearby.ts` compares saved places with the phone's position and sends nothing |
| Photos of menus are never sent | `app/src/menu.ts` and `app/modules/menu-reader/` read them on the phone |
| The iPhone listens only after a tap on the microphone, turns speech into words itself, and we never get a recording | The app: `app/modules/visit-listener/` listens, with Apple's recognisers that stay on the phone. No request holds sound, and `POST /voice` turns down anything but words, names of places and a day |
| With logging by voice we get the words, and the names of places nearby or the one that was chosen. Names from the diary aren't sent | `saidFrom` in `server/src/voice-visit.ts` turns down a request with anything else in it. The phone matches people and never sends their names. What it puts in `places` must be the places nearby or the chosen one. From another town that someone said, it is only the one found or chosen: `test/voice.test.tsx` in the app proves it. What the phone learned from corrected dishes is used only after the answer, and stays in its settings: `app/src/learned-dishes.ts`, and the same test |
| AI on Cloudflare reads them, and may be outside the UK | `server/src/ai.ts`, the only code that asks an AI. The model runs at Cloudflare, not at the company that made it. Another model there keeps the sentence true. Another company doesn't |
| We don't keep the words or the places, and they aren't used to train AI | Nothing about them is written to a table, a log, an error or an email: `server/test/voice.test.ts` looks. `collectLog: false` and `skipCache: true` in `server/src/ai.ts`, and logs are off on the gateway `tastediary` too. Never turn them on. Cloudflare's [use of data](https://developers.cloudflare.com/workers-ai/platform/data-usage/) says that it keeps neither what is asked nor the answer once it is given, unless the law makes it, and trains nothing on them. Read it again before changing the model |
| We count uses each day, and delete the count within two days | `voice_counts`, and `forgetUses` in `server/src/ai-limits.ts`. It keeps who, the day and a number. Days that are over go with the next use by anyone, or with the check that the live server runs three times a day. Copies of the database hold it for longer, as "Safety copies" on the page says. The months hold only what everyone cost, and `daily_totals` how often everyone together used it on a day |
| Where should I eat? sends the middle of a town, never where someone is, what they said or who is eating | `townNear` in `app/src/towns.ts` finds the nearest town on the phone, and `findPublicScores` in `app/src/lists.ts` sends only that town, in the body. `app/src/eat-said.ts` and `app/src/where-to-eat.ts` do the rest on the phone |
| With What should I order? we get the words on the menu and a short summary of taste, with what someone never eats if they said so. No names of people, notes, places, days or pictures | `orderFrom` in `server/src/order-picks.ts` turns down anything else. In the app `whatIsSent` in `app/src/order.ts` picks it, and `app/test/order-screens.test.tsx` looks at the whole request. The place, where they are and the photo stay on the phone. "Not again" is sent only for dishes at the place they're at, and nothing says which that is. A menu line without a price that has the name of the place is left out (`withoutPlace`). That is the place they chose, or else the guessed one and those within 300 m, except names that are only a food, such as "Fried Chicken". If the phone knows neither a place nor where it is, a name on the menu is sent like any other of its words. The page says that we get the words on the menu, so it stays true |
| People can change or delete what they never eat at any time | Someone's taste stays on their phone, in `app/src/my-taste.ts`, outside the diary's copy in the account. Settings changes and deletes it, and signing out clears it. What they say about it is sorted on the phone, and the words aren't kept |
| The same AI reads them, we don't keep them, and they aren't used to train AI | The same code and settings as for voice, and `server/test/what-to-order.test.ts` looks that nothing is written down |
| We count those uses each day too, and delete the count within two days | `order_counts`, and `forgetUses` in `server/src/ai-limits.ts`, as for voice |

## Other companies

| The page says | It rests on |
|---|---|
| Cloudflare stores everything in western Europe, and may handle some of it elsewhere | Where the database and the buckets were made. It can't be changed later, so choose it again for any new one. Don't make the sentence stronger |
| Cloudflare keeps the address asked for and the internet address, for up to 31 days | That is what it keeps for a name on our own domain. We can't switch it off, and never copy it anywhere. [Our own address](our-own-address.md) lists what each address says. Nothing that says where someone is, or lets someone in, may be in one. Look at the 31 days again if the plan changes |
| GitHub makes the nightly copy, holds it for a few minutes and deletes it | `server/backup.sh`, run by `.github/workflows/backup.yml`. It exports the database only, never the photos, removes its folder when it ends, and logs nothing about what is inside. Never keep the copy as a file of the run |
| OpenFreeMap sees an internet address and an area of the map, not who it is | `app/src/ui/map-style.ts`. Nothing about the person goes with those requests |
| Notifications name a person, and a list if it is about one, not what was said | `tell` in `server/src/notices.ts` |
| Nobody else gets anything | Habit: a new company goes on the page before it goes in the code |

## How long

| The page says | It rests on |
|---|---|
| Deleting an account removes everything straight away | `/me/delete` in `server/src/accounts.ts`. Every table about a person must go with their row in `people`, and every file must be under `people/<person>/`. The one exception is what the law makes us keep: the next line but three, and the one after it |
| Scrambled codes of a deleted account's phones, up to a year | `deleted_sessions`, `sessionLasts` in `server/src/signed-in.ts`, and `forgetDeleted`, which the live server runs three times a day |
| Nothing on the page yet: what we did about a report and when, for up to a year | `safety_log` holds an action, a time and the random ID of a report or photo check, never what was reported or whose it was. Triggers in migration `0025_owner_page.sql` delete it with the account, so the line above stays true |
| An account code, made up at random, that people in the same lists see | `code` in `people`, made by the database in `server/migrations/0033_account_code.sql`. It goes with the account, except a banned person's |
| A banned person's scrambled sign-in, their account code and why, until the ban is lifted, and nothing for anyone else | `server/src/banned.ts` and its `BAN_KEY`. To lift it after they left: `let-back` in `docs/safety.md` |
| The copy of a reported visit or profile goes within a day | `clearHandled` in `server/src/reports.ts`, three times a day, 20 at a time |
| What we report to the National Crime Agency, for a year from the day it is sent, and the reference for five years, even if the account is deleted | `hold`, `sent` and `release` in `server/src/safety-actions.ts`, with the steps in `server/src/hold.ts`. `held_reports`, `held_things` and `held_files` point at no person, and the photos are under `held/`. `saveHeld` in `server/src/held.ts` copies them, and must run before any code deletes or replaces a file under `people/`. `clearHeld` lets go of it all. Holding anything for another reason needs a sentence first |
| A copy of an urgent report and the account's details, for up to 7 days, even if the account is deleted | `holdUrgent` in `server/src/held.ts`, which only `server/src/reports.ts` calls, for the reason "A child may be in danger". It takes nothing else the person did. `daysByItself` in `server/src/hold.ts` is 6, because `clearHeld` runs three times a day and may fail once. A second report counts for itself, never for longer |
| Safety copies, up to 30 days | The rules of the `tastediary-backups` bucket delete each after 29 days, and Cloudflare's own history of the database is no longer than 30. Photos are not copied |
| Records of errors, up to 7 days | How long Cloudflare keeps the server's logs. Nothing passed to `console.error` may hold someone's words or an address of the map. A request's own address may be added to a line, so `server/src/log.ts` logs nothing for those that hold an invitation or a place searched. Don't send logs anywhere else |

## What people can do

| The page says | It rests on |
|---|---|
| Download the diary, with its photos, in Settings | `app/src/download.ts` |
| Delete the account in Settings, or by writing to us | `app/src/app/settings.tsx`, and answering the inbox |
| An answer within a month | Habit: look at the inbox every few days |
| A complaint about privacy is confirmed within 30 days, looked into and answered | Habit: look at the inbox every few days, confirm each complaint on the day it is read, and write back with what was found |
| People say that they are 13 or over, and we don't ask for an age | `app/src/app/rules.tsx`. The server keeps only that the Terms and Conditions were accepted |
| We tell people in the app before a change that matters to them | Habit: nothing in the app does this by itself. Decide how each time the page changes |
