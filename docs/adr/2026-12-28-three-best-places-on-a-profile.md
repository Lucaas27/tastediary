# Three best places on a profile

## Decision

- A profile shows the three places that person scored highest, from their whole diary: name, address, kind and average score. Never when they went or how often.
- Only people they already share something with see them: people at their table, people they share scores with, and people in a list with them that isn't "Only me".
- `maySeeTopThree` in `server/src/top-three.ts` is the one rule. It rests on `sharesWith`, `areApart` and `mayOpen`, so a block or a suspension ends it at once. Guests at the same visit, people only asked to a list, and readers of a public list see nothing.
- Places added by hand and places with a hidden score are left out.
- Nobody's places show until the app has told them. `people.top_three` is null until then, 1 when they show and 0 when they don't. A switch in Settings changes it.
- Agreeing to be at each other's table says so too, and turns it on for someone who hadn't chosen. It never undoes a no.
- The answer is empty whatever the reason, so it doesn't say that someone turned it off or blocked you.
- The phone asks each time and never saves the answer.

## Why

A profile said little about someone's taste unless their lists did. Three places are enough to talk about, and scores are what these people share already.

The privacy page promises that we tell people in the app before we use what they keep in a new way. Null keeps that promise for people on an older app, who can't be told.

## Rejected

- **On for everyone from the first day.** People in a shared list never agreed to share more than that list.
- **Only places from shared lists.** Those show already, and they say what fits the list, not what someone loves.
- **Showing them in public lists.** They come from the whole diary, and strangers would see them.
- **Saying why there are none.** It would tell someone that they were blocked.

## The cost

- Someone in a list with you can see a place that you never put in it. The privacy page and the card in the app say so.
- The three are empty for most people until their friends update and open their profile.
- A new favourite can show that someone went there lately.
