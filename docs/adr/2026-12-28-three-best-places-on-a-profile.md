# Three best places on a profile

## Decision

- A profile shows the three places that person scored highest, from their whole diary: name, address, kind and average score. Never when they went or how often.
- **Only people at their table see them.** Changed on 28 December 2026: before, so did people in a list with them and people they share only scores with.
- `maySeeTopThree` in `server/src/top-three.ts` is the one rule. It rests on `sharesMeals`, the same as for tagged visits, so both must have said yes to a table, and a block or a suspension ends it at once.
- Places added by hand and places with a hidden score are left out.
- **They are on until someone turns them off.** `people.top_three` is 0 for whoever did, 1 for whoever chose to show them or read that they show, and null for the rest, which counts as on. Changed on 28 December 2026: before, null showed nothing. Lucas chose this.
- Agreeing to be at each other's table says so. A note on the profile says it once to whoever has someone at their table and hasn't chosen. Its "Got it" is saved in the account, and never undoes a no from another phone.
- The answer is empty whatever the reason, so it doesn't say that someone turned it off or blocked you.
- The phone asks each time and never saves the answer.
- `GET /me` never answers null for `topThree`. Version 1.47.0 would ask "Show your top three places?" as if nobody saw them yet. With `true` it shows the switch in Settings as on, which is right. `topThreeChosen` tells newer versions whether to show the note.

## Why

A profile said little about someone's taste unless their lists did. Three places are enough to talk about, and scores are what people at a table share already.

A table is the one thing that both agreed to, with a page that names the top three. People in a shared list never agreed to more than that list, so on for everyone fits only the table.

## Rejected

- **On for people in a list too.** They never agreed to share more than that list.
- **Only places from shared lists.** Those show already, and they say what fits the list, not what someone loves.
- **Showing them in public lists.** They come from the whole diary, and strangers would see them.
- **Saying why there are none.** It would tell someone that they were blocked.
- **Asking first.** It kept the three empty for most people until each friend had updated and answered.

## The cost

- Someone at your table can see a place that you never shared with them. The privacy page and the note in the app say so.
- People who came to a table before it named the top three show theirs before they read about it. Those on an older version see it only in Settings and on the privacy page until they update.
- A new favourite can show that someone went there lately.
