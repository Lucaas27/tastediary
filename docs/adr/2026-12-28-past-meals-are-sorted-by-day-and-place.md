# Past meals are sorted by day and place

## Decision

- Someone can pick up to 30 photos at once, from the iPhone's own picker. The app never asks for the whole library. Lucas chose this.
- The phone sorts them by day and place (`sortIntoMeals` in `app/src/past-meals.ts`). Photos of one day taken within 120 metres of each other are one meal. The latest day comes first.
- It never guesses more than that. A photo without a place joins its day only when that day has one place. A photo that says nothing joins only when there is one meal in all. Otherwise those are a meal of their own, and meals without a day come last.
- The person picks each place and score, and can skip a meal. A meal without a day can't be saved until they pick one: "today" would nearly always be wrong for a past meal.
- **Each meal takes the two steps of any visit,** with the same parts: "Log a visit" (`app/src/ui/which-place.tsx`), then the form. Lucas chose this on 28 December 2026, after seeing a first step of its own called "Where was this?". Only the bar, Skip and choosing six photos are extra. "From photos", adding more and "Remove" are left out, because the photos are sorted already.
- Voice follows [its own decision](2026-12-26-the-phone-hears-and-finds-the-place.md): no microphone beside photos, one on the form. Each meal listens by itself, so an answer that comes after saving, skipping or closing is dropped.
- A visit still holds six photos. When a meal has more, all of them show, with the first six ticked, and a tap swaps them. The rest stay in the iPhone's library.
- "From photos" on the form goes on to this only when the photos are too much for one visit. One meal with up to six photos opens the form, as before. From a list, a place or someone's meal it still takes six, for that one visit.
- Each visit is saved as soon as its meal is done. Leaving halfway keeps those, and forgets the rest. There is no draft of a past meal, because its photos are still in the library.
- Nothing shows after each visit. One summary comes at the end, and the iPhone's question about notifications waits until that has closed.

## Where photos were taken

[As for one visit](2026-12-26-photos-suggest-the-day-and-place.md), the position lives in memory only: in `past-meals.ts` until the screen opens, and then in that screen. The small copies are made straight away for all the photos, not when each meal comes up, so that the originals, which have the position inside, are deleted within seconds.

## Rejected

- **A first step of its own, with large photos.** People would have to learn a second way to do the same thing.
- **Telling two visits to one place on one day apart by the time.** Lunch and dinner at the same café are rare, and a long dinner would be cut in two.
- **Splitting a meal with more than six photos into two visits.** It was one visit, and counts and averages would be wrong.
- **Keeping the first six without a word.** The best photo may be the seventh.
- **Keeping the rest for later.** That would write to disk where they were taken, or lose the places nearby.

## The cost

- Two places next door to each other on one day become one meal. The person picks one place, and logs the other by itself.
- A dinner that goes on after midnight is two meals. One can be skipped.
- If iOS ends the app halfway, the meals that weren't saved have to be picked again.
