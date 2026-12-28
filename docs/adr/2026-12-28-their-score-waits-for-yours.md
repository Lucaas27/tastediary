# Their score waits for yours

## Decision

- When someone tags you in a visit, everyone else's score, dish ratings and note on it stay hidden until you say how it was for you. The place, the day, the dishes, the photos and who was there show at once, and so does who has scored.
- Saving yours shows theirs, on the card after saving, in place of its usual fact.
- **The phone hides them, not the server.** `whole-meal.ts` leaves them out of a meal before any screen gets it. `hidden-scores.ts` does the same everywhere else that has the same scores: shared and public lists, comparing tastes, averages for a place, "Where should I eat?" and someone's top three.
- A hidden score is missing from the data, and the types say so. A new screen can't show one by mistake, and has to say what it shows instead.
- Nothing else may give it away. A hidden score doesn't count in an average or in the order of places and photos. A place that is hidden from you isn't in that person's top three at all, because being there would say enough.
- A person's average for a place is hidden with any visit of theirs there that is, because the average could be that one score.
- There is no guessing and no way to skip it. Someone who wasn't there says so.

## Why

A score you can't see yet is a reason to add yours, and it keeps yours honest.

These people have already agreed to see each other's scores, and no promise on the privacy page says otherwise. So this is part of the fun and not a protection. On the phone it works without signal: their score shows as soon as yours is saved, before anything is sent. Older versions of the app keep working, and show what they always did.

## Rejected

- **The server holds the score back.** It would have to know the rule for every answer that has a score, and saving without signal couldn't show theirs. Older versions would show meals without a score as broken, because they expect one.
- **Guessing their score first, or a "Just show me" button.** The first is a game on top of a diary, and the second takes the reason away.
- **An average that counts the hidden score.** With one other score in it, anyone could work it out.

## The cost

- Someone who still has an older version sees the scores at once, and so does anyone who reads the server's answers themselves.
- Visits from before this that you never scored are hidden too.
- When a list brings a new visit from someone at your table, the phone asks for shared visits before it shows the list. Without an answer the list shows anyway, with the score in it.
- A comment can still say what someone gave it.
