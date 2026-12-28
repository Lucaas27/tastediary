# Photos suggest the day and place, and what they say is then forgotten

## Decision

- When photos are added to a visit from the library, the phone reads the day and the position inside each before it makes the clean copy. `detailsOf` in `app/src/photo-details.ts` takes those two and nothing else.
- They only suggest. A visit started from photos takes its day from the first one that says it, and lists real places near the first one that says where. Someone still picks the place. For a visit that is already begun, the photos' day is offered and never used by itself.
- The position lives in the screen's memory. It is never in the diary, the draft or a log. Finding places near it asks for the same squares of about 3 km as any other search.
- Adding a place by hand opens the map there, but the pin has to be put down by the person.
- Photos of several meals are sorted first: see [Past meals are sorted by day and place](2026-12-28-past-meals-are-sorted-by-day-and-place.md).

## Why

[Photos are small, clean copies](2026-12-23-photos-are-small-clean-copies.md) so that no later step can leak where one was taken. Reading first and keeping nothing holds to that. A photo can't tell two neighbouring cafés apart, so picking the nearest by itself would often be wrong.

## Rejected

- **Asking for the whole photo library.** iOS hands over the details of chosen photos without any permission.
- **Keeping the position in the draft.** After the app is ended, the draft has the day and the photos, and the search starts near you again. That costs little, and keeps the position off the disk.

## The cost

- A photo from a messaging app, or one chosen with location turned off in iOS's own options, says nothing. The form then works as before.
