# A plan is not a visit

## Decision

- A planned visit is a record of its own, never a visit without a score. Scores, counts, Taste, the month and the weekly reminder read only visits, so none of them can count a plan.
- The phone keeps plans and needs no account for them. They are one row of `settings`, not a table, so an older version of the app has nothing to trip over.
- An account has a copy, through `/plans`, not through the diary's own changes. An older version of the app would pass over a kind of change that it doesn't know, and never ask for it again.
- A visit to the same place on the day of a plan, or in the week after, answers it, however it was logged. The plan then goes.
- The diary asks for a week. After that, the plan is only in the calendar, and nothing else brings it up. Lucas chose both.
- A link shows the place, the day and time, and who sent it. It never says who else is going. The code comes after the `#`, and the server keeps only its hash.
- Each time someone sends the link, it is a new one, so no phone has to keep the code. Earlier ones still work.
- Whoever adds it gets a plan of their own that follows the first one. It goes when the first is cancelled before its day. On the day itself it stays, because they may already be there.
- **One place shares out the 64 alerts that an iPhone keeps for each app** (`app/src/phone-alerts.ts`). Every kind says all that it wants, and the soonest win. Before, each kind had a fixed number, and all 64 were taken. The rest get their turn as soon as there is room, because all are worked out again each time the app is opened.

## Rejected

- **A visit with a day to come.** Every screen that counts visits would need to leave it out, and older versions of the app would show it as one that was made.
- **A number of alerts for plans alone.** It would take them from surprise dinners, and most of the time leave them unused.
- **Links to book a table.** They need contracts with the companies behind them. Lucas put them off.

## The cost

- With more than 64 alerts waiting, the latest ones wait until the app is opened again. Someone who never opens it in between doesn't get them.
- Signing out deletes the plans on the phone, as it does the diary. They come back with the account.
- Someone on a version of the app before this one who opens a link sees a screen that says it doesn't exist. The web page is for people without the app.
