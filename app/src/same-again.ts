import type { Place } from "./places";
import type { Position } from "./squares";
import { metresBetween } from "./uk-places";

// The places someone goes to again and again, to log another visit there in two taps. It is worked out
// on the phone each time, from the diary and from where the search looks. Nothing of it is kept or sent.

/** `dish` is what they had there last. */
export type SameAgain = { place: Place; dish?: string };

const often = 3;
const most = 2;

/** The nearest first. Without `from`, or for a place without a pin, the last one they were at. */
export function sameAgain(places: Place[], from?: Position): SameAgain[] {
  const metresTo = ({ position }: Place) =>
    from && position ? metresBetween(from, position) : Number.MAX_VALUE;
  return places
    .filter(({ visits }) => visits.length >= often)
    .sort(
      (a, b) =>
        metresTo(a) - metresTo(b) || b.visits[0].visitedOn.localeCompare(a.visits[0].visitedOn),
    )
    .slice(0, most)
    .map((place) => ({
      place,
      dish: place.visits.find(({ dishes }) => dishes.length > 0)?.dishes[0],
    }));
}
